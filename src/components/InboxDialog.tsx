"use client";

import { useState } from "react";
import type { Message } from "@/lib/inboxStore";
import { timeAgo } from "@/lib/projects";
import { useDialog } from "./Dialogs";
import Modal from "./Modal";

/** As many as the server sends for one site. Past that, older ratings aren't in the average. */
const SHOWN = 200;

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
const from = (m: Message) => m.name || m.email || "Somebody";

const action =
  "rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium transition hover:bg-slate-100";

/**
 * What's been sent through one site's contact form, newest first. Opened from the
 * home page there's no one site, so it asks which: they're never mixed together.
 */
export default function InboxDialog({
  messages: all,
  unreadIn,
  site,
  onRead,
  onShow,
  onRemove,
  onClose,
}: {
  messages: Message[];
  unreadIn: Record<string, number>;
  /** The one that's open, unless this is the home page. */
  site: { title: string; inbox?: string } | null;
  onRead: (id: string, read: boolean) => Promise<boolean>;
  /** Puts a comment on the page, or takes it off. */
  onShow: (id: string, onPage: boolean) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const dialog = useDialog();

  // Newest message first, so the sites come in that order too.
  const sites = [...new Map(all.map((m) => [m.inbox, m.site]))];
  const inbox = site ? site.inbox : (picked ?? (sites.length === 1 ? sites[0][0] : undefined));
  const name = site ? site.title : sites.find(([id]) => id === inbox)?.[1];
  const messages = all.filter((m) => m.inbox === inbox);
  const ratings = messages.flatMap((m) => m.rating ?? []);
  const average = ratings.reduce((sum, n) => sum + n, 0) / ratings.length;

  if (!site && !name && sites.length > 0) {
    return (
      <Modal title="Messages" wide onClose={onClose}>
        <ul className="flex flex-col gap-0.5 p-2">
          {sites.map(([id, title]) => (
            <li key={id}>
              <button
                onClick={() => setPicked(id)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition hover:bg-slate-50"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{title}</span>
                {unreadIn[id] > 0 && (
                  <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                    {unreadIn[id]} new
                  </span>
                )}
                <span className="shrink-0 text-xs text-slate-500">
                  {timeAgo(all.find((m) => m.inbox === id)!.at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    );
  }

  const remove = async (message: Message) => {
    const ok = await dialog.confirm({
      title: `Delete the ${message.rating ? "rating" : "message"} from ${from(message)}?`,
      message: message.rating ? "It comes out of your average too, on the page as well. This can't be undone." : "This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok || (await onRemove(message.id))) return;
    dialog.alert({ title: "Couldn't delete it", message: "Try again in a moment." });
  };

  const show = async (message: Message) => {
    if (await onShow(message.id, !message.onPage)) return;
    dialog.alert({ title: "Couldn't change that", message: "Try again in a moment." });
  };

  return (
    <Modal title={name ? `Messages for ${name}` : "Messages"} wide onClose={onClose}>
      {!site && sites.length > 1 && (
        <button
          onClick={() => {
            setPicked(null);
            setOpenId(null);
          }}
          className="w-full border-b border-slate-100 px-5 py-2.5 text-left text-xs font-medium text-indigo-700 hover:underline"
        >
          All sites
        </button>
      )}
      {messages.length === 0 && (
        <p className="px-6 py-14 text-center text-sm leading-relaxed text-slate-500">
          {site
            ? "Nothing yet. When somebody fills in this site's contact form or rates it, it turns up here."
            : "Nothing yet. When somebody fills in a contact form or rates one of your sites, it turns up here."}
        </p>
      )}
      {ratings.length > 0 && (
        <p className="flex items-baseline gap-2 border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
          <span className="text-lg font-semibold text-slate-900">{average.toFixed(1)}</span>
          <span aria-hidden="true" className="text-amber-500">★</span>
          out of 5, from {messages.length >= SHOWN ? "the latest " : ""}{ratings.length} {ratings.length === 1 ? "rating" : "ratings"}
        </p>
      )}
      <ul className="flex flex-col gap-0.5 p-2">
        {messages.map((message) => {
          const open = openId === message.id;
          return (
            <li key={message.id}>
              <button
                aria-expanded={open}
                onClick={() => {
                  setOpenId(open ? null : message.id);
                  if (!open && !message.read) onRead(message.id, true);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-50"
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${message.read ? "" : "bg-indigo-600"}`}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-sm text-slate-900 ${message.read ? "" : "font-semibold"}`}
                  >
                    {message.rating && (
                      <span role="img" aria-label={`${message.rating} out of 5`} className="mr-2 text-amber-500">
                        {stars(message.rating)}
                      </span>
                    )}
                    {from(message)}
                  </span>
                  {!open && message.body && (
                    <span className="block truncate text-xs text-slate-500">{message.body}</span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[11px] text-slate-400">
                  {message.onPage && "On the page · "}
                  {timeAgo(message.at)}
                </span>
              </button>
              {open && (
                <div className="px-3 pb-4 pl-8 pt-1">
                  <p className="text-xs text-slate-500">
                    {[message.email, message.phone, new Date(message.at).toLocaleString()].filter(Boolean).join(" · ")}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">
                    {message.body || "No comment, only the stars."}
                  </p>
                  {message.rating && message.body && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      {message.onPage === undefined
                        ? "This can't go on the page: whoever wrote it was told only you would see it."
                        : message.onPage
                          ? "This is on the page, if its Review us block shows comments. Changes take up to a minute."
                          : "Only you can see this for now."}
                    </p>
                  )}
                  <div className="mt-3 flex gap-1.5">
                    {message.body && message.onPage !== undefined && (
                      <button onClick={() => show(message)} className={`${action} text-slate-700`}>
                        {message.onPage ? "Take off the page" : "Show on the page"}
                      </button>
                    )}
                    {message.email && <a
                      href={`mailto:${encodeURIComponent(message.email)}?subject=${encodeURIComponent(`Re: your message to ${message.site}`)}`}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700"
                    >
                      Reply by email
                    </a>}
                    <button
                      onClick={() => {
                        setOpenId(null);
                        onRead(message.id, false);
                      }}
                      className={`${action} text-slate-700`}
                    >
                      Mark as unread
                    </button>
                    <button onClick={() => remove(message)} className={`${action} text-rose-600`}>
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
