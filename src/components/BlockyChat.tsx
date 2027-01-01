"use client";

import { useEffect, useRef, useState } from "react";
import { applyChanges, pageToOpen } from "@/lib/aiNotes";
import { siteToAiPage } from "@/lib/aiPage";
import { askBlocky } from "@/lib/blocky";
import { anyNumber, writeSite } from "@/lib/blockyWrites";
import { WINDOWS, type Window } from "@/lib/blockyKnows";
import { blockDef } from "@/lib/blocks";
import { checkNewLinks, newLinks } from "@/lib/checkLink";
import { inPlaceOf } from "@/lib/finish";
import { fetchPicture, searchPictures, withPicture, type Found, type PictureSearch } from "@/lib/findPictures";
import { mergeChange } from "@/lib/merge";
import { keepPicture } from "@/lib/pastedPicture";
import { migrate } from "@/lib/site";
import type { Block, Site } from "@/lib/types";
import BlockyFace from "./BlockyFace";
import { useClaude } from "./useClaude";

type Turn = {
  id: number;
  who: "you" | "blocky";
  text: string;
  undo?: (current: Site) => Site;
  undone?: boolean;
  /** Puts in the links that were left out for going nowhere. */
  anyway?: () => Turn["undo"];
  /** Things they might have meant. */
  options?: string[];
  /** A window it can't open by itself, to press a button for. */
  open?: Window;
  /** Pictures from the web to choose from, and how far through them we are. */
  pictures?: { search: PictureSearch; found: Found[]; from: number; chosen?: string };
};

/** How many pictures are shown at a time. */
const A_HANDFUL = 6;

/** The settings Claude can change, as they are now, and whether it's online. */
function aboutSite(site: Site, published: boolean): string {
  const night = site.night === true ? "auto" : (site.night ?? "off");
  return [
    `menu=${site.nav}`,
    `night=${night}`,
    site.lang && `lang=${site.lang}`,
    site.icon && `icon=${site.icon}`,
    site.unlisted && "unlisted",
    site.newTabs && "newTabs",
    site.logo && "has a logo",
    `description=${JSON.stringify((site.description ?? "").slice(0, 160))}`,
    published ? "online already" : "not online yet",
  ].filter(Boolean).join(" ");
}

/** Things worth asking for on this page, rather than the same four every time. */
function ideasFor(blocks: Block[], claude: boolean, pages: number): string[] {
  if (blocks.length === 0) {
    return ["Make a website for a small bakery", "Make a website for my band", "Make a page for a yoga studio"];
  }
  const has = (type: Block["type"]) => blocks.some((b) => b.type === type);
  return [
    !has("form") && "Add a contact form",
    !has("faq") && "Add questions people ask",
    has("hero") && "Write a better headline",
    has("image") && "Find a picture of mountains",
    claude && "Make the whole page look nicer",
    claude && pages === 1 && "Add a page about us",
    !has("prices") && "Add opening hours",
    "Pick a calmer colour",
    "Make it dark",
    "Add a team section",
    "Rounder corners",
  ]
    .filter((idea): idea is string => !!idea)
    .slice(0, 5);
}

/**
 * Talking to Blocky about the site, starting from the page on screen.
 *
 * It does what it can by itself, at once, and passes the rest to Claude when
 * there's a Claude to ask. Either way the page goes as it stands, so anything
 * typed by hand since the last message counts, and the answer is merged into the
 * page as it is when it arrives, so typing while it thinks is safe.
 */
