import { z } from "zod";
import { DEFAULT_THEME, FONT_OPTIONS, newBlock } from "./blocks";
import { richToText, sanitizeRich } from "./sanitize";
import { newId, slugify } from "./site";
import type { Block, Page, Site } from "./types";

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
});

export const AiPageSchema = z.object({
  title: z.string(),
  /** A hex colour that suits the subject, like "#2563eb". */
  accent: z.string(),
  font: z.enum(FONT_OPTIONS.map((o) => o.value) as [string, ...string[]]),
  blocks: z.array(AiBlock),
});

export type AiPage = z.infer<typeof AiPageSchema>;
type AiItem = z.infer<typeof AiBlock>;

export const MAX_BLOCKS = 14;

const HEX = /^#[0-9a-f]{6}$/i;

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
  return words;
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
    theme: { ...DEFAULT_THEME, accent, font },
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
    return item;
  });

  return {
    title: site.title,
    accent: site.theme.accent,
    font: site.theme.font,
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
  const props = { ...original.props };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    // Cards that go missing are more likely forgotten than deleted; words that
    // go missing were taken out, since empty ones are never sent.
    if (key === "items" && after.items === undefined) continue;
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
  return {
    ...site,
    title: title || site.title,
    theme: {
      ...site.theme,
      accent: HEX.test(revised.accent) ? revised.accent : site.theme.accent,
      font: revised.font,
    },
    pages: site.pages.map((page) =>
      page.id === pageId
        ? { ...page, blocks: pairUp(page.blocks, sent.blocks, revised.blocks) }
        : page
    ),
  };
}

export const EDIT_PROMPT = `You are changing a page someone is looking at right now.

They send you the page as it stands and one instruction. Return the whole page back in the
same shape, with that instruction carried out and **everything else left exactly as it
was** — same words, same order, same blocks. Don't rewrite what wasn't mentioned, and
don't add blocks nobody asked for.

Text may contain simple formatting tags like <strong> or <span style="color:#e11d48">.
Keep them unless the instruction is about that formatting.

If the instruction is vague, make the smallest sensible change rather than starting over.`;

export const SYSTEM_PROMPT = `You write the contents of a small website, as blocks.

The person describes what the site is for. Give them a page that is worth showing to
someone: real sentences about their subject, not placeholder text, and never the words
"lorem ipsum" or "your text here".

Blocks available, in the order they usually make sense:
- hero: the big opening line (heading), a sentence under it (subheading), and a button (buttonText)
- heading: a section title
- text: one or more paragraphs; separate paragraphs with a blank line
- features: a title and 2-4 cards, each with an emoji icon, a short title and a sentence
- prices: a menu, a price list or opening hours; a title and cards, each with a title, a price
  (or a time) and optionally a body
- faq: a title and 2-6 cards, each a question (title) and its answer (body)
- image: only when a picture would genuinely help; write alt describing what to put there
- button: a link to press
- form: a contact form that really sends; a heading, one line under it (text) and a button (buttonText).
  At most one, near the end, when visitors would want to get in touch
- footer: the small print at the bottom
- spacer: rarely needed; blocks already have space around them

Keep it to 5-9 blocks. Write in the voice the subject deserves — a club night is not a
bank. Pick an accent colour that suits it, and a font from the list.`;
