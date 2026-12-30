"use client";

import { useState } from "react";
import { normalizeUrl } from "@/lib/blocks";
import { copyText } from "@/lib/clipboard";
import { createLiveSite, lockLiveSite, lookAt, recallKey, removeLiveSite } from "@/lib/liveClient";
import { timeAgo } from "@/lib/projects";
import { addressOf } from "@/lib/published";
import { projectSlug } from "@/lib/publishShared";
import { exportHtml } from "@/lib/render";
import { forgetToken, readToken, rememberToken } from "@/lib/tokens";
import type { Site } from "@/lib/types";
import { useDialog } from "./Dialogs";
import Modal from "./Modal";
import { Tip } from "./Tooltip";

type Host = "vercel" | "github" | "elsewhere";

const HOSTS: Record<Host, { name: string; blurb: string }> = {
  vercel: { name: "Vercel", blurb: "Puts it on a vercel.app address in your own free account." },
  github: { name: "GitHub", blurb: "Puts it on GitHub Pages in your own free account, with the code beside it." },
  elsewhere: { name: "Another address", blurb: "Already have it online somewhere? Paste the address and it's shown as this site's link." },
};

const TOKENS = {
  vercel: {
    nameLabel: "Project name",
    url: "https://vercel.com/account/tokens",
    help: "Create a token with the scope “Full Account”, then paste it here.",
  },
  github: {
    nameLabel: "Repository name",
    url: "https://github.com/settings/tokens/new?scopes=repo&description=Sitebuilder",
    help: "Create a classic token with the “repo” box ticked, then paste it here.",
  },
};

const quiet =
  "rounded-md border border-slate-300 px-3 py-2 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40";
const strong =
  "rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40";
const input =
  "mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const plain = "text-[13px] font-medium text-slate-600 hover:text-slate-900 hover:underline disabled:opacity-40";

const bare = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** A host can take a moment to put a new page up. */
async function comesUp(url: string): Promise<boolean> {
  for (let tries = 0; tries < 8; tries++) {
    if (tries) await new Promise((resolve) => window.setTimeout(resolve, 4000));
    if ((await lookAt(url).catch(() => null)) === "page") return true;
  }
  return false;
}

/** What happens to a page on somebody's own host: nothing, as only they can delete it. */
const leftBehind = ({ host, record }: { host: string; record: { url: string } }) =>
  host === "vercel" || host === "github"
    ? `The page at ${bare(record.url)} stays up until you delete it on ${HOSTS[host].name}.`
    : `Nothing changes at ${bare(record.url)} itself.`;

