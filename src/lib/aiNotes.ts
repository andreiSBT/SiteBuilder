import { z } from "zod";
import { MAX_NEW, blockFrom, catalogue, FONTS, jsonIn, siteToAiPage, themeFrom, toWords, WRITING, type AiItem, type AiPage } from "./aiPage";
import { CANNOT, KNOWS } from "./blockyKnows";
import { richToText } from "./sanitize";
import type { Block, BlockType, Site } from "./types";

/**
 * Talking to Claude in as few words as will do.
 *
 * It used to be sent the whole page, every option and every fact, and to send
 * the whole page back: five thousand tokens to shorten a headline. Now it gets
 * notes on the page and answers with only what's different.
 */

/** Longer than this and it's cut short, unless the message is about it. */
const LONG = 140;
const KEEP = 70;
const CUT = "[…]";

const NAMED: Record<BlockType, RegExp> = {
  hero: /\b(hero|top|headline|title|banner|intro)\b/i,
  heading: /\b(headings?|titles?)\b/i,
  text: /\b(text|paragraphs?|writing|words|about|story)\b/i,
  image: /\b(images?|pictures?|photos?|pics?)\b/i,
  button: /\b(buttons?|btn|link)\b/i,
  features: /\b(features?|cards?|columns?|boxes|grid)\b/i,
  gallery: /\b(gallery|photos|pictures|pics|images)\b/i,
  prices: /\b(prices?|menu|costs?|hours|times?|timetable)\b/i,
  faq: /\b(faqs?|questions?|answers?)\b/i,
  video: /\b(videos?|youtube)\b/i,
  form: /\b(forms?|contact|message|enquir\w+)\b/i,
  spacer: /\b(spacer|gap|space|line|divider)\b/i,
  footer: /\b(footer|bottom|small print)\b/i,
};

/** The whole of everything is wanted for these. */
const ALL_OF_IT = /\b(translate|all the (?:text|words|writing)|everything|whole (?:page|site|thing)|spelling|typos?|proof\s?read|rewrite the (?:page|site)|in (?:english|french|spanish|german|italian|romanian|polish|portuguese))\b/i;

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

/** Which blocks to send in full: the one pointed at, and any the message mentions. */
export function relevant(page: AiPage, said: string, pointed: number[]): Set<number> {
  if (ALL_OF_IT.test(said)) return new Set(page.blocks.map((_, i) => i));
  const asked = wordsOf(said);
  const full = new Set(pointed);
  page.blocks.forEach((item, i) => {
    if (NAMED[item.type].test(said)) full.add(i);
    else if ([...wordsOf(richToText(JSON.stringify([item.heading, item.text, item.title, item.buttonText])))].some((w) => asked.has(w))) full.add(i);
  });
  return full;
}

function short(value: string, full: boolean): string {
  if (full || value.length <= LONG) return JSON.stringify(value);
  // Cut from the plain words, or a tag could be left hanging open.
  const plain = richToText(value);
  return plain.length <= LONG ? JSON.stringify(plain) : JSON.stringify(plain.slice(0, KEEP).trimEnd() + CUT);
}

/** One line a block, numbered, because that's how the answer refers to them. */
export function notesOn(page: AiPage, full: Set<number>): string {
  const theme = Object.entries({ accent: page.accent, font: page.font, ...page.theme })
    .filter(([, value]) => value !== "" && value !== undefined)
    .map(([key, value]) => `${key}=${value}`);
  const lines = page.blocks.map((item, i) => {
    const whole = full.has(i);
    const words = (["heading", "subheading", "title", "text", "buttonText", "alt", "caption"] as const)
      .flatMap((key) => (item[key] ? `${key}=${short(item[key], whole)}` : []));
    const cards = item.cards?.map((card, n) =>
      `${n + 1}) ${[card.icon, card.title, card.price, card.body && short(card.body, whole)].filter(Boolean).join(" | ")}`
    );
    const look = Object.entries(item.look ?? {}).map(([key, value]) => `${key}=${value}`);
    return [
      `${i + 1} ${item.type}`,
      ...words,
      cards?.length ? `cards: ${cards.join("  ")}` : "",
      look.length ? `look: ${look.join(" ")}` : "",
    ].filter(Boolean).join(" ");
  });
  return `site "${page.title}" ${theme.join(" ")}\n${lines.join("\n") || "(empty page)"}`;
}

