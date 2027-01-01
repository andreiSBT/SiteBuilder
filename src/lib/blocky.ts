import { BLOCKS, esc, FONT_OPTIONS } from "./blocks";
import { hear, plainly, type Act } from "./blockyHears";
import { ABOUT_ME, CANNOT, KNOWS, type Window } from "./blockyKnows";
import { briefOf, onePage, readBrief, writeBlock, writeProps, writeSite, writeTopic, type Brief } from "./blockyWrites";
import { inPlaceOf } from "./finish";
import { pictureAsked, type PictureSearch } from "./findPictures";
import { richToText, sanitizeRich } from "./sanitize";
import { renamePage, withoutPage } from "./pages";
import { aboveFooter, keepFootersLast, newId, newPage } from "./site";
import type { Block, BlockType, Page, Site, Theme } from "./types";

/**
 * The part of Blocky that needs no language model.
 *
 * It reads a request a piece at a time and does the ones it's sure of. Being
 * sure matters more than being clever: every pattern has to account for the
 * whole piece, so "make the headline blue" isn't mistaken for "make it blue".
 * Whatever it doesn't follow comes back in `missed`, for Claude or for an apology.
 */
export type Asked = {
  site: Site;
  pageId: string;
  selectedId: string | null;
  text: string;
  /** The block the last answer was about, and what was asked: "make it bigger", "again". */
  lastId?: string | null;
  lastText?: string | null;
  /** Any number. Another one gives other words. */
  n: number;
  /** Claude is there to ask, so writing about something particular can go to it. */
  canAsk: boolean;
};

export type Answer = {
  say: string;
  /** The site afterwards, if anything changed. */
  site?: Site;
  /** A block to bring into view. */
  show?: string;
  /** A page to open. */
  page?: string;
  /** A window to offer a button to. */
  open?: Window;
  /** They asked for the last change back. */
  undo?: boolean;
  /** The bits it didn't follow. */
  missed: string[];
  /** Things they might have meant, to choose from. */
  options?: string[];
  /** A whole site to have written, described the way the home page's box would be. */
  build?: string;
  /** Pictures to look for on the web, and show them to choose from. */
  find?: PictureSearch;
};

type Step = Pick<Answer, "say" | "site" | "show" | "undo" | "page" | "open" | "find">;

const COLOURS: Record<string, string> = {
  red: "#dc2626", crimson: "#be123c", burgundy: "#881337", maroon: "#7f1d1d", coral: "#e8604c",
  orange: "#ea580c", amber: "#d97706", yellow: "#ca8a04", gold: "#b7861b", brown: "#7c4a2d",
  terracotta: "#b4532a", lime: "#65a30d", green: "#16a34a", olive: "#6b7a1f", sage: "#6b8f71",
  mint: "#10b981", emerald: "#059669", teal: "#0d9488", turquoise: "#0891b2", cyan: "#0891b2",
  "sky blue": "#0284c7", blue: "#2563eb", navy: "#1e3a8a", indigo: "#4f46e5", purple: "#7c3aed",
  violet: "#7c3aed", lavender: "#8b7fc7", magenta: "#c026d3", pink: "#db2777", rose: "#e11d48",
  grey: "#4b5563", gray: "#4b5563", black: "#111827",
  "dark green": "#166534", "dark blue": "#1e3a8a", "dark red": "#991b1b", "dark purple": "#5b21b6",
  "light blue": "#0ea5e9", "light green": "#22c55e", "hot pink": "#ec4899",
};
const PAPER: Record<string, string> = {
  white: "#ffffff", cream: "#fbf6ee", beige: "#f5efe3", ivory: "#fffdf5", grey: "#f3f4f6", gray: "#f3f4f6",
  "light grey": "#f3f4f6", "light gray": "#f3f4f6", "light blue": "#eff6ff", "light green": "#f0fdf4",
  "light pink": "#fdf2f8", pink: "#fdf2f8", yellow: "#fefce8", "light yellow": "#fefce8", lavender: "#f5f3ff",
  black: "#0b0c10", "dark grey": "#1f2430", "dark gray": "#1f2430", navy: "#0f172a", "dark blue": "#0f172a",
  "dark green": "#0f1f17",
};
const DARK = { bg: "#12131a", text: "#f3f4f6", muted: "#a1a6b4" };
const LIGHT = { bg: "#ffffff", text: "#111827", muted: "#6b7280" };
const CALM = ["#4f7c82", "#6b7f5e", "#5b7089", "#8a6d5b"];
const BOLD = ["#e11d48", "#7c3aed", "#ea580c", "#2563eb", "#059669"];

const anyOf = (names: string[]) => [...names].sort((a, b) => b.length - a.length).join("|");
const COLOUR = `#[0-9a-f]{6}|#[0-9a-f]{3}|${anyOf(Object.keys(COLOURS))}`;

const NAMES: [BlockType, string][] = [
  ["review", "review us|(?:star )?ratings?(?: stars?)?|stars|rate us|leave (?:us )?a review|(?:google |tripadvisor )?review (?:buttons?|links?)"],
  ["form", "contact forms?|contact sections?|contact us|contact|forms?"],
  ["gallery", "photo gallery|picture gallery|gallery|pictures|photos|images"],
  ["prices", "price lists?|prices|pricing|food menu|menu|drinks list|(?:opening |business )?hours"],
  ["faq", "f\\.?a\\.?q\\.?s?|questions(?: and answers| people ask)?|q ?& ?a"],
  ["features", "feature grid|features|feature cards|cards|grid"],
  ["hero", "hero|banner|top section|intro"],
  ["footer", "footer|small print"],
  ["video", "videos?|youtube video"],
  ["split", "(?:picture|photo|image) (?:and|with|next to|beside) (?:words|text)|(?:words|text) (?:and|with|next to|beside) (?:a )?(?:picture|photo|image)"],
  ["image", "image|picture|photo"],
  ["spacer", "spacer|divider|gap|line|space"],
  ["button", "buttons?"],
  ["heading", "section title|heading|title"],
  ["text", "text|paragraph|writing|words"],
];
const BLOCK = NAMES.map(([, names]) => names).join("|");
const typeOf = (word: string): BlockType | null =>
  NAMES.find(([, names]) => new RegExp(`^(?:${names})$`, "i").test(word.trim()))?.[0] ?? null;

const PART = "(?: (?:block|section|part|area))?";
const THE = "(?:the |my |that |this |our )?";
const REF = `(?:#[\\w-]+|it|this|that|(?:the |this |that |my )?selected(?: block| one)?|${THE}(?:first |last |second )?(?:${BLOCK})${PART}|this block|that block|this section)`;
const whole = (pattern: string) => new RegExp(`^(?:${pattern})$`, "i");

