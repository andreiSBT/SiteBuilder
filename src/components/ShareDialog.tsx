"use client";

import { useCallback, useEffect, useState } from "react";
import { cancelLink, makeLink, removePerson, sharesOf, type Shares } from "@/lib/shareClient";
import type { LinkKind } from "@/lib/shareStore";
import LinkRow from "./LinkRow";
import Modal from "./Modal";
import ModalWords from "./ModalWords";

const strong =
  "rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40";
const red = "text-[13px] font-medium text-rose-600 hover:underline disabled:opacity-40";

const ABOUT = {
  join: {
    title: "Work together",
    offer: "Work on it with other people",
    pitch: "Up to five of you can change the same site. It's part of Studio, which is free for now.",
  },
  hand: {
    title: "Hand it over",
    offer: "Give a finished site to its owner",
    pitch:
      "The site moves to your client's account with its link and its messages. It's part of Studio, which is free for now.",
  },
};

/** Letting people in on the open site, or giving it away. Both need it in an account. */
export default function ShareDialog({
  kind,
  title,
  projectId,
  owner,
  hasPlan,
  signedIn,
  onGetPlan,
  onSignIn,
  onSave,
  onReady,
  onLeave,
  onClose,
}: {
  kind: LinkKind;
  title: string;
  projectId: string | null;
  /** Whose site it is, when it's somebody else's. */
  owner: string | null;
  hasPlan: boolean;
  signedIn: boolean;
  onGetPlan: () => void;
  onSignIn: () => void;
  onSave: () => void;
  /** Makes sure the account has the site as it is now. False if it couldn't. */
  onReady: () => Promise<boolean>;
  onLeave: () => void;
  onClose: () => void;
}) {
  const about = ABOUT[kind];
  let inside;
  if (owner) {
    inside = (
      <ModalWords
        title={`You're working on this with ${owner}`}
        text={`It's ${owner}'s site. You can change anything on it, and only ${owner} can publish it, take it down or let people in.`}
        button="Stop working on it"
        onClick={onLeave}
      />
    );
  } else if (!hasPlan) {
    inside = <ModalWords title={about.offer} text={about.pitch} button="Get Studio" onClick={onGetPlan} />;
  } else if (!signedIn) {
    inside = (
      <ModalWords
        title="Sign in first"
        text="The other person gets the site through their account, so it has to be in yours."
        button="Sign in with Google"
        onClick={onSignIn}
      />
    );
  } else if (!projectId) {
    inside = (
      <ModalWords title="It isn't saved yet" text="Save the site first, so it's in your account." button="Save" onClick={onSave} />
    );
  } else {
    inside = <Sharing key={projectId} kind={kind} title={title} projectId={projectId} onReady={onReady} />;
  }
  return (
    <Modal title={about.title} onClose={onClose}>
      {inside}
    </Modal>
  );
}

const dayOf = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

function Sharing({
  kind,
  title,
  projectId,
  onReady,
}: {
  kind: LinkKind;
  title: string;
  projectId: string;
  onReady: () => Promise<boolean>;
}) {
  const [shares, setShares] = useState<Shares | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setShares(await sharesOf(projectId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    run(onReady);
    // Once, on opening: `onReady` is a new function each time the editor draws.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const make = () =>
    run(async () => {
      if (!(await onReady())) throw new Error("Your account couldn't be reached. Try again in a moment.");
      setLink(await makeLink(projectId, kind));
    });

  const until = shares?.links[kind];
  const people = shares?.people ?? [];
  const full = people.length >= 4;

  return (
    <div className="p-5">
      {kind === "join" ? (
        <p className="text-[13px] leading-relaxed text-slate-600">
          Whoever opens the link and signs in can change this site with you. You can both work at once: changes
          turn up for everyone within a few seconds. Only you can publish it.
        </p>
      ) : (
        <>
          <p className="text-[13px] leading-relaxed text-slate-600">
            Send your client the link. When they open it and sign in, “{title}” becomes theirs:
          </p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-relaxed text-slate-600">
            <li>its Sitebuilder link stays the same, and only they can change the page</li>
            <li>the messages people sent through it go to them, old ones too</li>
            <li>it leaves your account{people.length > 0 && ", and nobody else works on it any more"}</li>
          </ul>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
            To keep one yourself, use Save a copy first. Until they say yes, nothing changes.
          </p>
        </>
      )}

      {kind === "join" && people.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {people.map((person) => (
            <li key={person.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium text-slate-900">{person.name}</span>
                <span className="block truncate text-xs text-slate-500">{person.email}</span>
              </span>
              <button
                onClick={() => run(() => removePerson(projectId, person.id))}
                disabled={busy}
                aria-label={`Remove ${person.name}`}
                className={red}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {kind === "join" && full && (
        <p className="mt-2 text-xs text-slate-500">All five places are taken. Remove somebody to make room.</p>
      )}

      {link && until && (
        <div className="mt-4">
          <LinkRow url={link} plain />
        </div>
      )}
      {until && (
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          {link
            ? `Copy it now, as it isn't shown again. It works until ${dayOf(until)}${kind === "hand" ? ", once" : ""}. They'll see your name.`
            : `You've made a link that works until ${dayOf(until)}. It can't be shown again, but you can make a new one in its place.`}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-700">
          {error}
        </p>
      )}

      <div className="mt-5 flex items-center justify-between gap-4">
        {until ? (
          <button
            onClick={() =>
              run(async () => {
                await cancelLink(projectId, kind);
                setLink(null);
              })
            }
            disabled={busy}
            className={red}
          >
            Cancel the link
          </button>
        ) : (
          <span />
        )}
        {!(kind === "join" && full) && (
          <button onClick={make} disabled={busy} className={strong}>
            {busy ? "One moment…" : until ? "Make a new link" : "Make a link"}
          </button>
        )}
      </div>
    </div>
  );
}
