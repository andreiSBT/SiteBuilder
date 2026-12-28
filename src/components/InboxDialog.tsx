"use client";

import { useState } from "react";
import type { Message } from "@/lib/inboxStore";
import { timeAgo } from "@/lib/projects";
import { useDialog } from "./Dialogs";
import Modal from "./Modal";

const action =
  "rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium transition hover:bg-slate-100";

/** Everything sent through this person's contact forms, newest first. */
export default function InboxDialog({
  messages,
  onRead,
  onRemove,
  onClose,
}: {
  messages: Message[];
  onRead: (id: string, read: boolean) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const dialog = useDialog();

  const remove = async (message: Message) => {
    const ok = await dialog.confirm({
      title: `Delete the message from ${message.name}?`,
      message: "This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok || (await onRemove(message.id))) return;
    dialog.alert({ title: "Couldn't delete it", message: "Try again in a moment." });
  };

  return (
    <Modal title="Messages" wide onClose={onClose}>
      {messages.length === 0 && (
        <p className="px-6 py-14 text-center text-sm leading-relaxed text-slate-500">
          Nothing yet. When somebody fills in a contact form on one of your sites, it turns up
          here.
        </p>
      )}
      <ul className="divide-y divide-slate-100">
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
                className="flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-slate-50"
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${message.read ? "" : "bg-indigo-600"}`}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-sm text-slate-900 ${message.read ? "" : "font-semibold"}`}
                  >
                    {message.name}
                  </span>
                  {!open && (
                    <span className="block truncate text-xs text-slate-500">{message.body}</span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[11px] text-slate-400">
                  <span className="block max-w-40 truncate">{message.site}</span>
                  {timeAgo(message.at)}
                </span>
              </button>
              {open && (
                <div className="px-5 pb-4 pl-10">
                  <p className="text-xs text-slate-500">
                    {message.email}
                    {message.phone && ` · ${message.phone}`} ·{" "}
                    {new Date(message.at).toLocaleString()}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">
                    {message.body}
                  </p>
                  <div className="mt-3 flex gap-1.5">
                    <a
                      href={`mailto:${encodeURIComponent(message.email)}?subject=${encodeURIComponent(`Re: your message to ${message.site}`)}`}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700"
                    >
                      Reply by email
                    </a>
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