/** One site, one link: this either makes it or shows it. */
export default function PublishDialog({
  site,
  warning,
  unsaved,
  onPublished,
  onGone,
  onVisitors,
  hasPlan,
  onGetPlan,
  onLocked,
  onClose,
}: {
  site: Site;
  /** Something that won't work once it's online. */
  warning: string | null;
  /** Changes are waiting for Save, and so is the page. */
  unsaved: boolean;
  onPublished: (host: string, record: { url: string; repoUrl?: string; id?: string; name?: string; locked?: boolean }) => void;
  /** Taken down, or not wanted as this site's link any more. */
  onGone: (host: string) => void;
  onVisitors: () => void;
  hasPlan: boolean;
  onGetPlan: () => void;
  /** The page has a password now, or hasn't any more. */
  onLocked: (locked: boolean) => void;
  onClose: () => void;
}) {
  const { own, live, main } = addressOf(site);
  /** Set while choosing a link of your own. */
  const [host, setHost] = useState<Host | null>(null);
  const [locking, setLocking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const dialog = useDialog();

  const before = site.published?.live;
  const canChange = !!live?.id && !!recallKey(live.id);

  const pick = (next: Host | null) => {
    setHost(next);
    setError(null);
    setNote(null);
  };

  const run = async (work: () => Promise<void>, otherwise: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : otherwise);
    } finally {
      setBusy(false);
    }
  };

  const publish = () =>
    run(async () => {
      const made = await createLiveSite(exportHtml(site, { embedProject: true }), site.title, before?.id);
      onPublished("live", { url: made.url, id: made.id, ...(made.locked && { locked: true }) });
      setNote(own ? leftBehind(own) : null);
    }, "Couldn't put it online.");

  /** This site's link is somewhere else now, so the one here has to go. */
  const moveTo = async (where: Host, record: { url: string; repoUrl?: string; name?: string }, said: string | null) => {
    onPublished(where, record);
    pick(null);
    setNote(said);
    const id = live?.id;
    if (!id || !canChange) return;
    await run(async () => {
      // An address typed in was looked at before it got this far.
      if (where !== "elsewhere") {
        setNote("Checking that the new link works before the old one goes…");
        if (!(await comesUp(record.url))) {
          setNote("The new link doesn't answer yet, so the old one was left up. Once the new one opens, take the older one down here.");
          return;
        }
        setNote(said);
      }
      await removeLiveSite(id);
      onGone("live");
    }, "The old link couldn't be taken down.");
  };

  const takeDown = async () => {
    const id = live?.id;
    if (!id) return;
    const ok = await dialog.confirm({
      title: "Take this page down?",
      message: "The link stops working for everyone. Publish again and the same link comes back.",
      confirmLabel: "Take it down",
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      await removeLiveSite(id);
      onGone("live");
    }, "Couldn't take it down.");
  };

  const problem = error && (
    <p className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-700">{error}</p>
  );

  if (locking && live?.id) {
    return (
      <Modal title="Password" onClose={onClose}>
        <Password
          id={live.id}
          locked={!!live.locked}
          hasPlan={hasPlan}
          onGetPlan={onGetPlan}
          onBack={() => setLocking(false)}
          onDone={(locked) => {
            onLocked(locked);
            setLocking(false);
            setNote(locked ? null : "The password is off.");
          }}
        />
      </Modal>
    );
  }

  if (host) {
    return (
      <Modal title="Use your own link" onClose={onClose}>
        <div className="p-5">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {(Object.keys(HOSTS) as Host[]).map((key) => (
              <button
                key={key}
                onClick={() => pick(key)}
                aria-pressed={host === key}
                disabled={busy}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                  host === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {HOSTS[key].name}
              </button>
            ))}
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-slate-600">{HOSTS[host].blurb}</p>
          {/* Said before they press it: people may already have the old one. */}
          {live && canChange ? (
            <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
              A site has one link, so this replaces{" "}
              <span className="break-all text-slate-900">{bare(live.url)}</span>, which stops working.
              {live.locked && " The password goes with it, so anyone with the new link can see the site."}
            </p>
          ) : (
            own &&
            own.host !== host && (
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                A site has one link, so this replaces the one it has. {leftBehind(own)}
              </p>
            )
          )}
          {host === "elsewhere" ? (
            <Elsewhere
              now={live?.url}
              onBack={() => pick(null)}
              onDone={(url) => moveTo("elsewhere", { url }, null)}
            />
          ) : (
            <OwnHost
              // Each host has a name and a token of its own.
              key={host}
              host={host}
              site={site}
              onBack={() => pick(null)}
              onDone={(record, said) => moveTo(host, record, said)}
            />
          )}
        </div>
      </Modal>
    );
  }

  if (!main) {
    return (
      <Modal title="Publish" onClose={onClose}>
        <div className="p-5">
          {warning && <Warning>{warning}</Warning>}
          <p className="text-sm leading-relaxed text-slate-600">
            {before?.id && recallKey(before.id) ? (
              <>
                It goes back to the link it had,{" "}
                <span className="break-all text-slate-900">{bare(before.url)}</span>.
                {before.locked && " Its password went when you took it down, so set one again if you still want it."}
              </>
            ) : (
              "Your site gets a link of its own. The link never changes, and the page keeps up with your edits."
            )}
          </p>
          {problem}
          <div className="mt-5 flex items-center justify-between gap-3">
            <button onClick={() => pick("vercel")} disabled={busy} className={plain}>
              Use your own link
            </button>
            <button onClick={publish} disabled={busy} className={strong}>
              {busy ? "Publishing…" : "Publish"}
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  const updatable = own?.host === "vercel" || own?.host === "github" ? own.host : null;
  return (
    <Modal title="Published" onClose={onClose}>
      <div className="p-5">
        {warning && <Warning>{warning}</Warning>}
        <LinkRow url={main.url} />
        <p className="mt-3 text-[13px] leading-relaxed text-slate-600">
          {updatable
            ? `On ${HOSTS[updatable].name}, sent ${timeAgo(main.at)}. Update it to send what you've changed since.`
            : own
              ? "This is an address of yours, so you update the page there yourself."
              : !canChange
                ? "It was published from another browser, so it can't be changed from here. Signing in to the account it was made with brings it back."
                : unsaved
                  ? "You have changes that aren't saved. The page gets them when you press Save."
                  : "The page keeps up with your edits by itself."}
          {!own && live?.locked && " It has a password, which everyone who opens it is asked for."}
          {main.repoUrl && (
            <>
              {" "}
              <a href={main.repoUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-700 hover:underline">
                See the code
              </a>
            </>
          )}
        </p>
        {note && <p className="mt-2 text-[13px] leading-relaxed text-slate-600">{note}</p>}
        {own && live && (
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
            An older link still works: <span className="break-all text-slate-900">{bare(live.url)}</span>
          </p>
        )}
        {problem}
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-slate-100 pt-4">
          {!own && canChange && (
            <button onClick={onVisitors} disabled={busy} className={plain}>
              Visitors
            </button>
          )}
          {!own && canChange && (
            <button
              onClick={() => {
                setNote(null);
                setLocking(true);
              }}
              disabled={busy}
              className={plain}
            >
              Password
            </button>
          )}
          <button onClick={() => pick(updatable ?? "vercel")} disabled={busy} className={plain}>
            {own ? "Change link" : "Use your own link"}
          </button>
          {own && (
            <button onClick={publish} disabled={busy} className={plain}>
              Use a Sitebuilder link
            </button>
          )}
          {own && (
            <Tip label="Only stops showing it here. The page itself stays up.">
              <button onClick={() => onGone(own.host)} disabled={busy} className={plain}>
                Forget it
              </button>
            </Tip>
          )}
          {live && canChange && (
            <button
              onClick={takeDown}
              disabled={busy}
              className="text-[13px] font-medium text-rose-600 hover:underline disabled:opacity-40"
            >
              {own ? "Take the older one down" : "Take down"}
            </button>
          )}
          {live && !own && !canChange && (
            <button onClick={publish} disabled={busy} className={plain}>
              Publish it as my own
            </button>
          )}
          {updatable && (
            <button onClick={() => pick(updatable)} className={`${strong} ml-auto`}>
              Update
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Asks whoever opens the page for a password, or stops asking. */
function Password({
  id,
  locked,
  hasPlan,
  onGetPlan,
  onBack,
  onDone,
}: {
  id: string;
  locked: boolean;
  hasPlan: boolean;
  onGetPlan: () => void;
  onBack: () => void;
  onDone: (locked: boolean) => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (to: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await lockLiveSite(id, to);
      onDone(to !== null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change the password.");
      setBusy(false);
    }
  };

  return (
    <div className="p-5">
      <p className="text-[13px] leading-relaxed text-slate-600">
        {locked
          ? "The page has a password. A new one takes its place, and everyone has to type that instead."
          : "Only people who know the password can open the page. Send it to them along with the link."}
        {!hasPlan && " It's part of Plus, which is free for now."}
      </p>
      {hasPlan && (
        <label className="mt-4 block text-[13px] font-medium text-slate-700">
          {locked ? "New password" : "Password"}
          {/* Shown as it's typed: it's for passing on, and nobody can look it up later. */}
          <input
            value={password}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={100}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && password.length >= 6 && !busy) change(password);
            }}
            className={input}
          />
          <span className="mt-1.5 block text-xs font-normal leading-relaxed text-slate-500">
            At least 6 characters. Write it down: it can&apos;t be shown again, only changed.
          </span>
        </label>
      )}
      {error && (
        <p className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-700">{error}</p>
      )}
      <div className="mt-5 flex items-center gap-5">
        <button onClick={onBack} disabled={busy} className={plain}>
          Back
        </button>
        {locked && (
          <button
            onClick={() => change(null)}
            disabled={busy}
            className="text-[13px] font-medium text-rose-600 hover:underline disabled:opacity-40"
          >
            Take it off
          </button>
        )}
        {hasPlan ? (
          <button onClick={() => change(password)} disabled={busy || password.length < 6} className={`${strong} ml-auto`}>
            {busy ? "Saving…" : locked ? "Change it" : "Set password"}
          </button>
        ) : (
          <button onClick={onGetPlan} className={`${strong} ml-auto`}>
            Get Plus
          </button>
        )}
      </div>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-900">
      {children}
    </p>
  );
}

function LinkRow({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="min-w-0 flex-1 truncate rounded-md bg-slate-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:underline"
      >
        {bare(url)}
      </a>
      <button
        onClick={async () => {
          if (!(await copyText(url))) return;
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }}
        className={quiet}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Elsewhere({
  now,
  onBack,
  onDone,
}: {
  /** The Sitebuilder link this would take down. */
  now?: string;
  onBack: () => void;
  onDone: (url: string) => void;
}) {
  const [address, setAddress] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A phone starts it with a capital, "Https://".
  const url = normalizeUrl(address).replace(/^https?:/i, (scheme) => scheme.toLowerCase());
  const ok = url.startsWith("http") && !checking;

  /** The link this replaces stops working, so not for an address with nothing at it. */
  const use = async () => {
    // It has a page now, and wouldn't once this had taken it down.
    if (now && bare(url).split(/[?#]/)[0].replace(/\/$/, "").toLowerCase() === bare(now).toLowerCase()) {
      return setError("That's the link this site has already.");
    }
    setChecking(true);
    setError(null);
    try {
      const found = await lookAt(url);
      if (found === "page") return onDone(url);
      setError(
        found === "nothing"
          ? `There's no page at ${bare(url)}. Check the spelling, or put your site there first. Your link hasn't changed.`
          : `${bare(url)} is there, but it isn't working right now. Try again later. Your link hasn't changed.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check that address.");
    }
    setChecking(false);
  };
  return (
    <>
      <label className="mt-4 block text-[13px] font-medium text-slate-700">
        Address
        <input
          value={address}
          autoComplete="off"
          spellCheck={false}
          placeholder="www.example.com"
          disabled={checking}
          onChange={(e) => {
            setAddress(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ok) use();
          }}
          className={input}
        />
      </label>
      {error && (
        <p role="alert" className="mt-4 break-words rounded-md bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-700">
          {error}
        </p>
      )}
      <Buttons onBack={onBack} onGo={use} disabled={!ok}>
        {checking ? "Checking…" : "Use this link"}
      </Buttons>
    </>
  );
}

function OwnHost({
  host,
  site,
  onBack,
  onDone,
}: {
  host: "vercel" | "github";
  site: Site;
  onBack: () => void;
  onDone: (record: { url: string; repoUrl?: string; name: string }, note: string | null) => void;
}) {
  const used = site.published?.[host]?.name;
  const [name, setName] = useState(used ?? projectSlug(site.title));
  const [token, setToken] = useState(() => readToken(host));
  const [remember, setRemember] = useState(() => !!readToken(host));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useDialog();
  const { nameLabel, url, help } = TOKENS[host];

  const publish = async (replace = used === name) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/publish/${host}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, replace, html: exportHtml(site, { embedProject: true }) }),
      });
      const data = await response.json();
      if (data?.exists && !replace) {
        // Not one this site is known to have made, so it could be anything.
        const ok = await dialog.confirm({
          title: `Replace what's in "${name}"?`,
          message: `${data.error} Publishing puts this site in its place. To keep it, cancel and choose another name.`,
          confirmLabel: "Replace it",
          danger: true,
        });
        if (ok) await publish(true);
        return;
      }
      if (!response.ok) {
        setError(data?.error ?? "That didn't work.");
        return;
      }
      if (remember) rememberToken(host, token);
      else forgetToken(host);
      onDone(
        { url: data.url, repoUrl: data.repoUrl, name },
        data.status === "ERROR"
          ? "The host reported a problem building it. Try updating it again."
          : (data.note ?? null)
      );
    } catch {
      setError("Couldn't reach the publisher. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <label className="mt-4 block text-[13px] font-medium text-slate-700">
        {nameLabel}
        <input
          value={name}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setName(projectSlug(e.target.value))}
          className={input}
        />
      </label>
      <div className="mt-4 flex items-baseline justify-between gap-2 text-[13px] font-medium">
        <label htmlFor="publish-token" className="text-slate-700">
          {HOSTS[host].name} token
        </label>
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-indigo-700 hover:underline">
          Get one
        </a>
      </div>
      <input
        id="publish-token"
        type="password"
        value={token}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setToken(e.target.value)}
        className={input}
      />
      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{help}</p>
      <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-relaxed text-slate-600">
        <input
          type="checkbox"
          autoComplete="off"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="mt-0.5 accent-indigo-600"
        />
        Remember it in this browser. It works like a password, so only on a computer that&apos;s yours.
      </label>
      {error && (
        <p className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-700">{error}</p>
      )}
      <Buttons onBack={onBack} onGo={() => publish()} disabled={busy || !token.trim() || !name}>
        {busy ? "Publishing…" : used ? "Update" : "Publish"}
      </Buttons>
    </>
  );
}

function Buttons({
  onBack,
  onGo,
  disabled,
  children,
}: {
  onBack: () => void;
  onGo: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-5 flex items-center justify-between gap-3">
      <button onClick={onBack} className={plain}>
        Back
      </button>
      <button onClick={onGo} disabled={disabled} className={strong}>
        {children}
      </button>
    </div>
  );
}
