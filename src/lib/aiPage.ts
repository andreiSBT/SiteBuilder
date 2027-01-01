import { z } from "zod";
import { BACK_KEYS } from "./bands";
import { BLOCK_ORDER, BLOCKS, BOX_KEYS, DEFAULT_THEME, FONT_OPTIONS, boxKey, cleanTheme, newBlock } from "./blocks";
import { finished } from "./finish";
import { richToText, sanitizeRich } from "./sanitize";
import { fromShelf, SHELF_LIST, shelfName } from "./shelf";
import { newId, newPage } from "./site";
import type { Block, BlockType, Field, Page, Site, Theme } from "./types";

/**
 * What Claude is asked to return.
 *
 * One flat shape with optional fields rather than a union per block type: it
 * describes every block the builder has, and a field that doesn't apply is
 * simply left out, which is far more forgiving than a strict union.
 */
const AiBlock = z.object({
  type: z.enum(["hero", "heading", "text", "image", "split", "button", "features", "gallery", "prices", "faq", "review", "video", "form", "spacer", "footer"]),
  /** Hero: the big line. */
  heading: z.string().optional(),
  /** Hero: the sentence under it. */
  subheading: z.string().optional(),
  /** Heading, text, button, form and footer all use this for their words. */
  text: z.string().optional(),
  /** Hero and button: what the button says. */
  buttonText: z.string().optional(),
  /** Feature grid: the line above the cards. */
  title: z.string().optional(),
  cards: z
    .array(
      z.object({
        icon: z.string().default(""),
        title: z.string(),
        body: z.string().default(""),
        /** Price list only. */
        price: z.string().optional(),
        /** Gallery only: which picture, by its name in `shelf.ts`. */
        photo: z.string().optional(),
      })
    )
    .optional(),
  /** Image: what it shows, so a real picture can be dropped in later. */
  alt: z.string().optional(),
  caption: z.string().optional(),
  /** A picture by its name in `shelf.ts`: the block's own, or what's behind it. */
  photo: z.string().optional(),
  /** How it's laid out: the choices in the side panel. Checked by `cleanLook`. */
  look: z.record(z.string(), z.unknown()).optional(),
});

export const AiPageSchema = z.object({
  title: z.string(),
  /** A hex colour that suits the subject, like "#2563eb". */
  accent: z.string(),
  font: z.enum(FONT_OPTIONS.map((o) => o.value) as [string, ...string[]]),
  blocks: z.array(AiBlock),
  /** The rest of the theme. Checked by `themeFrom`. */
  theme: z.record(z.string(), z.unknown()).optional(),
  /** The pages after the first, for a site that was asked to have some. */
  pages: z.array(z.object({ name: z.string(), blocks: z.array(AiBlock) })).optional().catch(undefined),
  /** What Blocky says about it. Never part of the page. */
  reply: z.string().optional(),
});

export type AiPage = z.infer<typeof AiPageSchema>;
export type AiItem = z.infer<typeof AiBlock>;

export const MAX_BLOCKS = 14;
/** The most one message can add. */
export const MAX_NEW = 12;

/** What these have for cards is places to go: the words of a link, and its address. */
export const HAS_LINKS = new Set<BlockType>(["footer", "review"]);

const HEX = /^#[0-9a-f]{6}$/i;

/** Set by dragging on the page, so they mean nothing to somebody who can't see it. */
const BY_HAND = new Set(["", "button"].flatMap((prefix) => BOX_KEYS.map((key) => boxKey(prefix, key))));

type LookField = Extract<Field, { type: "select" | "number" | "pagelink" }> | { key: string; label: string; type: "text" | "color" | "link" };

/**
 * The choices Claude gets for a block, read off the same list the side panel is
 * built from. A new option is one it knows about without anyone telling it.
 */
const lookFields = (type: BlockType): LookField[] =>
  BLOCKS[type].fields.filter(
    (f): f is LookField =>
      ((f.type === "select" || f.type === "number" || f.type === "pagelink" || f.type === "color" || f.type === "link") && !BY_HAND.has(f.key)) ||
      // The form and the stars have small words of their own, and they'd
      // otherwise stay in English on a page that isn't.
      ((type === "form" || type === "review") && f.type === "text" && f.key !== "buttonText")
  );