/** What Claude is told. Only the choices and facts this message could need. */
export function promptFor(page: AiPage, said: string): string {
  const here = new Set(page.blocks.map((b) => b.type));
  const looks = (type: BlockType) => NAMED[type].test(said) || (here.has(type) && LOOKS.test(said));
  // Translating is something only the other half of Blocky can't do.
  const facts = [...KNOWS, ...CANNOT].filter((k) => k.ask.test(said) && !/translat|one page at a time/i.test(k.say)).slice(0, 3);
  return `You are Blocky, the friendly helper in Sitebuilder, where a web page is a stack of blocks. Change the page as asked. No HTML or CSS.

Blocks and their words:
${catalogue(looks)}
theme: accent, bg, text, muted (#rrggbb; white words sit on accent; for a dark page set bg, text and muted), font and headingFont (${FONTS}), radius 0-28, spacing 8-80, maxWidth 520-1100

Answer with only JSON, only what changes, leaving out any part you don't need:
{"set":{"2":{"text":"new words","look":{"align":"center"}}},"add":[{"after":3,"type":"text","text":"…"}],"drop":[4],"move":{"5":1},"theme":{"accent":"#rrggbb"},"title":"site name","say":"one short sentence"}
- Numbers are the block numbers you were given. "after":0 is the top; "move":{"5":1} puts block 5 after block 1
- cards: a full list replaces them, {"2":{"price":"£4"},"3":null,"+":[{"title":"…"}]} changes the 2nd, removes the 3rd, adds one
- ${CUT} means there's more you weren't shown. To reword one of those, answer only {"read":[3]} and you'll get it all
- Words may hold <strong>, <span style="color:#e11d48"> or <a href="https://…">. Keep them. A button goes where look.link says (look.buttonLink in the hero): #page-slug, web address, mailto: or tel:
- Change only what was asked for. Vague? Make the smallest change that would please. "Nicer"? Do it properly: theme and looks together
- "this" or "it" is the selected block, or what you last talked about
- say: under 20 words. What you changed, or the answer if it was a question, with nothing else in the JSON. Can't be done with these blocks? Say so and offer the nearest thing. Not sure how the app works? Say you're not sure

${WRITING}${facts.length ? `\n\nTrue about the app:\n${facts.map((k) => `- ${k.say}`).join("\n")}` : ""}`;
}

/** Requests about how something looks, rather than what it says. */
const LOOKS = /\b(big|bigger|large|larger|small|smaller|tall|wide|wider|narrow|cent\w+|left|right|middle|align\w*|round\w*|square|shape|style|layout|look\w*|nicer|better|pretty|modern|bold|fancy|boring|plain|cool|design|column\w*|row|outline|shadow|full|fill|screen|size|space|gap|crowded|professional|elegant|fun)\b/i;

const Words = z.record(z.string(), z.unknown());
const ChangesSchema = z.object({
  set: z.record(z.string(), Words).optional().catch(undefined),
  add: z.array(Words).optional().catch(undefined),
  drop: z.array(z.coerce.number()).optional().catch(undefined),
  move: z.record(z.string(), z.coerce.number()).optional().catch(undefined),
  theme: Words.optional().catch(undefined),
  title: z.string().optional().catch(undefined),
  say: z.string().optional().catch(undefined),
  read: z.array(z.coerce.number()).optional().catch(undefined),
});
export type Changes = z.infer<typeof ChangesSchema>;

export function changesFrom(answer: string): Changes | null {
  const parsed = ChangesSchema.safeParse(jsonIn(answer));
  return parsed.success ? parsed.data : null;
}

/**
 * Which blocks it has to see in full before this can be used.
 *
 * It's told to ask. If it hands the cut-short words back instead, using them
 * would throw away the rest of somebody's paragraph, so that counts as asking.
 */
