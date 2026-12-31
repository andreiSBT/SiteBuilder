import { z } from "zod";
import { BACKS, DESIGN, HAS_LINKS, PHOTOS, MAX_BLOCKS, MAX_NEW, MAX_PAGES, blockFrom, catalogue, FONTS, freshBlock, jsonIn, siteToAiPage, themeFrom, toWords, WRITING, type AiItem, type AiPage } from "./aiPage";
import { CANNOT, KNOWS, MAP, WINDOWS, type Window } from "./blockyKnows";
import { dressed } from "./finish";
import { renamePage, withoutPage } from "./pages";
import { richToText } from "./sanitize";
import { keepFootersLast, LANGUAGES, newPage, slugify } from "./site";
import type { Block, BlockType, Site } from "./types";

/**
 * Talking to Claude in as few words as will do.
 *
 * It used to be sent the whole page, every option and every fact, and to send
 * the whole page back: five thousand tokens to shorten a headline. Now it gets
 * notes on the page and answers with only what's different.
 *
 * It can work on every page, but the others are only named, with what's on them,
 * until a message is about one or Claude asks to see it.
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
  split: /\b(side by side|beside|next to|pictures?|images?|photos?)\b/i,
  button: /\b(buttons?|btn|link)\b/i,
  features: /\b(features?|cards?|columns?|boxes|grid)\b/i,
  gallery: /\b(gallery|photos|pictures|pics|images)\b/i,
  prices: /\b(prices?|menu|costs?|hours|times?|timetable)\b/i,
  faq: /\b(faqs?|questions?|answers?)\b/i,
  review: /\b(reviews?|stars?|ratings?|google|tripadvisor|trustpilot)\b/i,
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

/** A page as it reaches the server. The words of a big site's others are left behind. */
export type Sheet = { name: string; slug: string; blocks: AiItem[] };

/** Which pages Claude gets to see, and which of their blocks in full. */
export type Shown = Map<string, Set<number>>;

