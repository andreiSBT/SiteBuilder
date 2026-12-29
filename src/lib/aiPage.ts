import { z } from "zod";
import { BLOCK_ORDER, BLOCKS, BOX_KEYS, DEFAULT_THEME, FONT_OPTIONS, boxKey, cleanTheme, newBlock } from "./blocks";
import { CANNOT, KNOWS } from "./blockyKnows";
import { richToText, sanitizeRich } from "./sanitize";
import { newId, slugify } from "./site";
import type { Block, BlockType, Field, Page, Site, Theme } from "./types";

/**
 * What Claude is asked to return.
 *
 * One flat shape with optional fields rather than a union per block type: it
 * describes every block the builder has, and a field that doesn't apply is
 * simply left out, which is far more forgiving than a strict union.
 */
const AiBlock = z.object({
  type: z.enum(["hero", "heading", "text", "image", "button", "features", "gallery", "prices", "faq", "video", "form", "spacer", "footer"]),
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
      })
    )
    .optional(),
  /** Image: what it shows, so a real picture can be dropped in later. */
  alt: z.string().optional(),
  caption: z.string().optional(),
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
  /** What Blocky says about it. Never part of the page. */
  reply: z.string().optional(),
});

export type AiPage = z.infer<typeof AiPageSchema>;
type AiItem = z.infer<typeof AiBlock>;

export const MAX_BLOCKS = 14;

const HEX = /^#[0-9a-f]{6}$/i;

/** Set by dragging on the page, so they mean nothing to somebody who can't see it. */
const BY_HAND = new Set(["", "button"].flatMap((prefix) => BOX_KEYS.map((key) => boxKey(prefix, key))));

type LookField = Extract<Field, { type: "select" | "number" | "pagelink" }> | { key: string; label: string; type: "text" };

/**
 * The choices Claude gets for a block, read off the same list the side panel is
 * built from. A new option is one it knows about without anyone telling it.
 */
const lookFields = (type: BlockType): LookField[] =>
  BLOCKS[type].fields.filter(
    (f): f is LookField =>
      ((f.type === "select" || f.type === "number" || f.type === "pagelink") && !BY_HAND.has(f.key)) ||
      // The form is the one block with small words of its own, and they'd
      // otherwise stay in English on a page that isn't.
      (type === "form" && f.type === "text" && f.key !== "buttonText")
  );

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
    } else if (field.type === "text") {
      if (typeof value === "string") clean[field.key] = richToText(value).slice(0, 300);
    } else if (typeof value === "string" && /^(?:#[\w-]*|https?:\/\/\S+|mailto:\S+|tel:[\d+ ()-]+)$/i.test(value.trim())) {
      clean[field.key] = value.trim();
    }
  }
  return clean;
}

const RANGES = { maxWidth: [520, 1100], radius: [0, 28], spacing: [8, 80], lineHeight: [120, 200] } as const;

