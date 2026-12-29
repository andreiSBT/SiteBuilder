import { keepFootersLast } from "./site";
import type { Site } from "./types";

/**
 * Undo and redo, as plain values.
 *
 * The whole app is one immutable `Site`, so a history is just the old ones kept
 * in a list — they share everything that didn't change, which makes a hundred
 * of them cheap.
 */
export type History = {
  site: Site;
  past: Site[];
  future: Site[];
  /** What the last change touched, when it started, and when it last moved. */
  burst: { what: string; from: number; at: number } | null;
};

const LIMIT = 100;
/** Changes to the same thing this close together are one step… */
const PAUSE = 1000;
/** …but a long run of typing still gets broken up, or one undo loses the lot. */
const LONGEST = 5000;

export const startHistory = (site: Site): History => ({
  site: keepFootersLast(site),
  past: [],
  future: [],
  burst: null,
});

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function changedKeys(a: object, b: object): string[] {
  const from = a as Record<string, unknown>;
  const to = b as Record<string, unknown>;
  return [...new Set([...Object.keys(from), ...Object.keys(to)])].filter(
    (key) => !same(from[key], to[key])
  );
}

/**
 * Name the one thing a change touched, so typing a word or dragging a slider
 * is a single step. "" means nothing worth undoing happened, and null means it
 * was bigger than one thing — adding, deleting, moving — which always gets a
 * step to itself.
 */
function whatChanged(before: Site, after: Site): string | null {
  // An address is a fact about the world, not an edit: undoing one wouldn't
  // take the page down, it would only forget where it is. Same for an inbox.
  const keys = changedKeys(before, after).filter((key) => key !== "published" && key !== "inbox");
  if (keys.length === 0) return "";
  if (keys.length > 1) return null;
  const [key] = keys;
  if (key === "theme") {
    const parts = changedKeys(before.theme, after.theme);
    return parts.length === 1 ? `theme.${parts[0]}` : null;
  }
  if (key !== "pages") return key;

  if (before.pages.length !== after.pages.length) return null;
  const touched: string[] = [];
  for (let p = 0; p < after.pages.length; p++) {
    const was = before.pages[p];
    const now = after.pages[p];
    if (was === now) continue;
    if (was.id !== now.id || was.name !== now.name || was.blocks.length !== now.blocks.length) {
      return null;
    }
    for (let i = 0; i < now.blocks.length; i++) {
      if (was.blocks[i] === now.blocks[i]) continue;
      if (was.blocks[i].id !== now.blocks[i].id) return null;
      const props = changedKeys(was.blocks[i].props, now.blocks[i].props);
      if (props.length) touched.push(`${now.blocks[i].id}.${props.sort().join("+")}`);
    }
  }
  // A block moved past a footer that stays at the bottom ends up where it was.
  if (touched.length === 0) return "";
  return touched.length === 1 ? touched[0] : null;
}

export function record(history: History, next: Site, now: number): History {
  // Every change comes through here: added, dropped, pasted, or made by Claude.
  const site = keepFootersLast(next);
  if (site === history.site) return history;
  const what = whatChanged(history.site, site);
  if (what === "") return { ...history, site };

  const { burst } = history;
  const carriesOn =
    what !== null &&
    burst?.what === what &&
    now - burst.at < PAUSE &&
    now - burst.from < LONGEST;
  return {
    site,
    past: carriesOn ? history.past : [...history.past, history.site].slice(-LIMIT),
    future: [],
    burst: what === null ? null : { what, from: carriesOn ? burst.from : now, at: now },
  };
}

/** Where it's published, and its inbox, are carried across, whichever way we're going. */
const withAddress = (site: Site, current: Site): Site => ({
  ...site,
  published: current.published,
  inbox: current.inbox,
});

export function undo(history: History): History {
  const back = history.past.at(-1);
  if (!back) return history;
  return {
    site: withAddress(back, history.site),
    past: history.past.slice(0, -1),
    future: [history.site, ...history.future],
    burst: null,
  };
}

export function redo(history: History): History {
  const [next, ...future] = history.future;
  if (!next) return history;
  return {
    site: withAddress(next, history.site),
    past: [...history.past, history.site],
    future,
    burst: null,
  };
}

/** The page a step is about, so undoing something out of sight goes to it. */
export function pageTouched(from: Site, to: Site): string | null {
  const page = to.pages.find((p) => {
    const was = from.pages.find((q) => q.id === p.id);
    return !was || !same(was, p);
  });
  return page?.id ?? null;
}