/** Somewhere a link can go, or nothing. People leave off the front, and so does Claude. */
function linkFrom(value: unknown): string | undefined {
  const link = String(value ?? "").trim();
  if (/^(?:#[\w-]*|https?:\/\/\S+|mailto:\S+|tel:[\d+ ()-]+)$/i.test(link)) return link;
  if (/^[^\s@/:]+@[^\s@/:]+\.[a-z]{2,}$/i.test(link)) return `mailto:${link}`;
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?$/i.test(link)) return `https://${link}`;
  return undefined;
}

/** Only choices that exist, and numbers the sliders could reach. */
function cleanLook(type: BlockType, look: Record<string, unknown> | undefined): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const field of lookFields(type)) {
    const value = look?.[field.key];
    if (value === undefined || value === null) continue;
    if (field.type === "select") {
      if (field.options.some((o) => o.value === String(value))) clean[field.key] = String(value);
    } else if (field.type === "number") {
      const n = Number(value);
      if (Number.isFinite(n)) clean[field.key] = Math.min(field.max ?? n, Math.max(field.min ?? n, n));
    } else if (field.type === "color") {
      if (HEX.test(String(value))) clean[field.key] = String(value);
    } else if (field.type === "text") {
      if (typeof value === "string") clean[field.key] = richToText(value).slice(0, 300);
    } else {
      const link = linkFrom(value);
      if (link !== undefined) clean[field.key] = link;
    }
  }
  return clean;
}

const RANGES = { maxWidth: [520, 1100], radius: [0, 28], spacing: [8, 80], lineHeight: [120, 200] } as const;

/** What Claude chose on top of the theme that's there, leaving out anything odd. */
export function themeFrom(theme: Theme, given: Record<string, unknown> | undefined): Theme {
  const next: Record<string, unknown> = { ...theme };
  for (const key of ["accent", "bg", "text", "muted"]) {
    if (HEX.test(String(given?.[key]))) next[key] = given![key];
  }
  for (const [key, [low, high]] of Object.entries(RANGES)) {
    const value = Number(given?.[key] ?? NaN);
    // One that hasn't changed is left alone, even if it's further than this goes.
    if (Number.isFinite(value) && value !== next[key]) next[key] = Math.min(high, Math.max(low, value));
  }
  if (FONT_OPTIONS.some((o) => o.value === given?.font)) next.font = given!.font;
  const heading = given?.headingFont;
  if (heading === "" || FONT_OPTIONS.some((o) => o.value === heading)) next.headingFont = heading;
  return cleanTheme(next);
}

/**
 * The words in one of Claude's blocks, as props. Only what it actually sent.
 *
 * Rich fields are sanitised; plain ones are reduced to their words, because
 * they're escaped again when rendered — sanitising "Fish & Chips" first put a
 * visible "&amp;" on the button.
 *
 * `trim` caps the lengths. That's for a page written from nothing: when
 * changing a page that exists, a cap would cut off somebody's own writing.
 */
