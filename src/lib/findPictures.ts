import { newBlock } from "./blocks";
import { aboveFooter } from "./site";
import type { Site } from "./types";

/**
 * Finding a picture on the web.
 *
 * Only ones given away for good (CC0, or out of copyright), so nobody ends up owing a
 * photographer a credit they didn't know about. Which one is right is for a person to
 * say: the first result for "wedding flowers" is an empty marquee.
 *
 * It's asked from the browser and not from our server. Wikimedia turns a server asking
 * for everybody away as too busy, and Openverse allows ten searches a day from one address.
 */

export type Found = { small: string; large: string; title: string };

/** `query` is empty when they didn't say what of. */
export type PictureSearch = { query: string; yours?: boolean; where?: "top" | "bottom"; block?: string };

const PIC = "(?:(?:a|an|the|this|that|some|any|me|us|my|our|another|new|nice|good|great|better|beautiful|pretty|cool|free|stock|different|real|big|few) )*(?:pictures?|photos?|images?|pics?|photographs?)";
const WEB = "(?:(?:on|from|off|in) )?(?:the )?(?:web|internet|online|net|google)";
const OF = "(?:of|with|showing|about|for)";
const ASKED = [
  new RegExp(`^(?:search|look|google|browse|hunt)(?: ${WEB})?(?: (?:for|up))? ${PIC}(?: ${WEB})?(?: ${OF} (.+))?$`, "i"),
  new RegExp(`^(?:find|get|fetch|grab|choose|pick|show|search|download)(?: (?:me|us))? ${PIC}(?: ${WEB})?(?: ${OF} (.+))?$`, "i"),
  new RegExp(`^(?:add|put|insert|use|give me|i want|i need|i'd like|we need) (?:in )?${PIC} of (.+)$`, "i"),
  new RegExp(`^(?:change|swap|replace|switch) (?:${PIC}|it|this)(?: out)? (?:to|for|with|into) ${PIC} of (.+)$`, "i"),
];
/** "Search the web for sunflowers" is about pictures only if a picture is what's selected. */
const LOOSE = new RegExp(`^(?:search|look on|browse) ${WEB} for (.+)$`, "i");

export function pictureAsked(text: string, onPicture: boolean): PictureSearch | null {
  let said: string | undefined;
  const found = ASKED.some((rule) => {
    const m = rule.exec(text);
    if (m) said = m[1] ?? "";
    return !!m;
  });
  if (!found) {
    const loose = onPicture ? LOOSE.exec(text) : null;
    if (!loose) return null;
    said = loose[1];
  }
  let query = said!.trim();
  // The rest of it is another request, and this would do only half.
  if (/[,;]|\b(?:and|then) (?:then |also )?(?:put|make|add|change|move|write|remove|delete|set|turn|give|use)\b/i.test(query)) return null;
  const where = / (?:at|to|on|in|near) the (?:very )?(top|bottom|end)(?: of (?:the|my) (?:page|site))?$/i.exec(query);
  if (where) query = query.slice(0, where.index);
  query = query
    .replace(new RegExp(` (?:from|on|off) ${WEB}$| online$`, "i"), "")
    .replace(/^(?:(?:the|my|this) )?(?:(?:web)?site|(?:home)?page|it|this|here)$| (?:for|on|to) (?:the|my|this) (?:(?:web)?site|(?:home)?page)$| here$/i, "")
    .trim();
  if (/^(?:me|us|myself|ourselves|my|our)\b/i.test(query)) return { query: "", yours: true };
  query = query.replace(/^(?:a|an|the|some|any|lots of) /i, "");
  return { query, ...(where && { where: where[1].toLowerCase() === "top" ? "top" : "bottom" }) };
}

/** Words that look for something else, or that no caption would have in it. */
const SMALL = new Set("a an the of with in on at and or for to from by some very really nice".split(" "));

export function searchWords(query: string): string {
  const words = query.toLowerCase().normalize("NFC").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const kept = words.filter((word) => !SMALL.has(word));
  return (kept.length ? kept : words).slice(0, 6).join(" ");
}

/** Commons is an encyclopedia's cupboard, so it has everything in it. */
const NOT_THESE = ["nude", "nudity", "naked", "sex", "sexual", "erotic", "porn", "penis", "vulva", "genital", "corpse", "dead", "roadkill", "wound"];
const TIMEOUT = 9000;

