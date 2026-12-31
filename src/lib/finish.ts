import { contrast } from "./bands";
import { BLOCKS, newBlock } from "./blocks";
import { richToText, sanitizeRich } from "./sanitize";
import type { Block, Site, Theme } from "./types";

/**
 * The last touches on a site that Blocky or Claude has just written.
 *
 * These are the things whoever wrote it can't judge without seeing it, or shouldn't
 * have to spend words on: how big a headline can go before it fills the screen, which
 * page a button leads to, the same footer on every page. They're only for a site made
 * from nothing. One that somebody has worked on is theirs.
 */

const lengthOf = (rich: unknown) => richToText(String(rich ?? "")).trim().length;

/** As big as the words can go. A long headline an inch high is a wall. */
export function headlineSize(heading: unknown): number {
  const long = lengthOf(heading);
  return long <= 16 ? 128 : long <= 28 ? 104 : long <= 42 ? 80 : long <= 60 ? 64 : 0;
}

const sized = (words: string, size: number) => sanitizeRich(`<span style="font-size:${size}px">${words}</span>`);

/** One block, with its big words big. */
export function dressed(block: Block, theme: Theme): Block {
  const p = block.props;
  const roomy = theme.maxWidth >= 900;
  if (block.type === "hero" && !Number(p.size) && ["tall", "screen"].includes(String(p.height))) {
    return { ...block, props: { ...p, size: headlineSize(p.heading) } };
  }
  if (block.type === "heading" && !Number(p.size) && roomy && lengthOf(p.text) <= 36) {
    return { ...block, props: { ...p, size: 52 } };
  }
  const items = Array.isArray(p.items) ? (p.items as Record<string, unknown>[]) : [];
  // Cards with no card and no emoji are only words, so their titles have to carry it.
  if (block.type === "features" && p.cardStyle === "plain" && items.length && items.every((i) => !i.icon && lengthOf(i.title) <= 18 && !/<span/i.test(String(i.title)))) {
    const size = items.every((i) => lengthOf(i.title) <= 12) ? 44 : 32;
    return { ...block, props: { ...p, gap: Math.max(32, Number(p.gap) || 0), items: items.map((i) => ({ ...i, title: sized(String(i.title), size) })) } };
  }
  // Under a picture that touches the side of the screen, a caption touches it too.
  if (block.type === "gallery" && (p.captions === "over" || p.edge === "yes")) {
    return {
      ...block,
      props: { ...p, captions: "over", items: items.map((i) => ({ ...i, caption: String(i.caption ?? "").replace(/^<strong>([^<]{1,24})<\/strong>/, (_, name) => `<strong>${sized(name, 30)}</strong>`) })) },
    };
  }
  return block;
}

/** Which prop is a button's address, and which is its words. */
const BUTTONS: Partial<Record<Block["type"], [link: string, words: string]>> = {
  hero: ["buttonLink", "buttonText"],
  split: ["buttonLink", "buttonText"],
  button: ["link", "text"],
};

/** A whole site that has just been written. */
export function finished(site: Site): Site {
  const slugs = new Set(site.pages.map((page) => page.slug));
  const contact = site.pages.find((page, i) => i > 0 && page.blocks.some((b) => b.type === "form")) ?? site.pages[1];
  let foot = site.pages[0]?.blocks.find((b) => b.type === "footer");
  // Nobody gave it any links, so the one there is only an example of one.
  if (foot && JSON.stringify(foot.props.links) === JSON.stringify(BLOCKS.footer.defaults().links)) {
    foot = { ...foot, props: { ...foot.props, links: site.pages.slice(1).map(({ name, slug }) => ({ label: name, href: `#${slug}` })) } };
  }

  // Turned over, a dark site would end in a white one.
  const strong = (contrast(site.theme.bg, "#ffffff") ?? 1) > 8 ? "soft" : "swap";
  const bare = (block: Block) => !block.props.back || block.props.back === "none";

  const pages = site.pages.map((page, i) => {
    const blocks = page.blocks.flatMap((block): Block[] => {
      if (foot && block.id === foot.id) return [foot];
      const button = BUTTONS[block.type];
      const link = button && String(block.props[button[0]] ?? "").trim();
      let next = dressed(block, site.theme);
      if (button && block.props[button[1]] && (!link || (link.startsWith("#") && !slugs.has(link.slice(1))))) {
        // A button that does nothing is worse than none. On one page there's nowhere for it to go.
        const to = contact && contact !== page ? contact : undefined;
        if (!to && block.type === "button") return [];
        next = { ...next, props: { ...next.props, ...(to ? { [button[0]]: `#${to.slug}` } : { [button[1]]: "" }) } };
      }
      return [next];
    });
    if (foot && !blocks.some((b) => b.type === "footer")) blocks.push({ ...newBlock("footer"), props: { ...foot.props } });
    // A page that's one colour from top to bottom looks unfinished beside a first page that isn't.
    const form = blocks.find((b) => b.type === "form");
    const last = blocks.findLast((b) => b.type !== "footer" && b.type !== "heading");
    const lift = i > 0 && blocks.every((b) => b.type === "footer" || bare(b)) ? (form ?? last) : undefined;
    return {
      ...page,
      blocks: blocks.map((b) => {
        const back = !bare(b) ? undefined : b.type === "footer" ? strong : b === lift ? (b === form ? strong : "soft") : undefined;
        return back ? { ...b, props: { ...b.props, back } } : b;
      }),
    };
  });
  return { ...site, pages };
}

/**
 * A site that was asked for in the editor, in place of the one page that's there.
 * The page keeps its id, so it's still the one on screen, and the settings are kept.
 */
export function inPlaceOf(site: Site, fresh: Site): Site {
  const untitled = /^(?:my new site|untitled)?$/i.test(site.title.trim());
  const [home, ...others] = fresh.pages;
  return {
    ...site,
    title: untitled ? fresh.title : site.title,
    theme: fresh.theme,
    nav: true,
    pages: [{ ...home, id: site.pages[0].id }, ...others],
  };
}