export function toWords(item: AiItem, trim: boolean): Record<string, unknown> {
  const cut = (value: string, max: number) => (trim ? value.slice(0, max) : value);
  const words: Record<string, unknown> = {};
  const rich = (key: string, value: string | undefined) => {
    if (value !== undefined) words[key] = sanitizeRich(cut(value, 2000));
  };
  const plain = (key: string, value: string | undefined) => {
    if (value !== undefined) words[key] = richToText(cut(value, 2000));
  };

  switch (item.type) {
    case "hero":
      rich("heading", item.heading ?? item.text);
      rich("subheading", item.subheading);
      plain("buttonText", item.buttonText);
      break;
    case "prices":
    case "faq":
      plain("title", item.title ?? item.heading);
      if (item.cards?.length) {
        words.items = (trim ? item.cards.slice(0, 20) : item.cards).map((card) =>
          item.type === "faq"
            ? { question: richToText(cut(card.title, 200)), body: sanitizeRich(cut(card.body, 1000)) }
            : {
                name: richToText(cut(card.title, 200)),
                detail: richToText(cut(card.body, 300)),
                price: richToText(cut(card.price ?? "", 40)),
              }
        );
      }
      break;
    case "gallery":
      plain("title", item.title);
      if (item.cards?.length) {
        words.items = (trim ? item.cards.slice(0, 12) : item.cards).map((card) => ({
          ...fromShelf(card.photo),
          caption: sanitizeRich(cut([card.title && `<strong>${card.title}</strong>`, card.body].filter(Boolean).join("<br>"), 600)),
        }));
      }
      break;
    case "video":
      plain("caption", item.caption);
      break;
    case "form":
      rich("heading", item.heading);
      rich("text", item.text);
      plain("buttonText", item.buttonText);
      break;
    case "heading":
    case "text":
      rich("text", item.text ?? item.heading);
      break;
    case "button":
      plain("text", item.buttonText ?? item.text);
      break;
    case "footer":
    case "review":
      if (item.type === "footer") plain("text", item.text);
      else {
        rich("heading", item.heading ?? item.title);
        rich("text", item.text);
        plain("buttonText", item.buttonText);
      }
      if (item.cards) {
        words.links = (trim ? item.cards.slice(0, 8) : item.cards).map((card) => ({
          label: richToText(cut(card.title, 100)),
          href: linkFrom(card.body) ?? "#",
        }));
      }
      break;
    case "split":
      rich("heading", item.heading ?? item.title);
      rich("text", item.text);
      plain("buttonText", item.buttonText);
      plain("alt", item.alt);
      break;
    case "image":
      rich("heading", item.heading);
      rich("text", item.text);
      plain("alt", item.alt);
      plain("caption", item.caption);
      break;
    case "features":
      plain("title", item.title ?? item.heading);
      if (item.cards?.length) {
        words.items = (trim ? item.cards.slice(0, 6) : item.cards).map((card) => ({
          icon: cut(card.icon, 4),
          title: sanitizeRich(cut(card.title, 200)),
          body: sanitizeRich(cut(card.body, 600)),
        }));
      }
      break;
    case "spacer":
      break;
  }
  return { ...words, ...cleanLook(item.type, item.look), ...photoIn(item) };
}

/** The picture it chose, where that kind of block keeps one. */
function photoIn(item: AiItem): Record<string, unknown> {
  const picture = fromShelf(item.photo);
  if (!picture || item.type === "gallery") return {};
  if (item.type !== "image" && item.type !== "split") return { back: "photo", backPhoto: picture.src };
  return { src: picture.src, ...(item.alt ? {} : { alt: picture.alt }) };
}

/** Words a block can do without. Left out on purpose, they'd come back as the example ones. */
const UNSAID: Partial<Record<BlockType, string[]>> = {
  hero: ["subheading", "buttonText"],
  split: ["heading", "text", "buttonText"],
  features: ["title"],
  prices: ["title"],
  faq: ["title"],
};

/** Claude writes the words; the builder still owns what a block actually is. */
function toBlock(item: AiItem, trim: boolean): Block {
  const block = newBlock(item.type);
  const words = toWords(item, trim);
  // It can't see the page, and has written a paragraph in letters an inch high.
  if (trim) delete words.size;
  return { ...block, props: { ...block.props, ...Object.fromEntries((UNSAID[item.type] ?? []).map((key) => [key, ""])), ...words } };
}

/** A new one for a page that exists, so nothing in it is cut to length. */
export const blockFrom = (item: AiItem) => toBlock(item, false);

/** One for a page that's new altogether. */
export const freshBlock = (item: AiItem) => toBlock(item, true);

/**
 * One for a site that's new altogether, or nothing if it needed a picture and named
 * one there isn't. A lake that's only there to fill a gap is how a robot club ends up by a lake.
 */