export default function BlockyChat({
  site,
  pageId,
  selected,
  published,
  onRevised,
  onShow,
  onPage,
  onOpen,
}: {
  site: Site;
  pageId: string;
  selected: Block | null;
  published: boolean;
  /** Given a change to make, rather than a site, so it lands on the latest one. */
  onRevised: (change: (current: Site) => Site) => void;
  /** Bring a block into view. `soon` when the page is about to be drawn again. */
  onShow: (id: string, soon: boolean) => void;
  /** Go to another page. */
  onPage: (id: string) => void;
  /** Open one of the app's windows. */
  onOpen: (window: Window) => void;
}) {
  const claude = useClaude();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const count = useRef(0);
  /** What we were just talking about, for "make it bigger" and "again". */
  const last = useRef<{ id: string | null; text: string | null }>({ id: null, text: null });
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Not scrollIntoView(), which would scroll the panel around it as well.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  // As tall as what's in it, up to a point.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    // Nothing to measure while another tab is showing, and one line is right then.
    if (el.scrollHeight) el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [typed]);

  const blocks = site.pages.find((p) => p.id === pageId)?.blocks ?? [];

  const add = (turn: Omit<Turn, "id">) => setTurns((t) => [...t, { ...turn, id: ++count.current }]);
  const reply = (text: string, undo?: Turn["undo"], options?: string[], anyway?: Turn["anyway"], open?: Window) =>
    add({ who: "blocky", text, undo, options, anyway, open });

  /** Put a change on the page, and hand back the same change backwards. */
  const change = (before: Site, after: Site) => {
    onRevised((current) => mergeChange(before, after, current));
    return (current: Site) => mergeChange(after, before, current);
  };

  const takeBack = (turn: Turn) => {
    onRevised(turn.undo!);
    setTurns((t) => t.map((other) => (other.id === turn.id ? { ...other, undone: true, anyway: undefined } : other)));
  };

  /** Leave out any link in a change that goes nowhere, and find the words to say so. */
  const checked = async (after: Site) => {
    const { site: kept, problems } = await checkNewLinks(site, after);
    if (!problems.length) return { kept, note: "", anyway: undefined };
    return {
      kept,
      note: `${problems.join(" ")} So I left ${problems.length === 1 ? "that link" : "those links"} out.`,
      anyway: () => {
        change(kept, after);
        // One Undo for all of it, as if the links had been there from the start.
        return (current: Site) => mergeChange(after, site, current);
      },
    };
  };

  const linkAnyway = (turn: Turn) => {
    const undo = turn.anyway!();
    setTurns((t) => t.map((other) => (other.id === turn.id ? { ...other, undo, anyway: undefined } : other)));
  };

  /** Look for pictures, and show some. Nothing changes until one is chosen. */
  const look = async (search: PictureSearch, say?: string, undo?: Turn["undo"]) => {
    try {
      const found = await searchPictures(search.query);
      if (!found.length) return reply([undo && say, `I couldn't find a free picture of “${search.query}”. Try fewer words, or plainer ones.`].filter(Boolean).join(" "), undo);
      add({ who: "blocky", text: say || "Here's what I found. Click the one you like.", undo, pictures: { search, found, from: 0 } });
    } catch (e) {
      reply([undo && say, e instanceof Error ? e.message : "Couldn't search just now."].filter(Boolean).join(" "), undo);
    }
  };

  const choose = async (turn: Turn, picture: Found) => {
    if (busy || !turn.pictures) return;
    setBusy(true);
    const { search } = turn.pictures;
    try {
      const src = await keepPicture(await fetchPicture(picture));
      const { site: after, id } = withPicture(site, pageId, search, src);
      const undo = change(site, after);
      last.current.id = id;
      onShow(id, true);
      // Another one chosen from the same handful takes this one's place.
      setTurns((t) => t.map((other) => (other.id === turn.id ? { ...other, pictures: { ...turn.pictures!, search: { ...search, block: id, where: undefined }, chosen: picture.large } } : other)));
      reply("It's on the page. Not quite right? Click another.", undo);
    } catch (e) {
      reply(e instanceof Error ? e.message : "That picture didn't go on. Try another.");
    } finally {
      setBusy(false);
    }
  };

  /** Have Claude write a whole site. Blocky does it if Claude can't, the same as on the home page. */
  const build = async (wanted: string) => {
    setBusy(true);
    let fresh: Site | null = null;
    let say = "";
    try {
      const response = await fetch("/api/ai/page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: wanted }),
      });
      if (response.ok) {
        const data = await response.json();
        fresh = migrate(data.site);
        say = typeof data.reply === "string" ? data.reply.trim() : "";
      }
    } catch {
      // Not getting through is no reason to come back with nothing.
    }
    try {
      const { kept, note } = await checked(inPlaceOf(site, fresh ?? migrate(writeSite(wanted, anyNumber()))));
      const undo = change(site, kept);
      const home = kept.pages[0];
      if (home.id !== pageId) onPage(home.id);
      if (home.blocks[0]) onShow(home.blocks[0].id, true);
      last.current.id = home.blocks[0]?.id ?? null;
      reply([say || "Here's a first go. Read it through and change whatever isn't right.", blocks.length > 0 && "It took the place of what was here, and Undo brings that back.", note].filter(Boolean).join(" "), undo);
    } finally {
      setBusy(false);
    }
  };

  const send = async (text: string) => {
    const said = text.trim();
    if (!said || busy) return;
    setTyped("");
    add({ who: "you", text: said });

    const own = askBlocky({ site, pageId, selectedId: selected?.id ?? null, text: said, lastId: last.current.id, lastText: last.current.text, n: anyNumber(), canAsk: claude });
    if (own.show) last.current.id = own.show;
    if (own.site && !/^(?:again|more|another)\b/i.test(said)) last.current.text = said;
    if (own.undo) {
      const latest = turns.findLast((turn) => turn.undo && !turn.undone);
      if (latest) takeBack(latest);
      reply(latest ? "Put back, apart from anything you've changed yourself." : "I haven't changed anything yet. Ctrl+Z, or ⌘Z on a Mac, takes back your own changes.");
      return;
    }
    if (own.build) return build(own.build);
    if (own.find) {
      // Whatever else was asked for in the same breath.
      const undo = own.site ? change(site, own.site) : undefined;
      setBusy(true);
      await look(own.find, own.say && `${own.say} And here are some pictures. Click the one you like.`, undo);
      setBusy(false);
      return;
    }
    // All of it goes to Claude if any of it does, or the two would each do half
    // of something meant as one thing.
    if (own.missed.length === 0 || !claude) {
      let after = own.site;
      let note = "";
      let anyway: Turn["anyway"];
      // Nearly never, so everything else is still done at once.
      if (after && newLinks(site, after).length) {
        setBusy(true);
        ({ kept: after, note, anyway } = await checked(after));
        setBusy(false);
      }
      const undo = after ? change(site, after) : undefined;
      if (own.page && own.page !== pageId) onPage(own.page);
      if (own.show) onShow(own.show, !!after);
      reply([own.say, note].filter(Boolean).join(" "), undo, own.options, anyway, own.open);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/ai/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: siteToAiPage(site, pageId),
          instruction: said,
          open: site.pages.find((p) => p.id === pageId)?.slug,
          pages: site.pages.map(({ id, name, slug }) => ({ name, slug, blocks: id === pageId ? [] : siteToAiPage(site, id).blocks })),
          about: aboutSite(site, published),
          selected: selected ? blocks.findIndex((b) => b.id === selected.id) : undefined,
          last: last.current.id ? blocks.findIndex((b) => b.id === last.current.id) : undefined,
          // Enough for "no, darker" and "the other one".
          before: turns.flatMap((turn, i) => (turn.who === "you" ? [{ said: turn.text, answered: turns[i + 1]?.text }] : [])).slice(-3),
        }),
      });
      const data = await response.json();
      if (!response.ok) return reply(data?.error ?? "That didn't work. Try again?");
      const { kept: revised, note, anyway } = await checked(applyChanges(site, pageId, data.changes));
      const changed = JSON.stringify(revised) !== JSON.stringify(site);
      const undo = changed ? change(site, revised) : undefined;
      const target = pageToOpen(site, revised, data.changes, pageId);
      if (target !== pageId) onPage(target);
      const before = new Map(site.pages.find((p) => p.id === target)?.blocks.map((b) => [b.id, JSON.stringify(b)]));
      const first = revised.pages.find((p) => p.id === target)?.blocks.find((b) => before.get(b.id) !== JSON.stringify(b));
      if (first) {
        onShow(first.id, true);
        last.current.id = first.id;
      }
      // It says "made it bold" before anything has checked that it could be.
      const { say, button, read, find, ...tried } = data.changes;
      if (find) {
        // Its numbers are the blocks as they were when it was asked.
        const block = blocks[find.block - 1]?.id;
        return await look({ query: find.for, block }, [say?.trim(), note].filter(Boolean).join(" "), undo);
      }
      // It says it's linked, too, and that would be wrong.
      if (note) return reply(changed ? `${say?.trim() || "Done."} But one thing: ${note}` : note, undo, undefined, anyway, button);
      if (read && !changed && !say) return reply("I couldn't find that part. Can you say which page or block you mean?");
      if (!changed && target === pageId && !button && Object.values(tried).some((part) => part && Object.keys(part).length > 0)) {
        return reply("That one didn't take. It may be the same already, or something that part of the page can't do.");
      }
      reply(say?.trim() || (changed ? "Done." : "I left it as it was. Can you say it another way?"), undo, undefined, undefined, button);
    } catch {
      reply("I couldn't get through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const latest = turns.at(-1);

  return (
    <div className="flex h-full flex-col">
      <div ref={list} role="log" aria-label="Conversation with Blocky" className="min-h-0 flex-1 overflow-y-auto px-3.5 py-4">
        {turns.length === 0 ? (
          <div className="flex min-h-full flex-col justify-center">
            <div className="text-center">
              <span className="inline-block"><BlockyFace size={76} /></span>
              <p className="mt-3 text-base font-semibold text-slate-900">Hi, I&apos;m Blocky</p>
              <p className="mx-auto mt-1 max-w-[210px] text-xs leading-relaxed text-slate-500">
                Tell me what you want, on any page, and I&apos;ll do it. You can always undo it.
              </p>
            </div>
            <div className="mt-5 flex flex-col gap-1.5">
              {ideasFor(blocks, claude, site.pages.length).map((idea) => (
                <button
                  key={idea}
                  onClick={() => send(idea)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {idea}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {turns.map((turn) =>
              turn.who === "you" ? (
                <p key={turn.id} className="sb-pop max-w-[85%] self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-indigo-600 px-3 py-2 text-xs leading-relaxed text-white">
                  {turn.text}
                </p>
              ) : (
                <div key={turn.id} className="sb-pop flex max-w-[94%] items-end gap-2">
                  <BlockyFace size={24} mood={turn === latest && turn.undo && !turn.undone ? "happy" : "idle"} />
                  <div className="min-w-0">
                    <p className="whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-slate-100 px-3 py-2 text-xs leading-relaxed text-slate-800">
                      {turn.text}
                    </p>
                    {turn.pictures && (
                      <div className="mt-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          {turn.pictures.found.slice(turn.pictures.from, turn.pictures.from + A_HANDFUL).map((picture) => (
                            <button
                              key={picture.large}
                              onClick={() => choose(turn, picture)}
                              disabled={busy}
                              aria-label={`Use this picture: ${picture.title}`}
                              className={`aspect-[4/3] overflow-hidden rounded-lg border-2 bg-slate-100 transition hover:border-indigo-500 disabled:opacity-60 ${
                                turn.pictures!.chosen === picture.large ? "border-indigo-600" : "border-transparent"
                              }`}
                            >
                              {/* Straight from where it was found: only the one that's chosen is kept. */}
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={picture.small} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                            </button>
                          ))}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 px-1">
                          <span className="whitespace-nowrap text-[10px] text-slate-500">Free to use</span>
                          {turn.pictures.found.length > A_HANDFUL && (
                            <button
                              onClick={() =>
                                setTurns((t) =>
                                  t.map((other) => {
                                    if (other.id !== turn.id || !other.pictures) return other;
                                    const next = other.pictures.from + A_HANDFUL;
                                    return { ...other, pictures: { ...other.pictures, from: next < other.pictures.found.length ? next : 0 } };
                                  })
                                )
                              }
                              className="whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 transition pointer-coarse:px-2.5 pointer-coarse:py-1.5 pointer-coarse:text-xs hover:bg-indigo-50"
                            >
                              Show others
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {turn === latest && turn.options && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {turn.options.map((option) => (
                          <button
                            key={option}
                            onClick={() => send(option)}
                            className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-left text-[11px] font-medium text-indigo-700 transition hover:border-indigo-400 hover:bg-indigo-50"
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                    {turn.open && (
                      <button
                        onClick={() => onOpen(turn.open!)}
                        className="ml-1 mt-1.5 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition hover:border-indigo-400 hover:bg-indigo-50"
                      >
                        {WINDOWS[turn.open]}
                      </button>
                    )}
                    {turn.anyway && (
                      <button
                        onClick={() => linkAnyway(turn)}
                        className="ml-1 mt-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 transition pointer-coarse:px-2.5 pointer-coarse:py-1.5 pointer-coarse:text-xs hover:bg-indigo-50"
                      >
                        Use it anyway
                      </button>
                    )}
                    {turn.undo && (
                      <button
                        onClick={() => takeBack(turn)}
                        disabled={turn.undone}
                        className="ml-1 mt-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 transition pointer-coarse:px-2.5 pointer-coarse:py-1.5 pointer-coarse:text-xs hover:bg-indigo-50 disabled:text-slate-400 disabled:hover:bg-transparent"
                      >
                        {turn.undone ? "Undone" : "Undo"}
                      </button>
                    )}
                  </div>
                </div>
              )
            )}
            {busy && (
              <div className="sb-pop flex items-end gap-2" role="status" aria-label="Blocky is thinking">
                <BlockyFace size={24} mood="thinking" />
                <span className="sb-dots flex gap-1 rounded-2xl rounded-bl-md bg-slate-100 px-3 py-3 text-slate-500">
                  <i /><i /><i />
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="px-3 pb-3">
        {selected && (
          <p className="mb-1.5 truncate px-1 text-[11px] text-slate-500">
            “This” means the {blockDef(selected.type).name.toLowerCase()} you clicked
          </p>
        )}
        <div className="flex items-end gap-1.5 rounded-2xl border border-slate-300 bg-white p-1.5 transition focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100">
          <textarea
            ref={box}
            data-native-undo
            rows={1}
            maxLength={400}
            value={typed}
            autoComplete="off"
            aria-label="Ask Blocky"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              // Enter also picks a word in a Japanese or Chinese keyboard.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(typed);
              }
            }}
            placeholder="Ask Blocky…"
            className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-xs leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
          />
          <button
            onClick={() => send(typed)}
            disabled={busy || !typed.trim()}
            aria-label="Send"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-40"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 12V2M2.5 6.5 7 2l4.5 4.5" />
            </svg>
          </button>
        </div>
        <p className="mt-1.5 px-1 text-[10px] leading-snug text-slate-400">
          {claude
            ? "For harder requests, Blocky sends this site's words to Claude."
            : "Blocky works right here in your browser."}
        </p>
      </div>
    </div>
  );
}
