import { blockDef, normalizeUrl, youtubeId } from "./blocks";
import { lookAt } from "./liveClient";
import type { Block, Field, Site } from "./types";

const isWeb = (url: string) => /^https?:/i.test(url);

/**
 * Where to ask about a video. YouTube answers "here you are" for one that doesn't
 * exist, and says so on the page; the address that describes a video is honest.
 */
function askAbout(url: string): string | null {
  const id = youtubeId(url);
  if (id) {
    return `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  }
  return /^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?\d+/i.test(url)
    ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`
    : null;
}

/**
 * What's wrong with a link somebody typed, in words, or null if it's fine.
 *
 * Only web addresses can be looked at. An email, a phone number, a page of this
 * site or a file beside it is taken as it comes.
 */
export async function linkProblem(typed: string): Promise<string | null> {
  const url = normalizeUrl(typed.trim());
  if (!isWeb(url)) return null;
  const shown = url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  const video = askAbout(url);
  try {
    // YouTube calls an id it never gave out a bad request, not a missing page.
    const found = await lookAt(video ?? url, video ? [400] : []);
    if (found === "page") return null;
    return found === "nothing"
      ? `There's no ${video ? "video" : "page"} at ${shown}. Check the ${video ? "address" : "spelling"}.`
      : `${shown} is there, but it isn't working right now.`;
  } catch (e) {
    return e instanceof Error ? e.message : "Couldn't check that address.";
  }
}

// ---- links that came with a change, rather than from somebody typing one ----

const ANCHOR = /<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
const plain = (href: string) =>
  href.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

type Props = Record<string, unknown>;
/** Given each link, or text that may hold some, and what was in its place before. */
type Change = (value: string, was: string, type: Field["type"]) => string;

function through(fields: Field[], props: Props, was: Props | undefined, change: Change): Props {
  let next = props;
  const put = (key: string, value: unknown) => {
    if (value !== props[key]) next = { ...next, [key]: value };
  };
  for (const field of fields) {
    const value = props[field.key];
    const before = was?.[field.key];
    if (field.type === "list" && Array.isArray(value)) {
      // With one added or gone there's no telling which was which.
      const olds = Array.isArray(before) && before.length === value.length ? before : [];
      const items = value.map((item, i) => (item ? through(field.itemFields, item, olds[i], change) : item));
      if (items.some((item, i) => item !== value[i])) put(field.key, items);
    } else if (typeof value === "string" && ["link", "pagelink", "rich"].includes(field.type)) {
      put(field.key, change(value, typeof before === "string" ? before : "", field.type));
    }
  }
  return next;
}

function mapLinks(site: Site, before: Site | null, change: Change): Site {
  const old = new Map<string, Block>(before?.pages.flatMap((page) => page.blocks.map((b) => [b.id, b] as const)));
  const pages = site.pages.map((page) => {
    const blocks = page.blocks.map((block) => {
      // A kind this version has never heard of.
      const fields = blockDef(block.type)?.fields;
      if (!fields) return block;
      const props = through(fields, block.props, old.get(block.id)?.props, change);
      return props === block.props ? block : { ...block, props };
    });
    return blocks.some((block, i) => block !== page.blocks[i]) ? { ...page, blocks } : page;
  });
  return pages.some((page, i) => page !== site.pages[i]) ? { ...site, pages } : site;
}

/** Every web address on a site that something links to. */
function webLinks(site: Site): Set<string> {
  const found = new Set<string>();
  const note = (href: string) => {
    const url = normalizeUrl(href);
    if (isWeb(url)) found.add(url);
  };
  mapLinks(site, null, (value, _was, type) => {
    if (type === "rich") for (const [, href] of value.matchAll(ANCHOR)) note(plain(href));
    else note(value);
    return value;
  });
  return found;
}

/** The web addresses a change brings with it. */
export function newLinks(before: Site | null, after: Site): string[] {
  const had = before ? webLinks(before) : new Set<string>();
  return [...webLinks(after)].filter((url) => !had.has(url));
}

/** Put links back to what they were. One that wasn't there before goes, and leaves its words. */
export function withoutLinks(before: Site | null, after: Site, bad: string[]): Site {
  const isBad = (href: string) => bad.includes(normalizeUrl(href));
  return mapLinks(after, before, (value, was, type) => {
    // "#" is a button that goes nowhere. An empty one would load the page again.
    if (type !== "rich") return isBad(value) ? was || (type === "pagelink" ? "#" : "") : value;
    return value.replace(ANCHOR, (link, href, words) => {
      if (!isBad(plain(href))) return link;
      return [...was.matchAll(ANCHOR)].find((old) => old[2] === words)?.[0] ?? words;
    });
  });
}

/** More than anybody asks for at once, and few enough to look at together. */
const MOST = 12;

/**
 * Look at the links a change brings, and give back the change without any that go
 * nowhere, with what was wrong with them. The very same object if they're all fine.
 */
export async function checkNewLinks(before: Site | null, after: Site): Promise<{ site: Site; problems: string[] }> {
  const links = newLinks(before, after).slice(0, MOST);
  const found = await Promise.all(links.map(linkProblem));
  const bad = links.filter((_, i) => found[i]);
  if (!bad.length) return { site: after, problems: [] };
  return {
    site: withoutLinks(before, after, bad),
    // The same words for each when it's the connection that's down.
    problems: [...new Set(found.filter((problem): problem is string => !!problem))],
  };
}