const EVERY_PAGE = /\b(?:(?:every|each|all|other|both)(?: of)?(?: the| my)? (?:\w+ )?pages?|(?:whole|entire|all of the|all the) (?:site|website)|everywhere)\b/i;

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const nameOfLanguage = (value: string) => (languageNames.of(value) ?? value).toLowerCase();
const LANGUAGE = LANGUAGES.map(({ value }) => nameOfLanguage(value).replace(/[^a-z ]/g, "")).join("|");
const WHOLE = String.raw`(?:everything|(?:it|them) all|all of (?:it|them)|(?:the|my|this|our)(?: whole| entire)? (?:site|website)(?! (?:name|title)))`;
/** "The site in French", and not "a French menu on the site". */
const SITE_IN = new RegExp(String.raw`\b${WHOLE}\s+(?:(?:to|be|in|into)\s+){0,2}(?:${LANGUAGE})\s*(?:$|[.,!?;]|please|pls|language|and|now)`, "i");
const ALL_OF_SITE = new RegExp(String.raw`\b${WHOLE}`, "i");
const SOME_OF_IT = /\b(?:except|but not|apart from|besides|without|only|just|leave|keep|don'?t)\b/i;

/** The pages a message wants translating from top to bottom. None, if it's only about part of one. */
export function translating(said: string, open: string, sheets: Sheet[]): string[] {
  if (SOME_OF_IT.test(said)) return [];
  const translate = /\btranslat/i.test(said);
  if (SITE_IN.test(said) || (translate && (EVERY_PAGE.test(said) || ALL_OF_SITE.test(said)))) return sheets.map(({ slug }) => slug);
  if (translate && /\b(?:this|the whole) page\b/i.test(said)) return [open];
  return [];
}

export function shownFor(open: string, sheets: Sheet[], theme: AiPage, said: string, pointed: number[]): Shown {
  const shown: Shown = new Map();
  const plain = said.toLowerCase();
  const whole = translating(said, open, sheets);
  for (const { name, slug, blocks } of sheets) {
    const page = { ...theme, blocks };
    if (whole.includes(slug)) {
      shown.set(slug, new Set(blocks.map((_, i) => i)));
      continue;
    }
    const meant = EVERY_PAGE.test(said) || plain.includes(`${name.toLowerCase()} page`) || plain.includes(`#${slug}`);
    if (slug === open) shown.set(slug, relevant(page, said, pointed));
    else if (meant) shown.set(slug, relevant(page, said, []));
  }
  return shown;
}

/** Everything Claude is shown of a site. */
export function siteNotes(open: string, sheets: Sheet[], theme: AiPage, shown: Shown): string {
  const list = sheets.map(({ name, slug, blocks }) =>
    slug === open ? `${name} (#${slug}, open)` : `${name} (#${slug}${shown.has(slug) ? "" : `: ${blocks.map((b) => b.type).join(" ") || "empty"}`})`
  );
  const others = sheets
    .filter(({ slug }) => slug !== open && shown.has(slug))
    .map(({ slug, blocks }) => `On #${slug}:\n${linesOf(blocks, shown.get(slug)!, `${slug}/`) || "(empty page)"}`);
  const here = sheets.find(({ slug }) => slug === open)?.blocks ?? theme.blocks;
  return [`Pages: ${list.join(", ")}`, notesOn({ ...theme, blocks: here }, shown.get(open) ?? new Set()), ...others].join("\n");
}

/** The open page, and the look all of them share. */
export function notesOn(page: AiPage, full: Set<number>): string {
  const theme = Object.entries({ accent: page.accent, font: page.font, ...page.theme })
    .filter(([, value]) => value !== "" && value !== undefined)
    .map(([key, value]) => `${key}=${value}`);
  return `site "${page.title}" ${theme.join(" ")}\n${linesOf(page.blocks, full) || "(empty page)"}`;
}

/** One line a block, numbered, because that's how the answer refers to them. */
function linesOf(blocks: AiItem[], full: Set<number>, before = ""): string {
  const lines = blocks.map((item, i) => {
    const whole = full.has(i);
    const words = (["heading", "subheading", "title", "text", "buttonText", "alt", "caption"] as const)
      .flatMap((key) => (item[key] ? `${key}=${short(item[key], whole)}` : []));
    const cards = item.cards?.map((card, n) =>
      `${n + 1}) ${[card.icon, item.type === "gallery" && (card.photo ?? "their own picture"), card.title, card.price, card.body && short(card.body, whole)].filter(Boolean).join(" | ")}`
    );
    const look = Object.entries(item.look ?? {}).map(([key, value]) => `${key}=${value}`);
    return [
      `${before}${i + 1} ${item.type}`,
      item.photo ? `photo=${item.photo}` : "",
      ...words,
      cards?.length ? `cards: ${cards.join("  ")}` : "",
      look.length ? `look: ${look.join(" ")}` : "",
    ].filter(Boolean).join(" ");
  });
  return lines.join("\n");
}

/** What Claude is told. Only the choices and facts this message could need. */
export function promptFor(page: AiPage, said: string): string {
  const here = new Set(page.blocks.map((b) => b.type));
  const looks = (type: BlockType) => NAMED[type].test(said) || (here.has(type) && LOOKS.test(said));
  // Translating and pages are things only the other half of Blocky finds hard.
  const facts = [...KNOWS, ...CANNOT].filter((k) => k.ask.test(said) && !/translat|add a page called/i.test(k.say)).slice(0, 3);
  return `You are Blocky, the friendly helper in Sitebuilder, where a site has pages and a page is a stack of blocks. Do what's asked, on any page. No HTML or CSS.

Blocks and their words:
${catalogue(looks)}
${LOOKS.test(said) || BEHIND.test(said) ? `${BACKS}\n` : ""}theme (all pages share it): accent, bg, text, muted (#rrggbb; white words sit on accent; for a dark page set bg, text and muted), font and headingFont (${FONTS}), radius 0-28, spacing 8-80, maxWidth 520-1100

Answer with only JSON, only what changes, leaving out any part you don't need:
{"set":{"2":{"text":"new words","look":{"align":"center"}}},"add":[{"after":3,"type":"text","text":"…"}],"drop":[4],"move":{"5":1},"theme":{"accent":"#rrggbb"},"title":"site name","pages":{"new":[{"name":"Menu","blocks":[{"type":"heading","text":"…"}]}],"rename":{"about":"Our story"},"drop":["old"],"order":["home","menu"],"open":"menu"},"settings":{"icon":"🍞"},"button":"publish","say":"one short sentence"}
- Numbers are blocks on the open page. "after":0 is the top; "move":{"5":1} puts block 5 after block 1
- Blocks on another page are "slug/number": "set":{"menu/2":{…}}, "drop":["menu/3"], "add":[{"page":"menu","after":2,…}]. "move":{"5":"menu/0"} takes block 5 to the top of that page
- The same new block on every page: write it once, with "page":"*". "after":0 is the top of each, leave "after" out for the end
- Pages you've only had the block types of: to change what's on one, answer only {"read":["menu"]} and you'll get its words
- cards: a full list replaces them, {"2":{"price":"£4"},"3":null,"+":[{"title":"…"}]} changes the 2nd, removes the 3rd, adds one
- ${CUT} means there's more you weren't shown. To reword one of those, answer only {"read":[3]} and you'll get it all
- Words may hold <strong>, <span style="color:#e11d48"> or <a href="https://…">. Keep them. A button goes where look.link says (look.buttonLink in the hero): #page-slug, web address, mailto: or tel:
- pages.new: write them finished, 3-7 blocks, starting with a heading, in the voice of the rest, with the same footer if the others have one. Asked for a page while the open one is empty? Fill that with "add" instead. The menu at the top lists every page by itself, so never build one. A page's slug is its name in lower-case-with-dashes; renaming one keeps links to it working. Never drop a page unless asked. open: the page to show them. "Show me the menu page" needs {"pages":{"open":"menu"}}: saying it doesn't open it
- settings: menu (true|false, the bar at the top that lists the pages), description (one sentence for search results), icon (an emoji for the browser tab), lang (${LANGUAGES.map((l) => l.value).join("|")}), unlisted (true keeps it out of search), newTabs (links to other sites), night (off|auto|button|always, dark colours for visitors)
- Translating the site is three things: "set" for every block on every page, "pages":{"rename":…} for every page's name, and "settings":{"lang":…}. One page only? Just its blocks
- button: you can't open windows, publish, save or see visitors yourself. Say where it is and give them a button to it: ${Object.keys(WINDOWS).join("|")}
- Change only what was asked for. Vague? Make the smallest change that would please. "Nicer"? Do it properly: theme and looks together
- Several things asked? Do every one, in this answer: there is no later. Something for every page? One "add" with "page":"*", or a "set" for each, the open one and the others. Never say you did something that isn't in the JSON. "this" or "it" is the selected block, or what you last talked about
${PICTURES.test(said) ? `- find: {"for":"sunny kitchen","block":3} searches the web for free pictures and shows them some to choose from. for: 1-3 plain English words. block: the image, split or gallery it's for; leave it out for a new one. One search an answer. You can't see or choose the picture, so say to pick one\n` : ""}${DESIGNING.test(said) ? `- ${PHOTOS}\n` : ""}- say: under 25 words. What you changed, or the answer if it was a question, with nothing else in the JSON but a button. Can't be done with these blocks? Say so and offer the nearest thing. Not sure how the app works? Say you're not sure

For example, on a page with 1 hero, 2 features, 3 form, 4 footer:
"put the contact form on its own page" → {"pages":{"new":[{"name":"Contact","blocks":[{"type":"heading","text":"Come and say hello"}]}]},"move":{"3":"contact/1"},"set":{"1":{"look":{"buttonLink":"#contact"}}},"say":"The form has its own Contact page now, and the top button goes there."}
"how do i get this online?" → {"button":"publish","say":"Press Publish at the top right. You get a link straight away."}

${MAKING.test(said) || !page.blocks.length ? `${DESIGN}\n\n` : ""}${WRITING}

${MAP}${facts.length ? `\n\nTrue about the app:\n${facts.map((k) => `- ${k.say}`).join("\n")}` : ""}`;
}

/** Requests that could be about what is behind a block. */
const BEHIND = /\b(background|behind|colou?r\w*|band|section|stripe|edge|contrast|dark\w*|light\w*)\b/i;

/** Requests that could need a picture found. */
const PICTURES = /\b(pictures?|photos?|images?|pics?|photographs?|poz[aăe]\w*|imagin\w+|fotos?|web|internet)\b/i;

/** Requests that could put a picture somewhere, so it needs to know which there are. */
const DESIGNING = /\b(pictures?|photos?|images?|pics?|gallery|behind|background|nicer|better|prettier|bolder|bold|boring|plain|cool|fancy|professional|redesign|make ?over|redo|design|(?:new|another|add|make|build|create|write) (?:[\w'-]+ ){0,4}(?:page|site|website))\b/i;

/** Requests to make something whole, where the design is up to it. */
const MAKING = /\b(nicer|prettier|bolder|boring|professional|redesign|make ?over|(?:new|another|add|make|build|create|write) (?:[\w'-]+ ){0,4}(?:page|site|website))\b/i;

/** Requests about how something looks, rather than what it says. */
const LOOKS = /\b(big|bigger|large|larger|small|smaller|tall|wide|wider|narrow|cent\w+|left|right|middle|align\w*|round\w*|square|shape|style|layout|look\w*|nicer|better|pretty|modern|bold|fancy|boring|plain|cool|design|column\w*|row|outline|shadow|full|fill|screen|size|space|gap|crowded|professional|elegant|fun)\b/i;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const Words = z.record(z.string(), z.unknown());
/** A block on the open page, 3, or on another one, "menu/3". */
const Ref = z.union([z.number(), z.string()]);
const Refs = z.array(Ref);
const PagesSchema = z.object({
  new: z.array(z.object({ name: z.string(), blocks: z.array(Words).catch([]) })).optional().catch(undefined),
  rename: z.record(z.string(), z.string()).optional().catch(undefined),
  drop: z.array(z.string()).optional().catch(undefined),
  order: z.array(z.string()).optional().catch(undefined),
  open: z.string().optional().catch(undefined),
});
const ChangesSchema = z.object({
  set: z.record(z.string(), Words).optional().catch(undefined),
  add: z.array(Words).optional().catch(undefined),
  drop: Refs.optional().catch(undefined),
  move: z.record(z.string(), Ref).optional().catch(undefined),
  theme: Words.optional().catch(undefined),
  title: z.string().optional().catch(undefined),
  pages: PagesSchema.optional().catch(undefined),
  settings: Words.optional().catch(undefined),
  button: z.enum(Object.keys(WINDOWS) as [Window, ...Window[]]).optional().catch(undefined),
  say: z.string().optional().catch(undefined),
  find: z.object({ for: z.string().min(1).max(100), block: z.number().optional().catch(undefined) }).optional().catch(undefined),
  read: Refs.optional().catch(undefined),
});
export type Changes = z.infer<typeof ChangesSchema>;

/** Parts of an answer that sometimes turn up inside `set`, for want of a bracket. */
const PARTS = ["add", "drop", "move", "theme", "title", "pages", "settings", "button", "say", "find"];

export function changesFrom(answer: string): Changes | null {
  const given = jsonIn(answer);
  if (isRecord(given) && isRecord(given.set)) {
    const set = { ...given.set };
    for (const part of PARTS) {
      if (!(part in set)) continue;
      given[part] ??= set[part];
      delete set[part];
    }
    given.set = set;
  }
  const parsed = ChangesSchema.safeParse(given);
  return parsed.success ? parsed.data : null;
}

/**
 * The site's language goes with its words, and now and then Claude
 * translates every page and forgets to say so.
 */
export function withLanguage(changes: Changes, said: string, open: string, sheets: Sheet[]): Changes {
  if (changes.settings?.lang || !changes.set) return changes;
  const all = translating(said, open, sheets).length === sheets.length;
  if (!all && !(sheets.length === 1 && /\btranslat/i.test(said))) return changes;
  const words = said.toLowerCase().split(/[^a-z]+/);
  const lang = LANGUAGES.findLast(({ value }) => words.includes(nameOfLanguage(value)))?.value;
  return lang ? { ...changes, settings: { ...changes.settings, lang } } : changes;
}

/** Instead of a page's address: all of them. No address can have a star in it. */
const EVERYWHERE = "*";

const slugIn = (value: unknown) => String(value).trim().toLowerCase().replace(/^#/, "");

/** Which page and which block, counting from 1. A page by itself is block 0. */
export function refTo(ref: unknown, open: string): { slug: string; n: number } | null {
  // A page can be called "2026", so a number is only a page when a block follows it.
  const found = slugIn(ref).match(/^(?:([a-z0-9-]+)\/(\d+)|(\d+)|([a-z0-9-]+))$/);
  if (!found) return null;
  return { slug: found[1] ?? found[4] ?? open, n: Number(found[2] ?? found[3] ?? 0) };
}

/**
 * What it has to see before this can be used: true once there's more to show it.
 *
 * It's told to ask. If it hands the cut-short words back instead, using them
 * would throw away the rest of somebody's paragraph, so that counts as asking.
 * So does changing a block on a page it was only told the name of.
 */
export function showMore(changes: Changes, open: string, sheets: Sheet[], shown: Shown): boolean {
  let more = false;
  const show = (ref: unknown, words: boolean) => {
    const to = refTo(ref, open);
    const sheet = to && sheets.find((s) => s.slug === to.slug);
    if (!to || !sheet) return;
    const full = shown.get(to.slug) ?? new Set<number>();
    const before = full.size;
    if (!shown.has(to.slug)) more = true;
    else if (!words) return;
    // One asked for by name is wanted for its words.
    sheet.blocks.forEach((_, i) => {
      if (words && (to.n === 0 || to.n === i + 1)) full.add(i);
    });
    if (full.size > before) more = true;
    shown.set(to.slug, full);
  };
  changes.read?.forEach((ref) => show(ref, true));
  for (const [ref, words] of Object.entries(changes.set ?? {})) show(ref, JSON.stringify(words).includes(CUT));
  changes.drop?.forEach((ref) => show(ref, false));
  Object.keys(changes.move ?? {}).forEach((ref) => show(ref, false));
  return more;
}

/**
 * What to say when a request for every page only got an answer for some of them.
 *
 * It writes the first, stops, and says it did them all. Asking again costs a
 * little, so it's only for an answer that puts words on some pages and not others.
 */
export function pagesMissed(changes: Changes, said: string, open: string, sheets: Sheet[]): string {
  if (!EVERY_PAGE.test(said) || translating(said, open, sheets).length || !(changes.add?.length || Object.keys(changes.set ?? {}).length)) return "";
  if (changes.add?.some(({ page }) => page === EVERYWHERE)) return "";
  const done = new Set([
    ...(changes.add ?? []).map(({ page }) => (page === undefined ? open : slugIn(page))),
    ...[...Object.keys(changes.set ?? {}), ...(changes.drop ?? [])].map((ref) => refTo(ref, open)?.slug),
    ...(changes.pages?.drop ?? []).map(slugIn),
  ]);
  const missed = sheets.filter(({ slug }) => !done.has(slug) && !(slug === open && /\bother\b/i.test(said)));
  return missed.length
    ? `You just answered this with changes to ${[...done].map((slug) => `#${slug}`).join(", ")} and nothing on ${missed.map(({ slug }) => `#${slug}`).join(", ")}. If the request is for those too, answer again with every page in it. If it isn't, give the same answer again.`
    : "";
}

const PLAIN = ["heading", "subheading", "text", "buttonText", "title", "alt", "caption", "photo"] as const;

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
  return { icon: word("icon"), title: word("title"), body: word("body"), price: word("price"), photo: word("photo") };
};

/** Where a block keeps what Claude calls its cards. */
const listOf = (type: BlockType) => (HAS_LINKS.has(type) ? "links" : "items");

/** The cards after a change, with any that weren't mentioned exactly as they were. */
function cardsAfter(block: Block, sent: AiItem, given: unknown): unknown[] | undefined {
  const list = listOf(block.type);
  const was = Array.isArray(block.props[list]) ? (block.props[list] as Record<string, unknown>[]) : [];
  const old = sent.cards ?? [];
  const made = (card: Card) => (toWords({ type: block.type, cards: [card] }, false)[list] as Record<string, unknown>[])?.[0];
  if (Array.isArray(given)) {
    const cards = given.filter(isRecord).map((card) => cardFrom(card));
    // A footer can do without its links. A list of prices with none in it is a slip.
    return cards.length || list === "links" ? cards.map((card, i) => ({ ...was[i], ...made(card) })) : undefined;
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

/** A block it made up, if it's a kind there is. */
function blockIn(given: Record<string, unknown>, make: (item: AiItem) => Block): Block | null {
  const type = given.type as BlockType;
  if (typeof type !== "string" || !Object.hasOwn(NAMED, type)) return null;
  const cards = Array.isArray(given.cards) ? given.cards.filter(isRecord).map((card) => cardFrom(card)) : undefined;
  return make({ ...itemFrom(type, given), cards });
}

/** The words and looks of one block, after a change to it. */
function reworded(block: Block, sent: AiItem, given: Record<string, unknown>): Block {
  // Some answers put a look's key beside the words instead of inside it.
  const loose = Object.fromEntries(Object.entries(given).filter(([key]) => !PLAIN.includes(key as (typeof PLAIN)[number]) && !["type", "cards", "look"].includes(key)));
  const props: Block["props"] = {
    ...block.props,
    ...toWords(itemFrom(block.type, { ...given, look: { ...loose, ...(isRecord(given.look) ? given.look : {}) } }), false),
  };
  const items = cardsAfter(block, sent, given.cards);
  if (items) props[listOf(block.type)] = items;
  return { ...block, props };
}

const NIGHT: Record<string, Site["night"]> = { off: undefined, auto: true, button: "button", always: "always" };

/** The settings it may touch, and only values they can have. */
function withSettings(site: Site, given: Record<string, unknown>): Site {
  const next = { ...site };
  if (typeof given.menu === "boolean") next.nav = given.menu;
  if (typeof given.description === "string") next.description = richToText(given.description).trim().slice(0, 300);
  // One picture, not a word: some emoji are several characters long.
  if (typeof given.icon === "string" && given.icon.length <= 12 && !/[\w<>&"']/.test(given.icon)) next.icon = given.icon.trim();
  if (LANGUAGES.some((l) => l.value === given.lang)) next.lang = given.lang as string;
  for (const key of ["unlisted", "newTabs"] as const) {
    if (typeof given[key] === "boolean") next[key] = given[key] || undefined;
  }
  if (typeof given.night === "string" && Object.hasOwn(NIGHT, given.night)) next.night = NIGHT[given.night];
  return next;
}

/**
 * Carry out Claude's changes on the site it was sent notes about.
 *
 * Everything not mentioned is the same object it was, so there's nothing for it
 * to forget. `site` has to be the one the notes came from: put the result onto
 * a newer one with `mergeChange`.
 */
export function applyChanges(site: Site, pageId: string, changes: Changes): Site {
  const open = site.pages.find((p) => p.id === pageId);
  if (!open) return site;
  let next = site;

  // New ones first, so blocks can be moved onto them.
  for (const { name, blocks } of (changes.pages?.new ?? []).slice(0, MAX_PAGES)) {
    const called = richToText(name).trim().slice(0, 60);
    if (!called) continue;
    const made = blocks.slice(0, MAX_BLOCKS).flatMap((given) => blockIn(given, freshBlock) ?? []).map((block) => dressed(block, next.theme));
    next = { ...next, pages: [...next.pages, newPage(called, next.pages, made)] };
  }
  /** By the address it knows. A new page's may have had a number put on it, so the last is tried too. */
  const pageAt = (slug: string) =>
    next.pages.find((p) => p.slug === slug) ?? next.pages.findLast((p) => slugify(p.name) === slugify(slug));

  // As they were numbered in the notes, whatever moves meanwhile.
  const was = new Map(next.pages.map((p) => [p.id, p.blocks]));
  const now = new Map(next.pages.map((p) => [p.id, [...p.blocks]]));
  const find = (ref: unknown) => {
    const to = refTo(ref, open.slug);
    const page = to && pageAt(to.slug);
    return page ? { page: page.id, n: to.n, block: was.get(page.id)![to.n - 1] as Block | undefined } : null;
  };

  for (const [ref, given] of Object.entries(changes.set ?? {})) {
    const at = find(ref);
    if (!at?.block) continue;
    const block = at.block;
    const sent = site.pages.some((p) => p.id === at.page) ? siteToAiPage(site, at.page).blocks[at.n - 1] : { type: block.type };
    now.set(at.page, now.get(at.page)!.map((b) => (b.id === block.id ? reworded(b, sent, given) : b)));
  }

  // Placed by what each one follows, in the numbers Claude knows: 0 is the top.
  const placeAfter = (block: Block, page: string, after: number) => {
    const list = now.get(page)!;
    const before = was.get(page)!;
    const anchor = after > 0 ? before[Math.min(after, before.length) - 1]?.id : undefined;
    const at = anchor ? list.findIndex((b) => b.id === anchor) : -1;
    // What it was to follow has gone to another page, so the end is nearest.
    list.splice(anchor && at === -1 ? list.length : at + 1, 0, block);
  };
  for (const [ref, to] of Object.entries(changes.move ?? {}).reverse()) {
    const from = find(ref);
    // A plain number is a place on the page the block is on.
    const page = from && site.pages.find((p) => p.id === from.page);
    const target = find(typeof to === "number" || /^\d+$/.test(to) ? `${page?.slug ?? open.slug}/${to}` : to);
    if (!from?.block || !target || (from.page === target.page && from.n === target.n)) continue;
    const list = now.get(from.page)!;
    const at = list.findIndex((b) => b.id === from.block!.id);
    if (at === -1) continue;
    const [moving] = list.splice(at, 1);
    placeAfter(moving, target.page, target.n);
  }
  /** After everything but the footer. */
  const endOf = (page: string, block: Block) => {
    const blocks = was.get(page)!;
    return blocks.at(-1)?.type === "footer" && block.type !== "footer" ? blocks.length - 1 : blocks.length;
  };
  // Backwards, so several after the same block come out in the order given.
  for (const given of (changes.add ?? []).slice(0, MAX_NEW).reverse()) {
    if (given.page === EVERYWHERE) {
      for (const page of next.pages) {
        // Made afresh for each, or two pages would share a block and its id.
        const block = blockIn(given, blockFrom);
        const has = was.get(page.id)!.some((b) => b.type === block?.type);
        // A page has one footer, and a page it just wrote may have this already.
        if (!block || (has && (block.type === "footer" || !site.pages.includes(page)))) continue;
        // Only the top is the same place on every page.
        placeAfter(block, page.id, given.after === 0 ? 0 : endOf(page.id, block));
      }
      continue;
    }
    const block = blockIn(given, blockFrom);
    const page = given.page === undefined ? open : pageAt(slugIn(given.page));
    if (!block || !page) continue;
    const last = endOf(page.id, block);
    const after = given.after === undefined ? last : (refTo(given.after, page.slug)?.n ?? last);
    placeAfter(block, page.id, after);
  }

  const dropped = new Set((changes.drop ?? []).map((ref) => find(ref)?.block?.id));
  next = {
    ...next,
    pages: next.pages.map((p) => {
      const blocks = now.get(p.id)!.filter((b) => !dropped.has(b.id));
      const same = blocks.length === p.blocks.length && blocks.every((b, i) => b === p.blocks[i]);
      return same ? p : { ...p, blocks };
    }),
  };

  // Found before any is renamed, as Claude knows them all by their old addresses.
  const asked = changes.pages ?? {};
  const dropping = (asked.drop ?? []).map((slug) => site.pages.find((p) => p.slug === slugIn(slug))?.id);
  const renaming = Object.entries(asked.rename ?? {}).map(([slug, name]) => [pageAt(slugIn(slug))?.id, name] as const);
  const order = (asked.order ?? []).map((slug) => pageAt(slugIn(slug))?.id);
  for (const id of dropping) if (id) next = withoutPage(next, id);
  for (const [id, name] of renaming) if (id) next = renamePage(next, id, richToText(name).slice(0, 60));
  if (order.length) {
    // Any it forgot stay after the ones it named.
    const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    next = { ...next, pages: [...next.pages].sort((a, b) => place(a.id) - place(b.id)) };
  }

  const title = changes.title ? richToText(changes.title).trim().slice(0, 120) : "";
  if (title) next = { ...next, title };
  if (changes.theme) next = { ...next, theme: themeFrom(next.theme, changes.theme) };
  if (changes.settings) next = withSettings(next, changes.settings);
  return keepFootersLast(next);
}

/** The page to show afterwards: the one it says, or else wherever it did something. */
export function pageToOpen(before: Site, after: Site, changes: Changes, pageId: string): string {
  const slug = changes.pages?.open && slugIn(changes.pages.open);
  if (slug) {
    const said =
      after.pages.find((p) => p.slug === slug) ??
      after.pages.find((p) => p.id === before.pages.find((b) => b.slug === slug)?.id) ??
      after.pages.find((p) => slugify(p.name) === slugify(slug));
    if (said) return said.id;
  }
  const wordsOn = (site: Site, id: string) => JSON.stringify(site.pages.find((p) => p.id === id)?.blocks);
  const fresh = after.pages.find((p) => !before.pages.some((b) => b.id === p.id));
  if (fresh) return fresh.id;
  if (wordsOn(before, pageId) !== wordsOn(after, pageId) && after.pages.some((p) => p.id === pageId)) return pageId;
  return after.pages.find((p) => wordsOn(before, p.id) !== wordsOn(after, p.id))?.id ?? pageId;
}
