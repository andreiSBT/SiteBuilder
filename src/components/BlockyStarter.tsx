"use client";

import { useState } from "react";
import { anyNumber, writeSite } from "@/lib/blockyWrites";
import { checkNewLinks } from "@/lib/checkLink";
import { migrate } from "@/lib/site";
import type { Site } from "@/lib/types";
import BlockyFace from "./BlockyFace";
import { useDialog } from "./Dialogs";
import { useClaude } from "./useClaude";

const EXAMPLES = [
  ["Bakery", "A website for a bakery called Olive & Rye. We bake sourdough and birthday cakes."],
  ["Robotics club", "A page for our school robotics club. We build combat robots and meet on Thursdays."],
  ["Wedding", "A website for a wedding, with the plan for the day and how to reply."],
  ["Dog walker", "A website for a dog walking business. We send a photo from every walk."],
];

/**
 * Say what the site is for and get a finished one.
 *
 * Claude writes it where there's a Claude to ask. Where there isn't, or it's
 * done for the day, Blocky writes it from what it knows: less surprising, but
 * nobody is ever told to come back tomorrow.
 */
export default function BlockyStarter({ onWritten }: { onWritten: (site: Site) => void }) {
  const claude = useClaude();
  const dialog = useDialog();
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const write = async () => {
    const said = description.trim();
    if (!said || busy) return;
    const own = () => onWritten(migrate(writeSite(said, anyNumber())));
    if (!claude) return own();
    setBusy(true);
    try {
      const response = await fetch("/api/ai/page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: said }),
      });
      if (!response.ok) return own();
      const { site, problems } = await checkNewLinks(null, migrate((await response.json()).site));
      onWritten(site);
      if (problems.length) {
        dialog.alert({
          title: problems.length === 1 ? "One link was left out" : "Some links were left out",
          message: `${problems.join(" ")} The words are still there, so you can link them yourself.`,
        });
      }
    } catch {
      own();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5 sm:p-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:gap-8">
        <div className="shrink-0 sm:pt-2">
          <BlockyFace size={104} mood={busy ? "thinking" : "idle"} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Tell Blocky what you&apos;re making</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-slate-600">
            A sentence or two is enough. You get a whole page with real words on it, and then you can change anything.
          </p>
          <div className="mt-4 rounded-2xl border border-slate-300 bg-white p-2 transition focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-200">
            <textarea
              rows={3}
              maxLength={600}
              value={description}
              autoComplete="off"
              disabled={busy}
              aria-label="What's the site for?"
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends; Shift+Enter is a new line.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  write();
                }
              }}
              placeholder="A website for my…"
              className="block w-full resize-none bg-transparent px-2.5 py-1.5 text-[15px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-3 pl-2.5">
              <p className="text-xs text-slate-500" role="status">
                {busy ? "Writing your page. This takes about half a minute." : claude ? "Written with Claude" : ""}
              </p>
              <button
                onClick={write}
                disabled={busy || !description.trim()}
                className="shrink-0 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
              >
                {busy ? "Writing…" : "Build it"}
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">For example</span>
            {EXAMPLES.map(([name, text]) => (
              <button
                key={name}
                onClick={() => setDescription(text)}
                disabled={busy}
                className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-medium text-indigo-700 transition hover:border-indigo-400 disabled:opacity-60"
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
