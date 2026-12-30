"use client";

import { useState } from "react";
import { copyText } from "@/lib/clipboard";

/** A link to send to somebody, and a button that copies it. */
export default function LinkRow({ url, plain }: { url: string; plain?: boolean }) {
  const [copied, setCopied] = useState(false);
  const look = "min-w-0 flex-1 truncate rounded-md bg-slate-50 px-3 py-2 text-sm font-medium text-indigo-700";
  const words = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <div className="flex items-center gap-2">
      {plain ? (
        // For the other person: opening it yourself is no use.
        <span className={look}>{words}</span>
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${look} hover:underline`}>
          {words}
        </a>
      )}
      <button
        onClick={async () => {
          if (!(await copyText(url))) return;
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }}
        className="rounded-md border border-slate-300 px-3 py-2 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