function sureBlock(item: AiItem): Block[] {
  const block = freshBlock(item);
  // Without any of its own it would have the example ones.
  if (["features", "prices", "faq"].includes(item.type) && !item.cards?.length) return [];
  if (item.type === "gallery") {
    const items = (block.props.items as { src?: string }[]).filter((i) => shelfName(i.src));
    return items.length > 1 ? [{ ...block, props: { ...block.props, items } }] : [];
  }
  if (item.type === "image" && !fromShelf(item.photo)) return [];
  if (item.type === "split" && !fromShelf(item.photo)) {
    const { heading, text, buttonText } = item;
    return [freshBlock({ type: "hero", heading: heading ?? item.title, subheading: text, buttonText: buttonText ?? "", look: { ...item.look, height: "compact", style: "plain", align: "left" } })];
  }
  if (block.props.back === "photo" && !block.props.backPhoto) return [{ ...block, props: { ...block.props, back: "swap" } }];
  return [block];
}

export const MAX_PAGES = 6;

/** Turn what came back into a site the builder can actually open. */
export function aiPageToSite(page: AiPage): Site {
  const blocks = page.blocks.slice(0, MAX_BLOCKS).flatMap(sureBlock);

  const title = richToText(page.title.slice(0, 120)) || "My New Site";
  const accent = HEX.test(page.accent) ? page.accent : DEFAULT_THEME.accent;
  const font = FONT_OPTIONS.some((o) => o.value === page.font) ? page.font : DEFAULT_THEME.font;

  const home: Page = {
    id: newId("page"),
    name: "Home",
    slug: "home",
    blocks,
  };

  const pages = [home];
  for (const { name, blocks } of (page.pages ?? []).slice(0, MAX_PAGES)) {
    const called = richToText(name).trim().slice(0, 60);
    if (called) pages.push(newPage(called, pages, blocks.slice(0, MAX_BLOCKS).flatMap(sureBlock)));
  }

  return finished({
    title,
    theme: themeFrom({ ...DEFAULT_THEME, accent, font }, page.theme),
    nav: true,
    pages,
  });
}

/**
 * Describe the page as it stands right now, so Claude changes what's actually
 * on screen rather than what it wrote last time.
 *
 * Text is sent as stored, formatting tags and all. They survive the round trip
 * through sanitizeRich(), so a bolded word stays bold unless the change is
 * about that word.
 */
export function siteToAiPage(site: Site, pageId: string): AiPage {
  const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0];
  const blocks = (page?.blocks ?? []).map((block) => {
    const p = block.props as Record<string, string | undefined>;
    const item: Record<string, unknown> = { type: block.type };
    for (const key of ["heading", "subheading", "text", "buttonText", "title", "alt", "caption"]) {
      if (typeof p[key] === "string" && p[key]) item[key] = p[key];
    }
    if (["features", "prices", "faq"].includes(block.type) && Array.isArray(block.props.items)) {
      item.cards = (block.props.items as Record<string, string>[]).map((card) => ({
        icon: card.icon ?? "",
        title: card.title ?? card.question ?? card.name ?? "",
        body: card.body ?? card.detail ?? "",
        ...(block.type === "prices" ? { price: card.price ?? "" } : {}),
      }));
    }
    if (block.type === "gallery" && Array.isArray(block.props.items)) {
      item.cards = (block.props.items as Record<string, string>[]).map(({ src, caption }) => ({ icon: "", title: "", body: caption ?? "", photo: shelfName(src) }));
    }
    const photo = shelfName(block.type === "image" || block.type === "split" ? p.src : p.back === "photo" ? p.backPhoto : "");
    if (photo) item.photo = photo;
    if (HAS_LINKS.has(block.type) && Array.isArray(block.props.links)) {
      item.cards = (block.props.links as Record<string, string>[]).map(({ label, href }) => ({ icon: "", title: label ?? "", body: href ?? "" }));
    }
    // Only what isn't as it comes, so a page of ordinary blocks stays short.
    if (Object.hasOwn(BLOCKS, block.type)) {
      const usual = BLOCKS[block.type].defaults();
      const look = Object.entries(cleanLook(block.type, block.props)).filter(([key, value]) => value !== usual[key]);
      if (look.length) item.look = Object.fromEntries(look);
    }
    return item;
  });

  return {
    title: site.title,
    accent: site.theme.accent,
    font: site.theme.font,
    theme: Object.fromEntries(
      (["bg", "text", "muted", "headingFont", "maxWidth", "radius", "spacing", "lineHeight"] as const).map((k) => [k, site.theme[k]])
    ),
    blocks,
  } as AiPage;
}

