"use client";

import { useState } from "react";
import Modal from "./Modal";
import ModalWords from "./ModalWords";

/** What came from the page: the star that was pressed, and in Preview whatever was typed under it. */
export type Rating = { stars: number; email: string; message: string; name: string; done?: (result: "ok" | "already") => void };

const BOX =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

/**
 * Rating the site being built, from a star pressed in the editor or in Preview.
 *
 * It's sent like any visitor's and counts like one, so it asks first: a click in
 * the editor is usually somebody picking a block, not giving themselves four stars.
 */
export default function RateDialog({
  start,
  title,
  inbox,
  comments,
  owner,
  email: known,
  available,
  onSent,
  onMessages,
  onClose,
}: {
  start: Rating;
  title: string;
  inbox?: string;
  /** Whether the site shows the ones its owner picks. */
  comments: boolean;
  owner: string | null;
  /** The address of whoever is signed in, to save them typing it. Nobody has to be. */
  email?: string;
  available: boolean;
  onSent: () => void;
  onMessages: () => void;
  onClose: () => void;
}) {
  const [stars, setStars] = useState(start.stars);
  const [email, setEmail] = useState(start.email || known || "");
  const [message, setMessage] = useState(start.message);
  const [name, setName] = useState(start.name);
  const [state, setState] = useState<"asking" | "sending" | "ok" | "already" | "too-many" | "failed" | "no-email">("asking");

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setState("no-email");
    setState("sending");
    try {
      const response = await fetch(`/api/inbox/${inbox}`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ rating: String(stars), email, message, name, ...(comments ? { public: "yes" } : {}) }),
      });
      const result = response.ok ? "ok" : response.status === 409 ? "already" : response.status === 429 ? "too-many" : "failed";
      setState(result);
      if (result === "ok") onSent();
      if (result === "ok" || result === "already") start.done?.(result);
    } catch {
      setState("failed");
    }
  };

  const mine = !!known && !owner;
  let body;
  if (state === "ok") {
    body = (
      <ModalWords
        title={`${"★".repeat(stars)} Sent`}
        text={
          "It counts in the average, which can take a minute to change on the page." +
          (mine || owner ? "" : " To read what people write, sign in any time.")
        }
        button={mine ? "See it in Messages" : "Done"}
        onClick={mine ? onMessages : onClose}
      />
    );
  } else if (state === "already") {
    body = (
      <ModalWords
        title="You've already rated this site"
        text={
          "Each person, and each email address, gets one rating every 30 days." +
          (mine ? " To change yours, delete it in Messages and rate again." : "")
        }
        button={mine ? "Open Messages" : "Done"}
        onClick={mine ? onMessages : onClose}
      />
    );
  } else if (!inbox) {
    body = owner ? (
      <ModalWords title="Not just yet" text={`Ratings can't be sent until ${owner} has opened the site.`} />
    ) : available ? (
      <ModalWords title="Connecting the stars…" text="This takes a moment. If it stays like this, check your internet connection." />
    ) : (
      <ModalWords title="The stars can't send anything here" text="They need somewhere to send to, and that isn't switched on." />
    );
  } else {
    body = (
      <div className="px-5 py-4">
        <div role="radiogroup" aria-label="Stars" className="flex justify-center">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className={`relative cursor-pointer rounded-md px-1 text-4xl leading-tight text-amber-500 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500 ${
                n <= stars ? "" : "opacity-35 hover:opacity-70"
              }`}
            >
              <input
                type="radio"
                name="stars"
                // The click was inside the frame, where Escape and the arrow keys would stay.
                autoFocus={n === start.stars}
                checked={n === stars}
                onChange={() => setStars(n)}
                aria-label={`${n} out of 5`}
                autoComplete="off"
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              ★
            </label>
          ))}
        </div>
        <label className="mt-4 block text-xs font-medium text-slate-600">
          Email
          <input
            data-native-undo
            type="text"
            inputMode="email"
            maxLength={200}
            autoComplete="off"
            value={email}
            aria-invalid={state === "no-email"}
            onChange={(e) => {
              setEmail(e.target.value);
              if (state === "no-email") setState("asking");
            }}
            className={BOX}
          />
        </label>
        {state === "no-email" && (
          <p role="alert" className="mt-1 text-xs font-medium text-red-600">
            Write an email address, like name@example.com.
          </p>
        )}
        <label className="mt-3 block text-xs font-medium text-slate-600">
          Comment (optional)
          <textarea
            data-native-undo
            rows={3}
            maxLength={2000}
            autoComplete="off"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={`${BOX} resize-y leading-relaxed`}
          />
        </label>
        <label className="mt-3 block text-xs font-medium text-slate-600">
          Name (optional)
          <input
            data-native-undo
            maxLength={200}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={BOX}
          />
        </label>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          This is a real rating. It goes to Messages and counts in the average, like a visitor&apos;s.
          {comments && " The comment can go on the page, with the name, if it's picked there. Never the email."}
        </p>
        {(state === "failed" || state === "too-many") && (
          <p role="alert" className="mt-2 text-xs font-medium text-red-600">
            {state === "failed"
              ? "It didn't send. Check your internet connection and try again."
              : "That's a lot from one place. Try again in an hour."}
          </p>
        )}
        <div className="mt-4 flex justify-end">
          <button
            onClick={send}
            disabled={state === "sending"}
            className="rounded-md bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {state === "sending" ? "Sending…" : "Send rating"}
          </button>
        </div>
      </div>
    );
  }
  return (
    <Modal title={`Rate ${title || "this site"}`} onClose={onClose}>
      {body}
    </Modal>
  );
}