export function unread(changes: Changes, page: AiPage, full: Set<number>): number[] {
  const wanted = (changes.read ?? []).map((n) => n - 1);
  for (const [n, words] of Object.entries(changes.set ?? {})) {
    if (JSON.stringify(words).includes(CUT)) wanted.push(Number(n) - 1);
  }
  return [...new Set(wanted)].filter((i) => page.blocks[i] && !full.has(i));
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const PLAIN = ["heading", "subheading", "text", "buttonText", "title", "alt", "caption"] as const;

/** Only fields a block could have, and only if they're words. */
function itemFrom(type: BlockType, given: Record<string, unknown>): AiItem {
  const item: Record<string, unknown> = { type };
  for (const key of PLAIN) {
    if (typeof given[key] === "string" && !given[key].includes(CUT)) item[key] = given[key];
  }
  if (isRecord(given.look)) item.look = given.look;
  return item as AiItem;
}

type Card = NonNullable<AiItem["cards"]>[number];
const cardFrom = (given: Record<string, unknown>, was?: Card): Card => {
  const word = (key: keyof Card) =>
    (typeof given[key] === "string" || typeof given[key] === "number") && !String(given[key]).includes(CUT)
      ? String(given[key])
      : (was?.[key] ?? "");
  return { icon: word("icon"), title: word("title"), body: word("body"), price: word("price") };
};

/** The cards after a change, with any that weren't mentioned exactly as they were. */
function cardsAfter(block: Block, sent: AiItem, given: unknown): unknown[] | undefined {
  const was = Array.isArray(block.props.items) ? (block.props.items as Record<string, unknown>[]) : [];
  const old = sent.cards ?? [];
  const made = (card: Card) => (toWords({ type: block.type, cards: [card] }, false).items as Record<string, unknown>[])?.[0];
  if (Array.isArray(given)) {
    const cards = given.filter(isRecord).map((card) => cardFrom(card));
    return cards.length ? cards.map((card, i) => ({ ...was[i], ...made(card) })) : undefined;
  }
  if (!isRecord(given)) return undefined;
  const kept = was.flatMap((item, i) => {
    const change = given[String(i + 1)];
    if (change === null) return [];
    if (!isRecord(change) || !old[i]) return [item];
    const before = made(old[i]);
    const different = Object.entries(made(cardFrom(change, old[i]))).filter(([key, value]) => value !== before[key]);
    return [{ ...item, ...Object.fromEntries(different) }];
  });
  const more = given["+"];
  const extra = (Array.isArray(more) ? more : [more]).filter(isRecord).map((card) => made(cardFrom(card)));
  return [...kept, ...extra];
}

/**
 * Carry out Claude's changes on the page it was sent notes about.
 *
 * Everything not mentioned is the same object it was, so there's nothing for it
 * to forget. `site` has to be the one the notes came from: merge the result onto
 * a newer one with `mergeSite`.
 */
export function applyChanges(site: Site, pageId: string, changes: Changes): Site {
  const page = site.pages.find((p) => p.id === pageId);
  if (!page) return site;
  const sent = siteToAiPage(site, pageId);
  const was = page.blocks;

  const blocks = was.map((block, i) => {
    const given = changes.set?.[String(i + 1)];
    if (!given) return block;
    // Some answers put a look's key beside the words instead of inside it.
    const loose = Object.fromEntries(Object.entries(given).filter(([key]) => !PLAIN.includes(key as (typeof PLAIN)[number]) && !["type", "cards", "look"].includes(key)));
    const props: Block["props"] = {
      ...block.props,
      ...toWords(itemFrom(block.type, { ...given, look: { ...loose, ...(isRecord(given.look) ? given.look : {}) } }), false),
    };
    const items = cardsAfter(block, sent.blocks[i], given.cards);
    if (items) props.items = items;
    return { ...block, props };
  });

  // Placed by what each one follows, in the numbers Claude knows: 0 is the top.
  const dropped = new Set((changes.drop ?? []).map((n) => was[n - 1]?.id));
  const order: Block[] = [...blocks];
  const placeAfter = (block: Block, after: number) => {
    const anchor = after > 0 ? was[Math.min(after, was.length) - 1]?.id : undefined;
    const at = anchor ? order.findIndex((b) => b.id === anchor) + 1 : 0;
    order.splice(at, 0, block);
  };
  for (const [n, after] of Object.entries(changes.move ?? {}).reverse()) {
    const at = order.findIndex((b) => b.id === was[Number(n) - 1]?.id);
    if (at === -1 || Number(n) === after || !Number.isFinite(after)) continue;
    const [moving] = order.splice(at, 1);
    placeAfter(moving, after);
  }
  // Backwards, so several after the same block come out in the order given.
  for (const given of (changes.add ?? []).slice(0, MAX_NEW).reverse()) {
    const type = given.type as BlockType;
    if (typeof type !== "string" || !Object.hasOwn(NAMED, type)) continue;
    const cards = Array.isArray(given.cards) ? given.cards.filter(isRecord).map((card) => cardFrom(card)) : undefined;
    const last = was.at(-1)?.type === "footer" ? was.length - 1 : was.length;
    const after = Number(given.after ?? last);
    placeAfter(blockFrom({ ...itemFrom(type, given), cards }), Number.isFinite(after) ? after : last);
  }

  const title = changes.title ? richToText(changes.title).trim().slice(0, 120) : "";
  return {
    ...site,
    title: title || site.title,
    theme: changes.theme ? themeFrom(site.theme, changes.theme) : site.theme,
    pages: site.pages.map((p) => (p.id === pageId ? { ...p, blocks: order.filter((b) => !dropped.has(b.id)) } : p)),
  };
}