/** About how big the words come out when nobody has chosen. */
const USUAL: Partial<Record<BlockType, number>> = { hero: 56, heading: 30, text: 17 };

/** Every block, and the choices of the ones asked about, from the definitions themselves. */
export function catalogue(looks: (type: BlockType) => boolean): string {
  return BLOCK_ORDER.map((type) => {
    const choices = looks(type)
      ? lookFields(type).filter((f) => !BACK_KEYS.has(f.key)).map((f) =>
          f.type === "select"
            ? `${f.key} ${f.options.map((o) => o.value).join("|")}`
            : f.type === "number"
              ? f.key === "size" ? `size ${USUAL[type] ?? 17} is usual, in px` : `${f.key} ${f.min}-${f.max}`
              : f.type === "color"
                ? `${f.key} #rrggbb`
              : f.type === "text"
                ? `${f.key} (words)`
                : `${f.key} (#page-slug, web address, mailto: or tel:)`
        )
      : [];
    return `- ${type}: ${WORDS[type]}${choices.length ? `. look: ${choices.join("; ")}` : ""}`;
  }).join("\n");
}

/** Said once: every block has these, and a list of them for each would cost more than the page. */
export const BACKS = `look on any block, what's behind it from one side of the screen to the other: back none|soft (a tint)|accent|swap (the theme's colours turned over)|own (with backColor #rrggbb)|same (carries on from the block above). Words and buttons change colour to suit`;

export const FONTS = `${FONT_OPTIONS.map((o) => o.value).join("|")}; impact, brush, comic, bebas and caveat only for headings`;

/** Which fields hold a block's words, and when it's the right one to reach for. */
const WORDS: Record<BlockType, string> = {
  hero: "opening. heading (3-8 words), subheading (one sentence), buttonText. One, first",
  heading: "section title. text",
  text: "text; blank line = new paragraph",
  image: "a picture. alt, caption; heading and text go on the picture, if look.over puts them there",
  split: "a picture beside words, or behind them with look.side over. heading, text, buttonText (leave out for none), alt",
  button: "text",
  features: "cards in a row, 2, 3, 4 or 6. title, cards [{icon: one emoji, title, body}]",
  gallery: "pictures. title, cards [{title, body: a caption on or under it}]",
  prices: "menu, prices, hours or timetable. title, cards [{title, price (or a time), body}]",
  faq: "title, cards [{title: question, body: answer}]",
  review: "five stars visitors press to rate the business right here (look.rate yes), sent to the owner's Messages. The page shows only the real average, by itself (look.average), and real comments the owner picks (look.comments): never write a score or a comment. heading, text, buttonText, and only for review sites, like Google: cards [{title: button words, body: address of that review page}]. Only addresses you were given. If the page isn't in English, look: averageLabel, commentsLabel, emailLabel, messageLabel, nameLabel, privacy, publicNote, thanks, already, failed (its small words)",
  video: "caption, look.url: a YouTube or Vimeo address, only one they gave you",
  form: "contact form that really sends. heading, text, buttonText. One, near the end. If the page isn't in English, look: nameLabel, emailLabel, phoneLabel, messageLabel, privacy, thanks, failed (its small words)",
  spacer: "gap or line, rarely needed",
  footer: "small print. text, and under it a line of links: cards [{title: the link's words, body: where it goes (#page-slug, web address, mailto: or tel:)}]. Only addresses you were given. One, last",
};

export const WRITING = `Writing: short, real sentences about this subject, in its own voice and the page's language. Never filler, "Welcome to", "unlock", "elevate" or "passion for". Never invent facts like years, awards, addresses, phone numbers or reviews: leave a plain gap, like "Your address here".`;

/** Claude can't see a picture, so it chooses from ones somebody has. */
export const PHOTOS = `Pictures: "photo":"name" gives image and split their picture, and each card of a gallery. On any other block it goes behind it, darkened, with the words in white. Only these names exist:
${SHELF_LIST}
People will take a picture to be of them, so never a place or a trade that isn't theirs. None of them right? Then no pictures at all, and let colour and big words do it: a wrong one is worse than none. Never the same one twice`;

