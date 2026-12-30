"use client";

import { useEffect, useState } from "react";
import { acceptLink, lookAtLink } from "@/lib/shareClient";
import type { Invite } from "@/lib/shareStore";
import Modal from "./Modal";

/** Somebody opened a link to work on a site, or to be given one. */
export default function InviteDialog({
  token,
  signedIn,
  onSignIn,
  onAccepted,
  onClose,
}: {
  token: string;
  signedIn: boolean;
  onSignIn: () => void;
  onAccepted: (id: string) => Promise<void>;
  /** Answered or not wanted: the link isn't asked about again. */
  onClose: () => void;
}) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    lookAtLink(token).then(
      (found) => {
        if (!gone) setInvite(found);
      },
      (e: Error) => {
        if (!gone) setError(e.message);
      }
    );
    return () => {
      gone = true;
    };
  }, [token]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await acceptLink(token);
      await onAccepted(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again in a moment.");
      setBusy(false);
    }
  };

  const hand = invite?.kind === "hand";
  const title = !invite ? "Your link" : hand ? "A site for you" : "Work together";
  return (
    <Modal title={title} onClose={onClose}>
      <div className="p-5">
        {invite && (
          <>
            <p className="text-base font-semibold leading-snug text-slate-900">
              {invite.mine
                ? "This is your own link"
                : hand
                  ? `${invite.from} is giving you “${invite.site}”`
                  : `${invite.from} wants you to work on “${invite.site}”`}
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
              {invite.mine
                ? "Send it to the person it's for. It does nothing for you."
                : hand
                  ? "It becomes your site: its link, the messages people send through it, and everything on it. Nobody else can change it after that."
                  : `You'll both be able to change it. It stays ${invite.from}'s site, and they'll see your name and email address.`}
            </p>
          </>
        )}
        {!invite && !error && <p className="text-[13px] text-slate-500">Opening your link…</p>}
        {error && (
          <p role="alert" className={`${invite ? "mt-4 " : ""}rounded-md bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-700`}>
            {error}
          </p>
        )}
        <div className="mt-5 flex items-center justify-end gap-5">
          <button onClick={onClose} disabled={busy} className="text-[13px] font-medium text-slate-600 hover:text-slate-900 hover:underline">
            {invite && !invite.mine ? "No thanks" : "Close"}
          </button>
          {invite && !invite.mine && (
            <button
              onClick={signedIn ? accept : onSignIn}
              disabled={busy}
              className="rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
            >
              {busy ? "One moment…" : !signedIn ? "Sign in with Google" : hand ? "Take the site" : "Join"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