const RULES = {
  onPicture: whole(`(?:put|add|write|place|show)(?: me)? (?:(?:some |the |my |a )?(?:words|text|writing|title|heading)|[\"“'](.+)[\"”']) (?:on|over|on top of|onto|in) ((?:the |my |this |that |a )?(?:first |second |last )?(?:image|picture|photo))(?: (?:at|in) the (top|middle|bottom))?`),
  hello: whole("hi|hello|hey|yo|hiya|good (?:morning|afternoon|evening)"),
  thanks: whole("thanks?(?: you)?(?: so much| a lot)?|cheers|great|nice|perfect|cool|love it|yay|awesome"),
  who: /^(?:who|what) are you|^what can you do|^help\b|^what do you do/i,
  undo: whole("undo(?: (?:it|that|this))?|put (?:it|that) back|go back|revert(?: (?:it|that))?"),
  about: whole(`(?:add|put|insert|write|create|make|include|give me|i want|i need)(?: in| me)? (?:a |an |some |the |another |new )*(?:(?:text|section|paragraph|part|block|words|bit|something)s? (?:about|on|with|for|saying) (.+?)|(.+?)(?: section| part| block)?)`),
  add: whole(`(?:add|put|insert|create|make|include|give me|i want|i need|write)(?: in| me)? (?:a |an |some |the |another |one |new |more |my )*(${BLOCK})${PART}(?: (?:about|for|with|on) (.+?))?(?: (?:at|to|on|in) the (top|bottom|end|start|beginning)| (above|below|under|before|after|over) (${REF}))?(?: (?:to|on) (?:the|this|my) page| here)?`),
  remove: whole(`(?:remove|delete|get rid of|take (?:away|out|off)|drop|lose|hide) (${REF})`),
  move: whole(`(?:move|put|shift|bring|send) (${REF}) (?:(?:to |at )?(?:the )?(?:very )?(up|down|top|bottom|start|end)(?: of the page)?|(above|below|under|before|after|over) (${REF}))`),
  paper: whole(`(?:(?:make|turn|change|set|give) )?(?:${THE}|it |a )?(?:page )?background(?: colou?r)?(?: (?:to|into|be))? ?(?:a )?(#[0-9a-f]{6}|${anyOf(Object.keys(PAPER))})|(?:make|give|use|add)(?: it| the page| me)? (?:a |an )(#[0-9a-f]{6}|${anyOf(Object.keys(PAPER))}) background`),
  dark: whole("(?:make|turn|go|switch|use|set|change)?(?: (?:it|this|everything|the (?:site|page|website|theme)))?(?: (?:to|into|a))* ?(?:dark|darker|dark mode|dark theme|dark colou?rs|night mode)"),
  light: whole("(?:make|turn|go|switch|use|set|change)?(?: (?:it|this|everything|the (?:site|page|website|theme)))?(?: (?:to|into|a|back))* ?(?:light|lighter|light mode|light theme|light colou?rs)(?: again)?"),
  colour: whole(`(?:(?:make|turn|change|set|paint|colou?r|use|try|go)(?: |$))?(?:(?:it|this|everything|${THE}(?:site|page|website|theme|main colou?r|accent(?: colou?r)?|colou?rs?|buttons?))(?: |$))?(?:(?:to|into|be|a|an|in|more|all) )*(${COLOUR})(?: colou?rs?| theme| accent)?(?: instead)?`),
  mood: whole("(?:pick|use|try|choose|make|give me|find|want|change)?(?: (?:it|me|the colou?rs?|colou?rs?|to))*(?: (?:a|an|some|the))? ?(calmer|softer|quieter|gentler|bolder|brighter|stronger|different|another|new|other)(?: (?:main |accent )?colou?rs?)"),
  font: whole(`(?:(?:make|change|set|use|switch|try|put)(?: |$))?(?:(?:it|everything|${THE}(?:font|fonts|text|headings?|titles?|headlines?|site|page|letters)) )?(?:(?:to|in|into|a|an|use|with|the|font) )*(${anyOf([...FONT_OPTIONS.flatMap((o) => [o.label.toLowerCase(), o.value]), "sans-serif", "typewriter", "handwritten", "handwriting", "elegant", "classic", "modern", "playful", "fun", "bold and loud"])})(?: (?:font|fonts|letters|one))?`),
  corners: whole(`(?:make |use |give (?:it|me) |i want )?(?:${THE}corners )?(?:more |much )?(rounder|rounded|round|softer|square|squarer|sharp|sharper|straight)(?: (?:corners|edges))?`),
  space: whole(`(?:(?:make|give|add|use|leave) )?(?:it |me |the page |everything )?(?:a bit |a little |some )?(more|less|extra)(?: (?:space|spacing|room|air|gap))(?: (?:between|around) .*)?|(?:make (?:it|the page|everything) )?(?:a bit |more )?(tighter|roomier|airier|spacious|compact)`),
  wide: whole("(?:make )?(?:it|the page|the site|everything) (?:a bit |much )?(wider|narrower)"),
  align: whole(`(?:cent(?:er|re)|align|put|move|make)(?: (everything|all|it|this|#[\\w-]+|${THE}(?:headline|hero|${BLOCK})${PART}))?(?: (?:to|on|in))?(?: the)? ?(left|right|cent(?:er|re)d?|middle)?`),
  size: whole(`make (#[\\w-]+|it|this|${THE}(?:headline|main title|hero title|${BLOCK}))(?: text)? (?:a bit |a little |much |even )?(bigger|larger|huge|smaller|tiny)`),
  hero: whole(`(?:make|give|turn|use|change)?(?: ?${THE}(?:hero|top|banner|top section|first section))(?: (?:a|to|to a|be|with a|have a|into a))? ?(taller|tall|full ?screen|fill the (?:whole )?screen|shorter|compact|normal|gradient|plain|tint(?:ed)?)(?: (?:background|height))?`),
  columns: whole(`(?:make|put|show|set|use)?(?: ?${THE}(?:cards|features|feature grid|gallery|pictures|photos))?(?: (?:in|into|to|as|have|with))? ?(one|two|three|four|1|2|3|4) (?:columns?|per row|in a row|across|next to each other)`),
  // "call it", never just "call": "call us on 0123" is not a name for the site.
  rename: whole("(?:call|name|rename) (?:it|this|the (?:site|website)|my (?:site|website))(?: to)? [\"“']?(.+?)[\"”']?|(?:change|set) (?:the |my )?(?:site|website)(?:'s)? (?:name|title) to [\"“']?(.+?)[\"”']?"),
  ink: whole(`(?:make|turn|colou?r|paint|change|set) ${THE}(headline|main title|subtitle|headings?|text|title)(?: colou?r)?(?: (?:to|into|in|be))? (${COLOUR}|white)`),
  words: whole(`(?:change|set|make|turn) ${THE}(headline|main title|subtitle|heading|button(?: text)?|footer|text)(?: (?:to|say|to say|into|read))* [\"“'](.+)[\"”']|(?:change|set) ${THE}(headline|main title|subtitle|button text|footer) to (.+)`),
  another: whole(`(?:re-?write|re-?word|re-?do|improve|change|try another|write|give me (?:a |an )?(?:new|another|different)|another|new|write (?:a )?(?:new|better|another|other)) ?(?:me )?(?:a )?(?:new |better |another |other )?${THE}(headline|main title|subtitle|text|words|paragraph|writing|cards|questions)`),
  page: /^(?:make|build|create|write|design|i want|i need|we need|give me)(?: me| us)? (?:(?:a|an|the|my|our|this|whole|new|nice|beautiful|great|good|cool|amazing|stunning|modern|simple|proper|professional|real|full|complete|bold|single|one[- ]page|big|little|small) )*(?:web ?site|site|web ?page|page|homepage) (?:for|about|of) .+/i,
  /** "A bakery website", the other way round. */
  sort: /^(?:make|build|create|write|design|i want|i need|we need)(?: me| us)? (?:a|an) (?:(?:new|nice|beautiful|great|good|cool|amazing|stunning|modern|simple|proper|professional|real|full|complete|bold|big|little|small) )*(?!(?:better|different|nicer|separate|second|other|whole|dark|darker|light)\b)((?:(?!(?:for|on|in|to|of|from|with|about|my|the|this|our)\b)[\w&'-]+ ){1,3})(?:web ?site|site)$/i,
  /** A website, and no word of what for. */
  bare: /^(?:make|build|create|write|design|i want|i need|we need)(?: me| us)? (?:a|an) (?:(?:new|whole|full|entire|complete|nice|beautiful|great|good|cool) )*(?:web ?site|site)$/i,
};

/** What a whole site was asked for, or nothing if it wasn't one. */
function siteAsked(text: string): string | null {
  if (RULES.page.test(text)) return text;
  const sort = RULES.sort.exec(text);
  return sort ? `A website for a ${sort[1].trim()}` : null;
}

const PLEASE = /^(?:(?:please|hey|hi|ok|okay|now|just|also|then|and|so|blocky|can you|could you|would you|will you|can we|let's|i want you to|i'd like you to|i would like you to)[\s,]+)+/i;

const tidy = (s: string) =>
  s.replace(/\s+/g, " ").trim().replace(PLEASE, "")
    .replace(/[\s,]*(?:please|thanks|thank you)?[\s.!?]*$/i, "")
    // "Make it dark now" can lose its last word. A button that says "Order now" can't.
    .replace(/^(?!.*(?:\b(?:says?|saying|labell?ed)\b|\bbutton\b.*\bto\b))(.*?)[\s,]+now$/i, "$1").trim();

const isQuestion = (s: string) => /^(?:how|where|what|why|when|who|which|can i|do i|does|is |are |should|will )/i.test(s);

function hexOf(word: string, from: Record<string, string>): string {
  const w = word.toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(w)) return `#${[...w.slice(1)].map((c) => c + c).join("")}`;
  return w.startsWith("#") ? w : from[w];
}

/** About the pages of the site, rather than what's on this one. */
const ABOUT_PAGES = /\b(?:pages|(?:every|each|another|other|new|second|third|extra|separate|different|next|own|add an?|to the|on the|from the|to my|on my) (?:[\w&'-]+ ){0,2}page)\b/i;
/** The one they're looking at, said any of the usual ways. */
const THIS_PAGE = /\b(?:(?:top|bottom|end|start|rest|middle|side|background) of (?:the|this|my) page|(?:on|to|from) (?:the|this|my) (?:whole )?page)\b/gi;

const TIDY_NAME = /^(?:the|my|our) | page$/gi;
const pageCalled = (pages: Page[], name: string) => {
  const plain = name.trim().replace(TIDY_NAME, "").toLowerCase();
  return pages.find((p) => p.name.toLowerCase() === plain || p.name.toLowerCase() === name.trim().toLowerCase());
};

/** Opening, adding, renaming and deleting a page. Only when it's plain which one. */
function pageStep({ site, canAsk }: Asked, text: string): Step | null {
  let m = text.match(/^(?:go to|open|switch to|take me to|show me) (.+)$/i);
  const wanted = m && pageCalled(site.pages, m[1]);
  if (wanted) return { say: `Here's ${wanted.name}.`, page: wanted.id };

  m = text.match(/^(?:rename|call|change the name of) (.+? page|(?:the |my )?page .+?) (?:to|as|into) (.+)$/i);
  const old = m && pageCalled(site.pages, m[1].replace(/^(?:the |my )?page /i, ""));
  if (m && old) {
    const name = m[2].replace(/^["“']|["”']$/g, "").slice(0, 60);
    return { say: `It's called ${name} now, and anything that linked to it still does.`, site: renamePage(site, old.id, name) };
  }

  m = text.match(/^(?:delete|remove|get rid of) (.+? page)$/i);
  const going = m && pageCalled(site.pages, m[1]);
  if (going) {
    if (site.pages.length < 2) return { say: "It's the only page there is, so it has to stay. I can empty it, block by block." };
    return { say: `${going.name} is gone. Undo brings it back.`, site: withoutPage(site, going.id) };
  }

  // Claude fills a new page with something worth reading, so it's left to do that.
  if (canAsk) return null;
  m = text.match(/^(?:add|make|create|i want|i need)(?: me)? (?:a |an )?(?:(?:new|another|extra|second|separate) )*page(?: (?:called|named|for|about|with) (.+))?$/i)
    ?? text.match(/^(?:add|make|create)(?: me)? (?:a |an )(?:new )?([\w&' -]{2,30}) page$/i);
  // "Make a page for my band" is the page that's there, unless it says another.
  if (!m || (!/^add|\b(?:new|another|extra|second|separate|called|named)\b/i.test(text) && / (?:for|about|with) /i.test(text))) return null;
  const words = (m[1] ?? "").replace(/^(?:the|my|our|a|an) /i, "").replace(/^["“']|["”']$/g, "").trim().slice(0, 40);
  const name = words ? words[0].toUpperCase() + words.slice(1) : `Page ${site.pages.length + 1}`;
  if (pageCalled(site.pages, name)) return { say: `There's a page called ${name} already.`, page: pageCalled(site.pages, name)!.id };
  const heading: Block = { id: newId("heading"), type: "heading", props: { ...BLOCKS.heading.defaults(), text: sanitizeRich(name.replace(/&/g, "&amp;").replace(/</g, "&lt;")) } };
  const page = newPage(name, site.pages, [heading]);
  return { say: `${name} is there, with a heading to start it off. Tell me what goes on it.`, site: { ...site, pages: [...site.pages, page] }, page: page.id };
}

/** Is it dark enough that the words on it have to be light? */
function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128;
}

/** One piece of a request. Null when it isn't sure what was meant. */
function step(asked: Asked, text: string, brief: Brief): Step | null {
  const { site, pageId, selectedId, n, canAsk } = asked;
  const blocks = site.pages.find((p) => p.id === pageId)?.blocks ?? [];
  const withBlocks = (next: Block[]): Site =>
    keepFootersLast({ ...site, pages: site.pages.map((p) => (p.id === pageId ? { ...p, blocks: next } : p)) });
  const withTheme = (theme: Partial<Theme>): Site => ({ ...site, theme: { ...site.theme, ...theme } });
  const withProps = (id: string, props: Record<string, unknown>) =>
    withBlocks(blocks.map((b) => (b.id === id ? { ...b, props: { ...b.props, ...props } } : b)));
  const picked = blocks.find((b) => b.id === selectedId) ?? blocks.find((b) => b.id === asked.lastId);
  const nameOf = (b: Block) => BLOCKS[b.type]?.name.toLowerCase() ?? "block";

  const find = (ref: string): Block | undefined => {
    if (ref.startsWith("#")) return blocks.find((b) => b.id === ref.slice(1));
    const words = ref.toLowerCase().replace(/^(?:the|my|that|this|our) /, "").replace(/ (?:block|section|part|area|one)$/, "");
    if (/^(?:it|this|that|selected|block|section)$/.test(words)) return picked;
    const type = typeOf(words.replace(/^(?:first|second|last) /, ""));
    if (!type) return undefined;
    const all = blocks.filter((b) => b.type === type);
    if (words.startsWith("last ")) return all.at(-1);
    if (words.startsWith("second ")) return all[1];
    if (words.startsWith("first ")) return all[0];
    return picked?.type === type ? picked : all[0];
  };
  const missing = (ref: string): Step => ({
    say: /^(?:it|this|that)\b/i.test(ref) || /selected/i.test(ref)
      ? "Click the block you mean on the page first, then ask me again."
      : `I can't see ${/^(?:the|my|that|this|our) /i.test(ref) ? ref.replace(/^\w+/, "a") : `a ${ref}`} on this page.`,
  });
  const holdsPicture = picked && ["image", "split", "gallery"].includes(picked.type);
  const wanted = pictureAsked(text, !!holdsPicture);
  if (wanted) {
    if (wanted.yours) return { say: "I can't find that one on the web, because it's yours. Drop it onto the page, or copy it and press ⌘V or Ctrl+V." };
    if (!wanted.query) return { say: "A picture of what? Say “find a picture of a sunny kitchen”, and I'll show you some." };
    // "The picture" is the one that's there. Otherwise only one that's been clicked gives way.
    const named = /^(?:change|swap|replace|switch) /i.test(text) ? (holdsPicture ? picked : blocks.find((b) => b.type === "image")) : picked;
    return { say: "", find: { ...wanted, block: wanted.where ? undefined : named?.id } };
  }
  const onPicture = text.match(RULES.onPicture);
  if (onPicture) {
    // One that has words beside it already gets those put on it.
    const block = picked?.type === "split" ? picked : find(onPicture[2].replace(/^a /i, "the ")) ?? blocks.find((b) => b.type === "split");
    if (!block) return missing(onPicture[2]);
    const heading = onPicture[1] ? { heading: esc(onPicture[1]) } : {};
    if (block.type === "split") return { say: "The words are on the picture now.", site: withProps(block.id, { side: "over", ...heading }), show: block.id };
    const over = onPicture[3]?.toLowerCase() ?? (block.props.over && block.props.over !== "none" ? block.props.over : "middle");
    return {
      say: onPicture[1] || block.props.heading ? "It's on the picture now." : "Click the picture and type. The Block tab says where the words sit and how dark the picture goes.",
      site: withProps(block.id, { over, ...heading }),
      show: block.id,
    };
  }
  /** Where a block goes when nobody says: after what's selected, else before the way out. */
  const slot = (type: BlockType) => {
    if (type === "hero") return 0;
    if (picked) return Math.min(blocks.indexOf(picked) + 1, aboveFooter(blocks));
    const foot = blocks.findIndex((b) => b.type === "footer");
    const form = type === "form" ? -1 : blocks.findIndex((b) => b.type === "form");
    return form !== -1 ? form : foot !== -1 ? foot : blocks.length;
  };
  const insert = (fresh: Block[], at: number) => withBlocks([...blocks.slice(0, at), ...fresh, ...blocks.slice(at)]);

  let m: RegExpMatchArray | null;

  if (RULES.hello.test(text)) return { say: `Hi! ${ABOUT_ME}` };
  if (RULES.thanks.test(text)) return { say: "Happy to help. What's next?" };
  if (RULES.who.test(text)) return { say: ABOUT_ME };
  if (RULES.undo.test(text)) return { say: "Put back.", undo: true };
  if (RULES.bare.test(text)) return { say: "Happily. What's it for? Say “make a website for a bakery called Olive & Rye”, and the more you tell me, the more it sounds like you." };
  if (isQuestion(text)) {
    const known = KNOWS.find((k) => k.ask.test(text));
    return known ? { say: known.say, open: known.open } : null;
  }

  const wants = siteAsked(text);
  if (wants) {
    if (canAsk) return null;
    // More than one page is a site somebody has made, so only the one on screen is started again.
    const alone = site.pages.length === 1;
    const written = writeSite(wants, n, !alone || onePage(wants));
    return {
      say: blocks.length
        ? "I started again for that. If you wanted the old one, Undo brings all of it back."
        : `Here's a first go${written.pages.length > 1 ? `, with ${written.pages.length} pages in the menu` : ""}. I guessed the details, so read it through and change whatever isn't right. To swap a picture, click it and ask me to find another.`,
      site: alone ? inPlaceOf(site, written) : withBlocks(written.pages[0].blocks),
      show: written.pages[0].blocks[0].id,
    };
  }

  if ((m = text.match(RULES.remove))) {
    const block = find(m[1]);
    if (!block) return missing(m[1]);
    return { say: `Took out the ${nameOf(block)}.`, site: withBlocks(blocks.filter((b) => b !== block)) };
  }

  if ((m = text.match(RULES.move))) {
    const block = find(m[1]);
    if (!block) return missing(m[1]);
    const rest = blocks.filter((b) => b !== block);
    const from = blocks.indexOf(block);
    let at: number;
    let where: string;
    if (m[3]) {
      const other = find(m[4]);
      if (!other || other === block) return missing(m[4]);
      const after = /below|under|after/i.test(m[3]);
      at = rest.indexOf(other) + (after ? 1 : 0);
      where = `${after ? "below" : "above"} the ${nameOf(other)}`;
    } else {
      const to = m[2].toLowerCase();
      at = to === "up" ? from - 1 : to === "down" ? from + 1 : /top|start/.test(to) ? 0 : rest.length;
      where = /top|start/.test(to) ? "to the top" : /bottom|end/.test(to) ? "to the bottom" : to;
    }
    at = Math.max(0, Math.min(at, aboveFooter(rest)));
    if (at === from) return { say: `The ${nameOf(block)} is already as far as it goes.` };
    return { say: `Moved the ${nameOf(block)} ${where}.`, site: withBlocks([...rest.slice(0, at), block, ...rest.slice(at)]), show: block.id };
  }

  if ((m = text.match(RULES.words))) {
    const what = (m[1] ?? m[3]).toLowerCase();
    const words = (m[2] ?? m[4]).trim();
    const hero = blocks.find((b) => b.type === "hero");
    const at: [Block | undefined, string] = /headline|main title/.test(what)
      ? [hero, "heading"]
      : what === "subtitle"
        ? [hero, "subheading"]
        : what.startsWith("button")
          ? picked?.type === "button" ? [picked, "text"] : hero && picked?.type !== "form" ? [hero, "buttonText"] : [picked ?? blocks.find((b) => b.type === "button"), picked?.type === "form" ? "buttonText" : "text"]
          : [find(what), "text"];
    if (!at[0]) return missing(what);
    const plain = at[1] === "buttonText" || at[0].type === "button" || at[0].type === "footer";
    return { say: `Changed the ${what} to “${words}”.`, site: withProps(at[0].id, { [at[1]]: plain ? words : sanitizeRich(words) }), show: at[0].id };
  }

  if ((m = text.match(RULES.ink))) {
    const what = m[1].toLowerCase();
    const block = /headline|main title|subtitle/.test(what) ? blocks.find((b) => b.type === "hero") : find(what.replace(/s$/, ""));
    if (!block) return missing(what);
    const key = what === "subtitle" ? "subheading" : block.type === "hero" ? "heading" : "text";
    const colour = m[2].toLowerCase() === "white" ? "#ffffff" : hexOf(m[2], COLOURS);
    // One colour for the lot, so any it had before comes off first.
    const words = String(block.props[key] ?? "").replace(/<\/?span[^>]*>/gi, "");
    if (words.includes("\n") || /<(?:p|div|br)\b/i.test(words)) return null;
    return { say: `The ${what} is ${m[2].toLowerCase()} now.`, site: withProps(block.id, { [key]: sanitizeRich(`<span style="color:${colour}">${words}</span>`) }), show: block.id };
  }

  if ((m = text.match(RULES.dark))) {
    return { say: "Lights off. Dark background, light words.", site: withTheme(DARK) };
  }
  if ((m = text.match(RULES.light))) return { say: "Back to a light page.", site: withTheme(LIGHT) };
  if ((m = text.match(RULES.paper))) {
    const word = m[1] ?? m[2];
    const bg = hexOf(word, PAPER);
    const flips = isDark(bg) !== isDark(site.theme.bg.startsWith("#") && site.theme.bg.length === 7 ? site.theme.bg : "#ffffff");
    const ink = isDark(bg) ? DARK : LIGHT;
    return { say: `The background is ${word} now.`, site: withTheme({ bg, ...(flips ? { text: ink.text, muted: ink.muted } : {}) }) };
  }
  if ((m = text.match(RULES.colour))) {
    return { say: `The main colour is ${m[1].toLowerCase()} now. Buttons, links and tints follow it.`, site: withTheme({ accent: hexOf(m[1], COLOURS) }) };
  }
  if ((m = text.match(RULES.mood))) {
    const calm = /calm|soft|quiet|gentl/i.test(m[1]);
    const list = (calm ? CALM : BOLD).filter((c) => c !== site.theme.accent);
    return { say: calm ? "Something calmer. Ask again for another." : "How's this one? Ask again for another.", site: withTheme({ accent: list[Math.abs(Math.floor(n)) % list.length] }) };
  }
  if ((m = text.match(RULES.font))) {
    const word = m[1].toLowerCase();
    const styles: Record<string, string> = { "sans-serif": "system", typewriter: "courier", handwritten: "brush", handwriting: "brush", elegant: "garamond", classic: "palatino", modern: "futura", playful: "rounded", fun: "rounded", "bold and loud": "impact" };
    const font = FONT_OPTIONS.find((o) => o.label.toLowerCase() === word || o.value === word)?.value ?? styles[word];
    const label = FONT_OPTIONS.find((o) => o.value === font)!.label;
    // Handwriting and Impact are for shouting a few words, not for reading.
    const headings = /heading|title|headline/i.test(text) || font === "brush" || font === "impact";
    return headings
      ? { say: `Headings are in ${label} now.`, site: withTheme({ headingFont: font }) }
      : { say: `Everything's in ${label} now.`, site: withTheme({ font, headingFont: "" }) };
  }
  if ((m = text.match(RULES.corners))) {
    const round = /round|soft/i.test(m[1]);
    const radius = round ? Math.min(28, Math.max(16, site.theme.radius + 8)) : 0;
    return { say: round ? "Rounder corners." : "Square corners.", site: withTheme({ radius }) };
  }
  if ((m = text.match(RULES.space))) {
    const more = /more|extra|room|air|spac/i.test(m[1] ?? m[2]);
    return { say: more ? "Gave everything more room." : "Pulled everything closer together.", site: withTheme({ spacing: Math.max(8, Math.min(80, site.theme.spacing + (more ? 12 : -10))) }) };
  }
  if ((m = text.match(RULES.wide))) {
    const wider = /wider/i.test(m[1]);
    return { say: wider ? "Wider." : "Narrower.", site: withTheme({ maxWidth: Math.max(520, Math.min(1100, site.theme.maxWidth + (wider ? 140 : -120))) }) };
  }

  if ((m = text.match(RULES.hero))) {
    const hero = blocks.find((b) => b.type === "hero");
    if (!hero) return missing("hero");
    const w = m[1].toLowerCase();
    const props = /gradient/.test(w) ? { style: "gradient" } : /plain/.test(w) ? { style: "plain" } : /tint/.test(w) ? { style: "tint" }
      : { height: /screen/.test(w) ? "screen" : /tall/.test(w) ? "tall" : /shorter|compact/.test(w) ? "compact" : "normal" };
    return { say: "Changed the top section.", site: withProps(hero.id, props), show: hero.id };
  }

  if ((m = text.match(RULES.columns))) {
    const columns = { one: "1", two: "2", three: "3", four: "4" }[m[1].toLowerCase()] ?? m[1];
    const wantsPictures = /gallery|picture|photo/i.test(text);
    const grid = (picked && ["features", "gallery"].includes(picked.type) ? picked : undefined)
      ?? blocks.find((b) => b.type === (wantsPictures ? "gallery" : "features"))
      ?? blocks.find((b) => b.type === "gallery");
    if (!grid) return missing("card grid");
    if (grid.type === "gallery" && columns === "1") return { say: "A gallery needs at least two in a row. For one big picture, use an image." };
    return { say: `${columns} in a row now.`, site: withProps(grid.id, { columns }), show: grid.id };
  }

  if ((m = text.match(RULES.size))) {
    const headline = /headline|main title|hero title/i.test(m[1]);
    const block = headline ? blocks.find((b) => b.type === "hero") : find(m[1]);
    if (!block) return missing(m[1]);
    const up = /bigger|larger|huge/i.test(m[2]);
    if (block.type === "button") {
      const sizes = ["small", "medium", "large"];
      const size = sizes[Math.max(0, Math.min(2, sizes.indexOf(String(block.props.size)) + (up ? 1 : -1)))];
      return { say: up ? "Bigger button." : "Smaller button.", site: withProps(block.id, { size }), show: block.id };
    }
    if (block.type === "image") {
      const width = Math.max(30, Math.min(100, Number(block.props.width) + (up ? 20 : -25)));
      return { say: up ? "Bigger picture." : "Smaller picture.", site: withProps(block.id, { width }), show: block.id };
    }
    const usual: Partial<Record<BlockType, number>> = { hero: 48, heading: 28, text: 17 };
    const now = Number(block.props.size) || usual[block.type];
    if (!now) return null;
    const by = /huge|tiny/i.test(m[2]) ? 1.6 : 1.25;
    return { say: up ? "Bigger." : "Smaller.", site: withProps(block.id, { size: Math.round(up ? now * by : now / by) }), show: block.id };
  }

  if ((m = text.match(RULES.align)) && (m[2] || /^cent/i.test(text))) {
    const align = /left/i.test(m[2] ?? "") ? "left" : /right/i.test(m[2] ?? "") ? "right" : "center";
    const said = align === "center" ? "in the middle" : `on the ${align}`;
    const ref = m[1] ?? "it";
    const everything = /^(?:everything|all)$/i.test(ref) || (/^it$/i.test(ref) && !picked);
    if (everything) {
      return { say: `Everything's ${said} now.`, site: withBlocks(blocks.map((b) => ("align" in b.props ? { ...b, props: { ...b.props, align } } : b))) };
    }
    const block = /headline/i.test(ref) ? blocks.find((b) => b.type === "hero") : find(ref);
    if (!block) return missing(ref);
    if (!("align" in BLOCKS[block.type].defaults())) return { say: `A ${nameOf(block)} always fills its row, so there's nothing to line up.` };
    return { say: `Put the ${nameOf(block)} ${said}.`, site: withProps(block.id, { align }), show: block.id };
  }

  if ((m = text.match(RULES.another))) {
    if (canAsk) return null;
    const what = m[1].toLowerCase();
    const type: BlockType = /headline|main title|subtitle/.test(what) ? "hero" : what === "cards" ? "features" : what === "questions" ? "faq" : "text";
    const block = picked?.type === type ? picked : blocks.find((b) => b.type === type);
    if (!block) return missing(what);
    const keys = type === "hero" ? [what === "subtitle" ? "subheading" : "heading"] : type === "text" ? ["text"] : ["title", "items"];
    // Not the words that are already there, or it looks like nothing happened.
    const fresh = [0, 1, 2]
      .map((i) => writeProps(type, brief, n + i))
      .find((p) => richToText(JSON.stringify(p[keys[0]])) !== richToText(JSON.stringify(block.props[keys[0]])));
    if (!fresh) return { say: "That's my best one already. Tell me what you'd like it to say and I'll put it in." };
    return { say: "Here's another go. Ask again if it isn't right.", site: withProps(block.id, Object.fromEntries(keys.map((k) => [k, fresh[k]]))), show: block.id };
  }

  if ((m = text.match(RULES.add))) {
    const [, word, topic, edge, side, ref] = m;
    if (/hours/i.test(word)) {
      const hours = writeTopic("opening hours", brief, n)!;
      return { say: `Added ${hours.name}. ${hours.note}`, site: insert(hours.blocks, slot("prices")), show: hours.blocks[0].id };
    }
    const type = typeOf(word);
    if (!type) return null;
    const wordy = ["hero", "heading", "text", "features", "prices", "faq"].includes(type);
    if (topic) {
      const known = writeTopic(topic, brief, n);
      if (known) return { say: [`Added ${known.name}.`, known.note].filter(Boolean).join(" "), site: insert(known.blocks, slot("text")), show: known.blocks[0].id };
      if (wordy && canAsk) return null;
    }
    if ((type === "form" || type === "footer" || type === "hero") && blocks.some((b) => b.type === type)) {
      const there = blocks.find((b) => b.type === type)!;
      return { say: `There's already a ${nameOf(there)} on this page, so I left it alone.`, show: there.id };
    }
    const about = topic && readBrief(topic).subject.id !== "anything" ? { ...readBrief(topic), name: brief.name } : brief;
    const fresh = writeBlock(type, about, n);
    if (type === "heading" && topic) fresh.props.text = sanitizeRich(topic.charAt(0).toUpperCase() + topic.slice(1));
    if (/divider|line/i.test(word)) fresh.props.line = "full";
    let at = slot(type);
    if (edge) at = /top|start|begin/i.test(edge) ? 0 : aboveFooter(blocks);
    if (side) {
      const other = find(ref);
      if (!other) return missing(ref);
      at = blocks.indexOf(other) + (/below|under|after/i.test(side) ? 1 : 0);
    }
    const notes: Partial<Record<BlockType, string>> = {
      prices: "The names and prices are examples, so put yours in.",
      faq: "Check the answers are true for you.",
      image: "It's a stand-in photo. Drop yours onto the page.",
      gallery: "Those are stand-in photos. Swap in yours from the Block tab.",
      review: "People press a star right on the page, and write their email. It works once the site is published, and turns up under Messages if you sign in. The average shows on the page, and so do comments you pick in Messages. For Google or Tripadvisor as well, add a place in the Block tab and paste its address.",
      video: "Paste its address in the Block tab.",
      form: "Messages reach you once you're signed in and the site is published.",
    };
    return {
      say: [`Added ${/^(?:prices|faq|text|features)$/.test(type) ? { prices: "a price list", faq: "some questions", text: "some text", features: "a row of cards" }[type as "prices"] : `${/^[aeiou]/.test(nameOf(fresh)) ? "an" : "a"} ${nameOf(fresh)}`}.`, notes[type]].filter(Boolean).join(" "),
      site: insert([fresh], at),
      show: fresh.id,
    };
  }

  if ((m = text.match(RULES.about))) {
    const topic = m[1] ?? m[2];
    const known = writeTopic(topic, brief, n);
    if (known) return { say: [`Added ${known.name}.`, known.note].filter(Boolean).join(" "), site: insert(known.blocks, slot("text")), show: known.blocks[0].id };
    return null;
  }

  if ((m = text.match(RULES.rename))) {
    const name = (m[1] ?? m[2]).trim().slice(0, 120);
    // "Film Club and make everything yellow" is a name and then something else.
    if (/\s(?:and|then|but)\s+(?:make|add|change|put|remove|delete|move|give|get|turn|can|also)\b/i.test(name)) return null;
    return { say: `It's called ${name} now.`, site: { ...site, title: name } };
  }

  return null;
}

/** "a menu and a contact form" → two pieces, the second borrowing the first one's verb. */
function pieces(text: string): string[] {
  const parts = text
    .split(/\s*(?:[;\n]|[.!]\s|,\s*(?:and\s+|then\s+|also\s+)*|\s(?:and then|and also|then|and|plus)\s)\s*/i)
    .map(tidy)
    .filter(Boolean);
  let verb = "";
  return parts.map((part) => {
    const own = part.match(/^(?:add|put|insert|remove|delete|include|create|make|move)\b/i)?.[0];
    if (own) verb = own;
    else if (verb && /^(?:a|an|some|the|another)\s/i.test(part)) return `${verb} ${part}`;
    return part;
  });
}

/** A whole new look, chosen to go together. The words and the blocks stay as they are. */
const STYLES: Record<string, { say: string; theme: Partial<Theme>; hero: Record<string, unknown>; cards: string }> = {
  elegant: { say: "Made it more elegant: quiet colours, a classic heading font and plenty of room.", theme: { accent: "#8a6a3b", bg: "#fbf9f5", text: "#231f1a", muted: "#7b7266", font: "garamond", headingFont: "garamond", radius: 2, spacing: 44, maxWidth: 900 }, hero: { style: "plain", height: "tall", align: "center", buttonShape: "square", buttonVariant: "outline" }, cards: "plain" },
  bold: { say: "Made it bold: dark, bright accents and big loud headings.", theme: { accent: "#7c3aed", ...DARK, font: "system", headingFont: "impact", radius: 6, spacing: 34 }, hero: { style: "gradient", height: "tall", align: "left", buttonShape: "square" }, cards: "outline" },
  fun: { say: "Made it more fun: a cheerful colour, round corners and a friendly font.", theme: { accent: "#db2777", bg: "#fffbf5", text: "#2b1b33", muted: "#7a6a80", font: "rounded", headingFont: "", radius: 26, spacing: 32 }, hero: { style: "gradient", height: "tall", align: "center", buttonShape: "pill" }, cards: "shadow" },
  professional: { say: "Made it look more professional: a steady blue, clean type and tidy cards.", theme: { accent: "#1e4e8c", ...LIGHT, font: "system", headingFont: "", radius: 6, spacing: 32, maxWidth: 940 }, hero: { style: "tint", height: "normal", align: "left", buttonShape: "rounded" }, cards: "outline" },
  cosy: { say: "Made it warmer: cream background, earthy colour and softer corners.", theme: { accent: "#a8512b", bg: "#fbf5ea", text: "#2f2218", muted: "#7d6b5a", font: "serif", headingFont: "palatino", radius: 14, spacing: 32 }, hero: { style: "tint", height: "tall", align: "center", buttonShape: "pill" }, cards: "filled" },
  retro: { say: "Gave it a retro look.", theme: { accent: "#c2410c", bg: "#fdf0d5", text: "#2d1e12", muted: "#7a5f45", font: "courier", headingFont: "impact", radius: 0, spacing: 28 }, hero: { style: "tint", height: "tall", align: "center", buttonShape: "square" }, cards: "outline" },
  modern: { say: "Made it cleaner and more modern: more room, fewer colours, simple shapes.", theme: { accent: "#111827", ...LIGHT, font: "system", headingFont: "futura", radius: 10, spacing: 44, maxWidth: 960 }, hero: { style: "plain", height: "tall", align: "left", buttonShape: "pill" }, cards: "plain" },
};
/** For "it's boring", which says what's wrong and not what would be right. */
const FRESH = ["fun", "bold", "modern", "cosy", "elegant"];

/** "family run; three generations" → "Family run. Three generations." */
const sentences = (facts: string) =>
  facts
    .split(/\s*;\s*/)
    .filter(Boolean)
    .map((f) => `${f.charAt(0).toUpperCase()}${f.slice(1)}`.replace(/[.!?]*$/, "."))
    .join(" ");

/** Carry out one thing that was heard. */
function act(asked: Asked, todo: Act, brief: Brief): Step | null {
  if (typeof todo === "string") return step({ ...asked, canAsk: false }, todo, brief);
  const { site, pageId, n } = asked;
  const blocks = site.pages.find((p) => p.id === pageId)?.blocks ?? [];
  const withBlocks = (next: Block[]): Site =>
    keepFootersLast({ ...site, pages: site.pages.map((p) => (p.id === pageId ? { ...p, blocks: next } : p)) });
  const withProps = (id: string, props: Record<string, unknown>) =>
    withBlocks(blocks.map((b) => (b.id === id ? { ...b, props: { ...b.props, ...props } } : b)));
  const block = "id" in todo ? blocks.find((b) => b.id === todo.id) : undefined;

  switch (todo.do) {
    case "say":
      return { say: todo.say, show: todo.show };
    case "restyle": {
      const names = todo.style === "any" ? FRESH.filter((name) => STYLES[name].theme.accent !== site.theme.accent) : [todo.style];
      const style = STYLES[names[Math.abs(Math.floor(n)) % names.length]];
      const next = withBlocks(
        blocks.map((b) =>
          b.type === "hero" ? { ...b, props: { ...b.props, ...style.hero } } : b.type === "features" ? { ...b, props: { ...b.props, cardStyle: style.cards } } : b
        )
      );
      return { say: todo.style === "any" ? `${style.say} Not your thing? Ask again for another.` : style.say, site: { ...next, theme: { ...site.theme, ...style.theme } } };
    }
    case "swap": {
      const a = blocks.findIndex((b) => b.id === todo.a);
      const b = blocks.findIndex((x) => x.id === todo.b);
      if (a < 0 || b < 0) return null;
      const next = [...blocks];
      [next[a], next[b]] = [next[b], next[a]];
      return { say: `Swapped the ${BLOCKS[blocks[a].type].name.toLowerCase()} and the ${BLOCKS[blocks[b].type].name.toLowerCase()}.`, site: withBlocks(next), show: todo.a };
    }
    case "words": {
      if (!block) return null;
      const rich = BLOCKS[block.type].fields.some((f) => f.key === todo.key && f.type === "rich");
      return {
        say: todo.key === "buttonSize" ? "Changed the size of the button." : todo.words ? `It says “${todo.words}” now.` : `Took out the ${{ buttonText: "button", subheading: "line under the headline", heading: "headline" }[todo.key] ?? "words"}.`,
        site: withProps(block.id, { [todo.key]: rich ? sanitizeRich(todo.words) : todo.words }),
        show: block.id,
      };
    }
    case "put": {
      const fresh = writeBlock(todo.kind, brief, n);
      fresh.props.text = sanitizeRich(todo.words);
      const by = blocks.findIndex((b) => b.id === todo.by);
      const at = by === -1 ? aboveFooter(blocks) : by + (todo.after ? 1 : 0);
      return { say: todo.kind === "button" ? `Added a button that says “${todo.words}”. Click it to choose where it goes.` : `Added “${todo.words}”.`, site: withBlocks([...blocks.slice(0, at), fresh, ...blocks.slice(at)]), show: fresh.id };
    }
    case "replace": {
      if (!block) return null;
      const find = new RegExp(todo.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      // Only words people read. Swapping "left" for "right" mustn't touch the layout.
      const swap = (value: unknown, key: string): unknown =>
        typeof value === "string"
          ? /^(?:heading|subheading|text|title|body|name|detail|price|question|caption|label|buttonText)$/.test(key) ? value.replace(find, () => sanitizeRich(todo.to)) : value
          : Array.isArray(value)
            ? value.map((v) => swap(v, key))
            : value && typeof value === "object"
              ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, k)]))
              : value;
      return { say: `Changed “${todo.from}” to “${todo.to}”.`, site: withProps(block.id, swap(block.props, "") as Record<string, unknown>), show: block.id };
    }
    case "about": {
      const heading = writeBlock("heading", brief, n);
      const body = writeBlock("text", brief, n);
      heading.props.text = sanitizeRich(todo.topic.charAt(0).toUpperCase() + todo.topic.slice(1));
      const facts = sentences(todo.facts);
      body.props.text = sanitizeRich(facts || `A sentence or two about ${todo.topic} goes here.`);
      const at = blocks.findIndex((b) => b.type === "form" || b.type === "footer");
      const end = at === -1 ? blocks.length : at;
      return {
        say: facts ? "Added a part about that, in your own words." : "I made a place for it, but you know that story and I don't. Click the words to write it, or tell me: “a bit about our dog Rex, he sleeps by the fire”.",
        site: withBlocks([...blocks.slice(0, end), heading, body, ...blocks.slice(end)]),
        show: heading.id,
      };
    }
    case "contrast": {
      const ink = isDark(/^#[0-9a-f]{6}$/i.test(site.theme.bg) ? site.theme.bg : "#ffffff") ? DARK : LIGHT;
      return { say: "Made the words stand out from the background.", site: { ...site, theme: { ...site.theme, text: ink.text, muted: ink.muted } } };
    }
    case "write": {
      // Their own facts first, as sentences. Those are the part nobody else could write.
      const facts = sentences(todo.from);
      const words = sanitizeRich([facts, richToText(writeProps("text", { ...brief, said: [] }, n).text as string)].filter(Boolean).join("\n\n"));
      const say = facts ? "Wrote it around what you told me. Read it through, and change anything that isn't you." : "Here's a start. Tell me a few facts, like “write about us: family run, three generations”, and I'll put them in.";
      if (block) return { say, site: withProps(block.id, { text: words }), show: block.id };
      const fresh = writeBlock("text", brief, n);
      fresh.props.text = words;
      return { say, site: withBlocks([...blocks.slice(0, aboveFooter(blocks)), fresh, ...blocks.slice(aboveFooter(blocks))]), show: fresh.id };
    }
    case "length": {
      if (!block) return null;
      if (todo.longer) {
        const more = String(writeProps("text", { ...brief, said: [] }, n).text);
        return { say: "Added a bit more. Change whatever doesn't fit.", site: withProps(block.id, { text: `${String(block.props.text)}\n\n${more}` }), show: block.id };
      }
      const key = block.type === "hero" ? "heading" : "text";
      const now = String(block.props[key] ?? "");
      const plain = richToText(now).trim();
      const short =
        block.type === "hero"
          ? plain.split(/\s*[,:;–—]\s*|\s+(?:and|with|for)\s+/)[0]
          : // Half the sentences, from the front: people put the point first.
            (() => {
              const all = plain.match(/[^.!?]+[.!?]+/g) ?? [];
              return all.slice(0, Math.ceil(all.length / 2)).join("").trim();
            })();
      if (!short || short === plain) return { say: "That's about as short as I can make it without losing the point. Click it to trim it yourself.", show: block.id };
      return { say: "Cut it down. Undo brings the rest back.", site: withProps(block.id, { [key]: sanitizeRich(short) }), show: block.id };
    }
    case "reading": {
      const usual: Partial<Record<BlockType, number>> = { hero: 48, heading: 28, text: 17 };
      const next = blocks.map((b) => {
        const size = Number(b.props.size) || usual[b.type];
        if (!usual[b.type] || !size || (todo.bigger && b.type === "hero")) return b;
        return { ...b, props: { ...b.props, size: Math.round(size * (todo.bigger ? 1.2 : 0.83)) } };
      });
      return { say: todo.bigger ? "Made the writing bigger." : "Made the writing smaller.", site: withBlocks(next) };
    }
    case "reach": {
      const foot = blocks.find((b) => b.type === "footer");
      const links = [
        ...(todo.phone ? [{ label: todo.phone, href: `tel:${todo.phone.replace(/[^\d+]/g, "")}` }] : []),
        ...(todo.email ? [{ label: todo.email, href: `mailto:${todo.email}` }] : []),
      ];
      const kinds = links.map((l) => l.href.slice(0, 4));
      const say = `Put ${links.map((l) => l.label).join(" and ")} at the bottom. ${todo.phone ? "Tapping it on a phone rings you." : "Pressing it starts an email to you."}`;
      if (foot) {
        const kept = (Array.isArray(foot.props.links) ? (foot.props.links as { label: string; href: string }[]) : []).filter((l) => !kinds.includes(String(l?.href).slice(0, 4)));
        return { say, site: withProps(foot.id, { links: [...links, ...kept] }), show: foot.id };
      }
      const fresh = writeBlock("footer", brief, n);
      fresh.props.links = links;
      return { say, site: withBlocks([...blocks, fresh]), show: fresh.id };
    }
  }
}

/** Short and friendly, with nothing in it to do. */
const CHATTY = /^(?:(?:hi+|hey+|hello+|yo+|hiya|alright|oi|sup|cheers|thanks?|thank you|ta|nice|great|cool|perfect|love(?:ly)?|brilliant|amazing|awesome|sick|wow|ok(?:ay)?|good|lol|haha+|legend|pal|mate|bro|bye|night|morning|afternoon|evening|you|there|anyone|this|is|its|it|looks?|that|thats|so|much|a|lot|actually|really|very|well|done|job|work|wicked|for|the|help|star|are|what|your|name|who|robot|real|person|how|doing|to|be|honest|fab|spot|on|much|better|now|all|i|like|today|grand|ace|smashing|super|ideal|lush|class|fantastic|happy|with|beautiful|pretty|excellent|fine) ?)+$/;
const GREETS = /\b(?:hi+|hey+|hello+|yo+|hiya|alright|oi|sup|anyone there|you there|morning|afternoon|evening)\b/;
const PLEASED = /\b(?:cheers|thanks?|ta|nice|great|cool|perfect|love|lovely|brilliant|amazing|awesome|sick|wow|good|lol|haha+|legend|star|wicked|fab|spot on|well done|better|grand|ace|smashing|super|fantastic|beautiful|excellent|fine)\b/;

/** An answer that changes nothing: a chat, a question, or something the app can't do. */
function talk(said: string): string | null {
  const text = plainly(said).replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim();
  if (CHATTY.test(text)) {
    if (/\b(?:who|what) are you|your name|robot|real person\b/.test(text)) return `I'm Blocky. ${ABOUT_ME}`;
    if (PLEASED.test(text)) return "Happy to help. What's next?";
    if (GREETS.test(text)) return `Hi! ${ABOUT_ME}`;
  }
  if (/\b(?:real person|a robot|are you (?:real|human|ai|an ai|a bot|a person))\b/.test(text)) return `I'm not a person. I'm Blocky, a helper built into Sitebuilder. ${ABOUT_ME}`;
  if (/\bhelp\b/.test(text) && text.split(" ").length <= 6) return `Of course. ${ABOUT_ME}`;
  if (text.split(" ").length <= 9 && PLEASED.test(text.split(" ").slice(0, 2).join(" ")) && !/\b(?:make|look|want|can|could|should|but|font|colour|more|add|now (?:make|do|add))\b/.test(text)) return "Happy to help. What's next?";
  if (/^(?:(?:so|and|ok|but|wait|um+|hey|if|once|when)\b.* )?(?:how (?:do|can|does|would|much|many|long|to)|where (?:do|does|is my|are my|did|can i)|whats? (?:this|it|does|is|happens|do i)|why (?:is|does|wont|cant|did|do|has|isnt)|who (?:can|do|has|else)|is (?:this|it) (?:free|safe|saved|live|online|private|public|on)|do(?:es)? (?:i|my|it|this|you|people|anyone)|will (?:it|this|people|my|i|google)|can (?:i|my|other|people see|anyone|everyone|it)|did (?:it|you|that)|has it|am i|are my|when|what (?:did|do|does|happens|have)|where did)\b/.test(text) || /\bhow (?:do|can) (?:i|we)\b|\bwho (?:do|can) i\b|\bdo i (?:have|need) to\b|\bdoes (?:this|it|my)\b/.test(text)) {
    return KNOWS.find((k) => k.ask.test(text))?.say ?? null;
  }
  return null;
}

/** Better than saying it changed something when nothing on the page moved. */
const ALREADY = "It's already like that. Did you mean something else?";

/** Said when it's stuck, so there's always something to press. */
const TRY = ["Make it look nicer", "Add a contact form", "Write a better headline", "Pick a different colour"];

export function askBlocky(asked: Asked): Answer {
  // "Thanks!" is all politeness, and there has to be something left to answer.
  const text = tidy(asked.text) || asked.text.trim().replace(/[\s.!?]+$/, "");
  const brief = briefOf(asked.site);
  if (asked.lastText && /^(?:(?:and |do (?:it|that) |even |a bit |once |try |one )*(?:again|more|another(?: one)?|once more|keep going)|(?:a bit |even )more)$/i.test(text)) {
    return askBlocky({ ...asked, text: asked.lastText, lastText: null });
  }

  // Claude can write one from nothing, which is a different job from changing one.
  // It's only for a site with nothing to lose: one page, which Undo brings back, or all of them empty.
  const { pages } = asked.site;
  const wanted = asked.canAsk && (pages.length === 1 || pages.every((p) => !p.blocks.length)) && siteAsked(text);
  if (wanted) return { say: "", build: wanted, missed: [] };

  const paged = pageStep(asked, text);
  if (paged) return { ...paged, missed: [] };
  // The patterns below only know this page, and would do it to the wrong one.
  if (asked.canAsk) {
    const plain = text.replace(THIS_PAGE, "");
    const others = asked.site.pages.filter((p) => p.id !== asked.pageId).map((p) => `${p.name.toLowerCase()} page`);
    if (ABOUT_PAGES.test(plain) || others.some((name) => plain.toLowerCase().includes(name))) return { say: "", missed: [text] };
  }

  const once = step(asked, text, brief);
  if (once?.site && JSON.stringify(once.site) === JSON.stringify(asked.site)) return { say: ALREADY, show: once.show, missed: [] };
  if (once) return { ...once, missed: [] };

  const blocks = asked.site.pages.find((p) => p.id === asked.pageId)?.blocks ?? [];
  const page = {
    blocks,
    selected: blocks.find((b) => b.id === asked.selectedId) ?? null,
    last: blocks.find((b) => b.id === asked.lastId) ?? null,
  };
  /** Do them one after another, each on what the last one left. */
  const all = (todo: Act[]) => {
    let site = asked.site;
    let show: string | undefined;
    let find: PictureSearch | undefined;
    const said: string[] = [];
    const missed: Act[] = [];
    let already = false;
    todo.forEach((one, i) => {
      const did = act({ ...asked, site, n: asked.n + i }, one, brief);
      if (!did || did.undo) return missed.push(one);
      const same = did.site && JSON.stringify(did.site) === JSON.stringify(site);
      site = did.site && !same ? did.site : site;
      show = did.show ?? show;
      find = did.find ?? find;
      if (!same) said.push(did.say);
      else already = true;
    });
    return { say: said.filter(Boolean).join(" ") || (already ? ALREADY : ""), site: site === asked.site ? undefined : site, show, find, missed };
  };

  const parts = pieces(text);
  if (parts.length > 1) {
    const did = all(parts);
    if (did.missed.length === 0) return { ...did, missed: [] };
  }

  const heard = hear(asked.text, page);
  // Only here can an undo happen, so it's never worth sending to Claude.
  if (heard.undo) return { say: "Put back.", undo: true, missed: [] };
  // Everything past here is a good guess, and Claude doesn't have to guess.
  if (asked.canAsk) return { say: "", missed: [text] };

  const chat = talk(asked.text);
  if (chat) return { say: chat, missed: [] };

  // "A contact form and a map": one of those can be done, so do that one.
  const plain = plainly(asked.text);
  const beyond = (t: string) => CANNOT.find((k) => k.ask.test(t));
  const no = /\b(?:questions?|faq|ask(?:s|ing)?)\b/.test(plain) ? undefined : beyond(plain);
  if (no) {
    const able = plain.split(/\s*(?:[,.;]|\b(?:and also|and|but|also|plus)\b)\s*/).filter((t) => t && !beyond(t));
    const rest = able.length ? hear(able.join(", "), page) : null;
    const did = rest && all(rest.acts.filter((a) => typeof a === "string" || a.do !== "say"));
    return { say: did?.site ? `${did.say} ${no.say}` : no.say, site: did?.site, show: did?.show, missed: [] };
  }
  const did = all(heard.acts);
  if (did.say) return { ...did, missed: [] };
  return {
    say: heard.options ? "I'm not sure what you'd like there. Was it one of these?" : "I didn't quite get that. You can say it another way, or try one of these.",
    missed: [text],
    options: heard.options ?? TRY,
  };
}