async function json(url: URL): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

type CommonsPage = {
  index: number;
  title: string;
  imageinfo?: { url: string; thumburl?: string; width: number; extmetadata?: { LicenseShortName?: { value?: string } } }[];
};

async function fromCommons(words: string): Promise<Found[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "40",
    // Photos, wide enough for a page, and marked as given away (Q6938433 is CC0).
    gsrsearch: `${words} filemime:image/jpeg filew:>999 haswbstatement:P275=Q6938433 ${NOT_THESE.map((w) => `-${w}`).join(" ")}`,
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: "330",
    iiextmetadatafilter: "LicenseShortName",
  }).toString();
  const { query, error } = (await json(url)) as { query?: { pages?: Record<string, CommonsPage> }; error?: unknown };
  // "Too busy" arrives as a success with this in it.
  if (error) throw new Error("busy");
  return Object.values(query?.pages ?? {})
    .sort((a, b) => a.index - b.index)
    .flatMap(({ title, imageinfo }) => {
      const info = imageinfo?.[0];
      if (!info?.thumburl || !/^(?:CC0|Public domain)/i.test(info.extmetadata?.LicenseShortName?.value ?? "")) return [];
      // Only a few widths are allowed, and these are two of them.
      const width = info.width > 1920 ? 1920 : info.width > 1280 ? 1280 : 960;
      return [{
        small: info.thumburl,
        large: info.thumburl.replace(/\/330px-/, `/${width}px-`),
        title: title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " "),
      }];
    });
}

async function fromOpenverse(words: string): Promise<Found[]> {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.search = new URLSearchParams({ q: words, license: "cc0,pdm", extension: "jpg", size: "large,medium", page_size: "20", mature: "false" }).toString();
  const { results } = (await json(url)) as { results?: { url: string; thumbnail: string; title: string | null }[] };
  return (results ?? []).filter((r) => /^https:/.test(r.url) && /^https:/.test(r.thumbnail)).map((r) => ({ small: r.thumbnail, large: r.url, title: r.title ?? words }));
}

/** Pictures of it, best first. Empty if there are none; throws if nobody could be asked. */
export async function searchPictures(query: string): Promise<Found[]> {
  const words = searchWords(query);
  if (!words) return [];
  let failed = false;
  for (const ask of [fromCommons, fromOpenverse]) {
    try {
      const found = await ask(words);
      if (found.length) return found;
    } catch {
      failed = true;
    }
  }
  if (failed) throw new Error("Couldn't search for pictures just now. Try again in a minute.");
  return [];
}

/** The picture itself, or its address if only our server may read it. */
export async function fetchPicture({ large }: Found): Promise<Blob | string> {
  try {
    const response = await fetch(large, { signal: AbortSignal.timeout(20_000), credentials: "omit", referrerPolicy: "no-referrer" });
    const blob = await response.blob();
    if (response.ok && blob.type.startsWith("image/")) return blob;
  } catch {
    // Not every site lets another one's page read its pictures.
  }
  return large;
}

/** Put a picture in the block it was found for, or in a new one. */
export function withPicture(site: Site, pageId: string, { query, block, where }: PictureSearch, src: string): { site: Site; id: string } {
  const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0];
  const alt = query.charAt(0).toUpperCase() + query.slice(1);
  const at = page.blocks.findIndex((b) => b.id === block);
  const there = page.blocks[at];
  const blocks = [...page.blocks];
  let id = there?.id;
  if (there?.type === "image" || there?.type === "split") {
    blocks[at] = { ...there, props: { ...there.props, src, alt } };
  } else if (there?.type === "gallery") {
    blocks[at] = { ...there, props: { ...there.props, items: [...(Array.isArray(there.props.items) ? there.props.items : []), { src, alt }] } };
  } else {
    const fresh = newBlock("image");
    fresh.props = { ...fresh.props, src, alt };
    id = fresh.id;
    const slot = where === "top" ? (blocks[0]?.type === "hero" ? 1 : 0) : where === "bottom" || at === -1 ? aboveFooter(blocks) : Math.min(at + 1, aboveFooter(blocks));
    blocks.splice(slot, 0, fresh);
  }
  return { site: { ...site, pages: site.pages.map((p) => (p.id === page.id ? { ...p, blocks } : p)) }, id: id! };
}
