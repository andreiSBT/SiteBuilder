"use client";

import { useState } from "react";
import { LANGUAGES } from "@/lib/site";
import { forgetToken, savedTokens } from "@/lib/tokens";
import type { Field, Site } from "@/lib/types";
import { FieldList } from "./Inspector";
import Modal from "./Modal";

/** Blank ones are worked out from the page. */
const SITE_FIELDS: Field[] = [
  { key: "title", label: "Name", type: "text" },
  { key: "description", label: "Describe the site in a sentence", type: "textarea" },
  { key: "shareImage", label: "Picture for shared links", type: "image" },
  { key: "icon", label: "Emoji for the browser tab", type: "text" },
  { key: "lang", label: "Language it's written in", type: "select", options: LANGUAGES },
];

const KEYS = [
  ["⌘Z", "Undo"],
  ["⇧⌘Z", "Redo"],
  ["⌘S", "Save"],
  ["⌘D", "Copy the selected block"],
  ["⌫", "Delete the selected block"],
  ["⌘B  ⌘I  ⌘U", "Bold, italic, underline"],
];

const HOST_NAMES = { vercel: "Vercel", github: "GitHub" };

/** Everything that isn't about one block or how the site looks. */
export default function SettingsDialog({
  site,
  onChange,
  email,
  onAccount,
  onClose,
}: {
  /** Left out on the start screen, where no site is open. */
  site: Site | null;
  onChange: (patch: Partial<Site>) => void;
  /** Whoever is signed in. */
  email: string | null;
  /** Shows the account, or offers to sign in. */
  onAccount: () => void;
  onClose: () => void;
}) {
  const [tokens, setTokens] = useState(savedTokens);

  return (
    <Modal title="Settings" onClose={onClose}>
      {site && (
        <Part title="This site">
          <FieldList
            fields={SITE_FIELDS}
            values={site as unknown as Record<string, unknown>}
            onChange={(key, value) => onChange({ [key]: value })}
          />
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            Search engines and chat apps show the description and picture. Leave them blank and
            they come from your first page.
          </p>
          <label className="mt-3.5 flex cursor-pointer items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              autoComplete="off"
              checked={!!site.unlisted}
              onChange={(e) => onChange({ unlisted: e.target.checked || undefined })}
              className="mt-0.5 accent-indigo-600"
            />
            <span>
              Ask search engines to leave it out
              <span className="block text-[11px] text-slate-400">
                Anyone with the link can still open it.
              </span>
            </span>
          </label>
        </Part>
      )}

      <Part title="Account">
        <Row
          words={email ? `Signed in as ${email}` : "Not signed in. Your sites are kept in this browser."}
          button={email ? "Your account" : "Sign in"}
          onClick={onAccount}
        />
      </Part>

      <Part title="Remembered tokens">
        {tokens.length === 0 ? (
          <p className="text-xs leading-relaxed text-slate-500">
            None. If you ask Publish to remember a Vercel or GitHub token, you can remove it here.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {tokens.map((host) => (
              <Row
                key={host}
                words={`${HOST_NAMES[host]}, in this browser`}
                button="Forget"
                onClick={() => {
                  forgetToken(host);
                  setTokens(savedTokens());
                }}
              />
            ))}
          </div>
        )}
      </Part>

      <Part title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
          {KEYS.map(([keys, what]) => (
            <div key={what} className="contents">
              <dt className="whitespace-pre font-medium text-slate-900">{keys}</dt>
              <dd className="text-slate-500">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[11px] text-slate-400">On Windows and Linux, use Ctrl for ⌘.</p>
      </Part>
    </Modal>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-100 px-5 py-4 last:border-b-0">
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ words, button, onClick }: { words: string; button: string; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 break-words text-xs leading-relaxed text-slate-700">{words}</span>
      <button
        onClick={onClick}
        className="shrink-0 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
      >
        {button}
      </button>
    </div>
  );
}
