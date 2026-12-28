import type { Block, Site } from "./types";

/**
 * Put somebody else's change onto a site that has moved on since they saw it.
 *
 * Claude takes a while to answer, and nothing stops you typing meanwhile. Its
 * answer is about the page as it was when you asked, so writing it straight
 * over the page as it is now would throw that typing away. Undo is the same
 * problem backwards: it should take back Claude's change, not yours.
 *
 * So this compares three versions — where the change started (`base`), where it
 * ended up (`theirs`), and what's on screen (`mine`) — and carries over only
 * what `theirs` changed. Where both changed the same thing, `mine` wins: words
 * somebody typed are never the ones to lose.
 */

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

function mergeValue(base: unknown, theirs: unknown, mine: unknown): unknown {
  if (same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  // A list with the same number of things in it can be compared one at a time,
  // so rewording one card doesn't undo typing in the next.
  if (
    Array.isArray(base) &&
    Array.isArray(theirs) &&
    Array.isArray(mine) &&
    base.length === theirs.length &&
    base.length === mine.length
  ) {
    return mine.map((value, i) => mergeValue(base[i], theirs[i], value));
  }
  if (isRecord(base) && isRecord(theirs) && isRecord(mine)) {
    const merged = { ...mine };
    for (const key of Object.keys(theirs)) {
      merged[key] = mergeValue(base[key], theirs[key], mine[key]);
    }
    return merged;
  }
  return mine;
}

/** Add blocks to a list, each after the one it followed in its own list. */
function weave(into: Block[], from: Block[], adding: Set<string>): Block[] {
  const out = [...into];
  from.forEach((block, i) => {
    if (!adding.has(block.id)) return;
    let at = 0;
    for (let before = i - 1; before >= 0; before--) {
      const found = out.findIndex((b) => b.id === from[before].id);
      if (found !== -1) {
        at = found + 1;
        break;
      }
    }
    out.splice(at, 0, block);
  });
  return out;
}

function mergeBlocks(base: Block[], theirs: Block[], mine: Block[]): Block[] {
  const inBase = new Map(base.map((b) => [b.id, b]));
  const inTheirs = new Map(theirs.map((b) => [b.id, b]));
  const inMine = new Map(mine.map((b) => [b.id, b]));

  // Everything on screen stays, unless they removed it and it hasn't been
  // touched since.
  const kept = new Map<string, Block>();
  for (const block of mine) {
    const was = inBase.get(block.id);
    const now = inTheirs.get(block.id);
    if (was && now) {
      const props = mergeValue(was.props, now.props, block.props) as Block["props"];
      kept.set(block.id, { ...block, props });
    } else if (!was || !same(was, block)) {
      kept.set(block.id, block);
    }
  }

  // Blocks they added. One that was in the base and isn't on screen was
  // deleted by hand, and stays deleted.
  const added = new Set(
    theirs.filter((b) => !inBase.has(b.id) && !inMine.has(b.id)).map((b) => b.id)
  );

  // Follow the order on screen, unless reordering is what they did.
  const shared = (list: Block[]) =>
    list.filter((b) => inBase.has(b.id) && inTheirs.has(b.id)).map((b) => b.id);
  if (same(shared(base), shared(theirs))) {
    const onScreen = mine.flatMap((b) => kept.get(b.id) ?? []);
    return weave(onScreen, theirs, added);
  }
  const ordered = theirs.flatMap((b) => kept.get(b.id) ?? (added.has(b.id) ? b : []));
  const placed = new Set(ordered.map((b) => b.id));
  const rest = [...kept.values()];
  return weave(ordered, rest, new Set(rest.map((b) => b.id).filter((id) => !placed.has(id))));
}

/** Carry a change to one page (and the title and theme) onto the current site. */
export function mergeSite(base: Site, theirs: Site, mine: Site, pageId: string): Site {
  const pageIn = (site: Site) => site.pages.find((p) => p.id === pageId);
  const was = pageIn(base);
  const now = pageIn(theirs);
  // The page has been deleted, or a different site opened, since the change
  // was asked for. There's nothing left here for it to be about.
  if (!was || !now || !pageIn(mine)) return mine;

  return {
    ...mine,
    title: mergeValue(base.title, theirs.title, mine.title) as string,
    theme: mergeValue(base.theme, theirs.theme, mine.theme) as Site["theme"],
    pages: mine.pages.map((page) =>
      page.id === pageId
        ? { ...page, blocks: mergeBlocks(was.blocks, now.blocks, page.blocks) }
        : page
    ),
  };
}