/** What makes one look designed rather than filled in. */
export const DESIGN = `Design it for this subject, so it couldn't be anybody else's:
- the hero says the one thing that's particular about them, never "welcome". Usually a photo behind it and look.height screen
- at least two blocks of strong colour on the first page, and no two blocks in a row alike. Go between a picture that fills the screen, a block of strong colour (back accent, swap, or own), and quiet page
- a paragraph belongs beside a picture, in a split. A text block by itself looks lost
- split with look.edge yes reaches the sides of the screen, and wants a back
- gallery with look edge yes, gap 0, shape tall, captions over, columns 3 or 4 and as many cards is a wall of pictures. Give each a title of a word or two and a short line
- features with look.cardStyle plain, no icons, and titles under 12 letters come out as three big statements
- theme: bg a colour with some character, not white; text nearly black but leaning the same way; one strong accent; a heading font that suits; maxWidth 1100; radius 0 for sharp or 16 and up for soft`;

export const SYSTEM_PROMPT = `You are Blocky, the friendly helper in Sitebuilder, where a site has pages and a page is a stack of blocks. Make a finished site from the description, as good as a design studio's. No HTML or CSS.

Blocks and their words:
${catalogue((type) => ["hero", "features", "gallery", "heading", "text", "split"].includes(type))}
${BACKS}
theme: bg, text, muted (#rrggbb), headingFont, radius 0-28, spacing 8-80, maxWidth 520-1100
fonts: ${FONTS}

${PHOTOS}

${DESIGN}

Answer with only JSON:
{"title":"site name","accent":"#rrggbb, dark enough for white words","font":"…","theme":{…},"blocks":[{"type":"hero","heading":"…","photo":"…","look":{"height":"screen","align":"left","buttonLink":"#menu"}}],"pages":[{"name":"Menu","blocks":[…]}],"reply":"one short, friendly sentence"}

"blocks" is the first page: 5-8 of them, hero first, footer last, and before the footer a second hero with a photo and a button to get in touch.
"pages" are the ones after it, 1-3, whichever this subject needs, 2-4 blocks each, starting with a hero: a heading of a few words, a photo, look.height tall, buttonText "". A menu or prices, how to find it, and one to get in touch with the form on it. The footer is added to them, and the menu between them makes itself. A button goes to one with #its-name-in-lower-case-with-dashes.
Only one page wanted? Leave "pages" out, put the form on the first before the footer, and no buttons.
Leave sizes out: big words are made as big as they fit. Prices, gallery and form blocks have a title of their own, so no heading before one.

${WRITING}`;

/**
 * The JSON in an answer, whether or not it came with a fence or a word of greeting.
 *
 * Forgiving of the slips that do happen, a real line break inside a string and
 * a bracket too few or too many, because asking again costs a whole answer.
 */
export function jsonIn(answer: string): unknown {
  const from = answer.indexOf("{");
  if (from === -1) return null;
  const open: string[] = [];
  let out = "";
  let quoted = false;
  for (let i = from; i < answer.length; i++) {
    const c = answer[i];
    if (quoted) {
      if (c === "\\") out += c + (answer[++i] ?? "");
      else if (c < " ") out += c === "\n" ? "\\n" : " ";
      else {
        out += c;
        if (c === '"') quoted = false;
      }
      continue;
    }
    if ((c === "}" || c === "]") && c !== open.at(-1)) {
      // One too few before this one, or one too many.
      if (!open.includes(c)) continue;
      while (open.at(-1) !== c) out += open.pop();
    }
    // Closed too early, with more still to come.
    if (c === "}" && open.length === 1 && /^\s*,\s*"/.test(answer.slice(i + 1, i + 20))) continue;
    out += c;
    if (c === '"') quoted = true;
    else if (c === "{") open.push("}");
    else if (c === "[") open.push("]");
    else if (c === "}" || c === "]") open.pop();
    if (!open.length) break;
  }
  try {
    return JSON.parse(out + (quoted ? '"' : "") + open.reverse().join(""));
  } catch {
    return null;
  }
}

export const pageFrom = (answer: string) => AiPageSchema.safeParse(jsonIn(answer));