/** What Claude chose on top of the theme that's there, leaving out anything odd. */
function themeFrom(theme: Theme, given: Record<string, unknown> | undefined): Theme {
  const next: Record<string, unknown> = { ...theme };
  for (const key of ["bg", "text", "muted"]) {
    if (HEX.test(String(given?.[key]))) next[key] = given![key];
  }
  for (const [key, [low, high]] of Object.entries(RANGES)) {
    const value = Number(given?.[key] ?? NaN);
    // One that hasn't changed is left alone, even if it's further than this goes.
    if (Number.isFinite(value) && value !== next[key]) next[key] = Math.min(high, Math.max(low, value));
  }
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
function toWords(item: AiItem, trim: boolean): Record<string, unknown> {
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
      plain("text", item.text);
      break;
    case "image":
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
  return { ...words, ...cleanLook(item.type, item.look) };
}

/** Claude writes the words; the builder still owns what a block actually is. */
function toBlock(item: AiItem, trim: boolean): Block {
  const block = newBlock(item.type);
  return { ...block, props: { ...block.props, ...toWords(item, trim) } };
}

/** Turn what came back into a site the builder can actually open. */
export function aiPageToSite(page: AiPage): Site {
  const blocks = page.blocks.slice(0, MAX_BLOCKS).map((item) => toBlock(item, true));

  const title = richToText(page.title.slice(0, 120)) || "My New Site";
  const accent = HEX.test(page.accent) ? page.accent : DEFAULT_THEME.accent;
  const font = FONT_OPTIONS.some((o) => o.value === page.font) ? page.font : DEFAULT_THEME.font;

  const home: Page = {
    id: newId("page"),
    name: "Home",
    slug: slugify(title) === "page" ? "home" : "home",
    blocks,
  };

  return {
    title,
    theme: themeFrom({ ...DEFAULT_THEME, accent, font }, page.theme),
    nav: true,
    pages: [home],
  };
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

/**
 * One block after an edit: the original, with only the words Claude changed.
 *
 * Every other prop — shape, size, width, columns, card style, where a button
 * goes — belongs to whoever set it in the panel. Comparing against what was
 * sent, rather than taking the whole answer, means a block Claude left alone
 * comes back exactly as it went out.
 */
function reword(original: Block, sent: AiItem, item: AiItem): Block {
  const before = toWords(sent, false);
  const after = toWords(item, false);
  const looks = new Set(lookFields(item.type).map((f) => f.key));
  const props = { ...original.props };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    // Cards that go missing are more likely forgotten than deleted; words that
    // go missing were taken out, since empty ones are never sent.
    if (key === "items" && after.items === undefined) continue;
    // The same goes for a choice from the panel: leaving it out isn't undoing it.
    if (after[key] === undefined && looks.has(key)) continue;
    props[key] = after[key] ?? "";
  }
  return { ...original, props };
}

/**
 * Pair each revised block with the one it came from, so it keeps its id and
 * its looks. Untouched blocks are matched first: otherwise deleting the first
 * of several paragraphs would hand each one's looks to its neighbour. What's
 * left is matched on type, in order; anything unmatched is new.
 */
function pairUp(before: Block[], sent: AiItem[], after: AiItem[]): Block[] {
  const print = (item: AiItem) => JSON.stringify([item.type, toWords(item, false)]);
  const sentPrints = sent.map(print);
  const taken = new Set<number>();
  const take = (matches: (i: number) => boolean) => {
    const at = before.findIndex((_, i) => !taken.has(i) && matches(i));
    if (at !== -1) taken.add(at);
    return at;
  };

  const pairs = after.map((item) => {
    const wanted = print(item);
    return take((i) => sentPrints[i] === wanted);
  });
  return after.map((item, n) => {
    const at = pairs[n] !== -1 ? pairs[n] : take((i) => before[i].type === item.type);
    return at === -1 ? toBlock(item, false) : reword(before[at], sent[at], item);
  });
}

/**
 * Put a revised page back, keeping everything the change wasn't about.
 *
 * `site` has to be the one Claude was sent. If it has changed since, merge the
 * result onto the current one with `mergeSite`.
 */
export function applyAiPage(site: Site, pageId: string, revised: AiPage): Site {
  const sent = siteToAiPage(site, pageId);
  const title = revised.title === sent.title ? site.title : richToText(revised.title);
  const accent = HEX.test(revised.accent) ? revised.accent : site.theme.accent;
  return {
    ...site,
    title: title || site.title,
    theme: revised.theme
      ? themeFrom({ ...site.theme, accent, font: revised.font }, revised.theme)
      : { ...site.theme, accent, font: revised.font },
    pages: site.pages.map((page) =>
      page.id === pageId
        ? { ...page, blocks: pairUp(page.blocks, sent.blocks, revised.blocks) }
        : page
    ),
  };
}

/** Every block and every choice it has, from the definitions themselves. */
function catalogue(): string {
  return BLOCK_ORDER.map((type) => {
    const choices = lookFields(type).map((f) =>
      f.type === "select"
        ? `${f.key} (${f.label}): ${f.options.map((o) => o.value).join(" | ")}`
        : f.type === "number"
          ? `${f.key} (${f.label}): ${f.min}-${f.max}`
          : f.type === "text"
            ? `${f.key} (${f.label}): words`
            : `${f.key} (${f.label}): "#page-slug", a web address, "mailto:" or "tel:"`
    );
    return `- ${type}: ${WORDS[type]}${choices.length ? `\n  look: ${choices.join("; ")}` : ""}`;
  }).join("\n");
}

/** Which fields hold a block's words, and when it's the right one to reach for. */
const WORDS: Record<BlockType, string> = {
  hero: "the big opening. heading (3-8 words), subheading (one sentence), buttonText. One per page, first",
  heading: "a section title. text",
  text: "writing. text; a blank line starts a new paragraph",
  image: "one picture. alt says what it should show, caption is optional. You can't choose the picture: it's a stand-in the person replaces",
  button: "a link that looks like a button. buttonText",
  features: "a row of cards. title, and cards of icon (one emoji), title, body. Best with 2, 3, 4 or 6",
  gallery: "several pictures. title. Stand-ins, like image",
  prices: "a menu, price list, opening hours or timetable. title, and cards of title, price (or a time), body (optional)",
  faq: "questions that open. title, and cards of title (the question) and body (the answer)",
  video: "a video. caption. The person pastes the address themselves",
  form: "a contact form that really sends. heading, text (one line), buttonText. One per page, near the end",
  spacer: "extra gap or a dividing line. Blocks already leave space, so it's rarely needed",
  footer: "small print. text. One per page, always last",
};

/** Said the same way whether it's writing a page or changing one. */
const THE_APP = `You are Blocky, the helper inside Sitebuilder, where people make a website by stacking blocks.
You are friendly, brief and plain-spoken.

A page is a list of blocks, top to bottom. These are all there are. There is no HTML, no CSS
and no code, so never write any:
${catalogue()}

"look" holds the layout choices, for example "look": {"columns": "3", "cardStyle": "outline"}.
Use only the keys and values listed for that block, and leave out any that should stay as they are.
A size of 0 means automatic.

The whole site shares one theme:
- accent: the colour of buttons, links and tints, as "#rrggbb". White words sit on it, so keep it dark enough
- impact, brush and comic are for headingFont only: nobody can read a paragraph in them
- font, for everything: ${FONT_OPTIONS.map((o) => o.value).join(" | ")}
- theme: {"bg", "text", "muted": colours; "headingFont": a font, or "" for the same as the rest;
  "maxWidth": 520-1100; "radius": 0-28, how round corners are; "spacing": 8-80, the air around blocks}
- For a dark page set bg, text and muted together, and check the words stand out

How to write:
- Real sentences about this subject, in the voice it deserves. A club night is not a bank
- Short. Headlines are 3-8 words and say something only this site could say. Cards are one sentence
- Never "lorem ipsum", "your text here", "Welcome to our website", "unlock", "elevate" or "passion for"
- Never make up facts that matter: years, awards, addresses, phone numbers, or quotes from customers.
  Where one is needed, leave a gap that's plainly a gap, like "Your address here"
- Write in the language the person writes in, or the one the page is already in. If that isn't
  English, put the form's labels and small print into it too`;

/** The shape to answer in, spelled out, because it's asked for bare JSON. */
export const SHAPE = `{"title": string, "accent": "#rrggbb", "font": string, "theme": {"bg"?, "text"?, "muted"?, "headingFont"?, "maxWidth"?, "radius"?, "spacing"?}, "blocks": [{"type": string, "heading"?: string, "subheading"?: string, "text"?: string, "buttonText"?: string, "title"?: string, "cards"?: [{"icon"?: string, "title": string, "body"?: string, "price"?: string}], "alt"?: string, "caption"?: string, "look"?: object}], "reply": string}`;

export const EDIT_PROMPT = `${THE_APP}

Someone is looking at their page right now. They send it as it stands, with one request. Return
the whole page in the same shape, with the request carried out and **everything else left exactly
as it was**: same words, same order, same blocks. Don't rewrite what wasn't mentioned, and don't
add blocks nobody asked for.

Text may contain simple formatting tags like <strong> or <span style="color:#e11d48">. Keep them
unless the request is about that formatting. You may use those two to make a word bold or coloured.

If they say "this" or "it", they mean the selected block, if there is one. If the request is vague,
make the smallest change that would please them. If they ask for more, like a new section or a
better-looking page, do it properly.

"reply" is what you say back: one short sentence on what you changed, or a question if you really
can't tell what they want. If they asked a question rather than for a change, answer it there and
return the page untouched. If they want something the blocks can't do, say so and offer the nearest
thing. True things about the app:
${[...KNOWS, ...CANNOT.filter((k) => !/translat|one page at a time/i.test(k.say))].map((k) => `- ${k.say}`).join("\n")}`;

export const SYSTEM_PROMPT = `${THE_APP}

The person describes what the site is for. Give them a finished page worth showing to someone:
5-9 blocks, hero first and footer last. Give it a shape that suits the subject rather than the same
one every time: a restaurant wants its menu, a photographer a gallery, a wedding the plan for the day.
Choose the colours, fonts, corners and layout together so they feel like one design, and don't leave
every block looking the way it comes.

The stand-in pictures are random landscapes, and look silly on a page about something else. So use
image and gallery only when pictures are the whole point, at most one of them, and with no caption.

"reply" is one short, friendly sentence about what you made.`;

/** The JSON in an answer, whether or not it came with a fence or a word of greeting. */
export function pageFrom(answer: string) {
  const from = answer.indexOf("{");
  return AiPageSchema.safeParse(JSON.parse(answer.slice(from, answer.lastIndexOf("}") + 1)));
}
