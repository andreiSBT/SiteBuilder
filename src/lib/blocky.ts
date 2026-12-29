import { BLOCKS, FONT_OPTIONS } from "./blocks";
import { ABOUT_ME, KNOWS } from "./blockyKnows";
import { briefOf, readBrief, writeBlock, writeProps, writeSite, writeTopic, type Brief } from "./blockyWrites";
import { richToText, sanitizeRich } from "./sanitize";
import { aboveFooter, keepFootersLast } from "./site";
import type { Block, BlockType, Site, Theme } from "./types";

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
  /** They asked for the last change back. */
  undo?: boolean;
  /** The bits it didn't follow. */
  missed: string[];
};

type Step = { say: string; site?: Site; show?: string; undo?: boolean };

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
  ["form", "contact forms?|contact sections?|contact us|contact|forms?"],
  ["gallery", "photo gallery|picture gallery|gallery|pictures|photos|images"],
  ["prices", "price lists?|prices|pricing|food menu|menu|drinks list|(?:opening |business )?hours"],
  ["faq", "f\\.?a\\.?q\\.?s?|questions(?: and answers| people ask)?|q ?& ?a"],
  ["features", "feature grid|features|feature cards|cards|grid"],
  ["hero", "hero|banner|top section|intro"],
  ["footer", "footer|small print"],
  ["video", "videos?|youtube video"],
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
const REF = `(?:it|this|that|(?:the |this |that |my )?selected(?: block| one)?|${THE}(?:first |last |second )?(?:${BLOCK})${PART}|this block|that block|this section)`;
const whole = (pattern: string) => new RegExp(`^(?:${pattern})$`, "i");

const RULES = {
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
  align: whole(`(?:cent(?:er|re)|align|put|move|make)(?: (everything|all|it|this|${THE}(?:headline|hero|${BLOCK})${PART}))?(?: (?:to|on|in))?(?: the)? ?(left|right|cent(?:er|re)d?|middle)?`),
  size: whole(`make (it|this|${THE}(?:headline|main title|hero title|${BLOCK}))(?: text)? (?:a bit |a little |much |even )?(bigger|larger|huge|smaller|tiny)`),
  hero: whole(`(?:make|give|turn|use|change)?(?: ?${THE}(?:hero|top|banner|top section|first section))(?: (?:a|to|to a|be|with a|have a|into a))? ?(taller|tall|full ?screen|fill the (?:whole )?screen|shorter|compact|normal|gradient|plain|tint(?:ed)?)(?: (?:background|height))?`),
  columns: whole(`(?:make|put|show|set|use)?(?: ?${THE}(?:cards|features|feature grid|gallery|pictures|photos))?(?: (?:in|into|to|as|have|with))? ?(one|two|three|four|1|2|3|4) (?:columns?|per row|in a row|across|next to each other)`),
  // "call it", never just "call": "call us on 0123" is not a name for the site.
  rename: whole("(?:call|name|rename) (?:it|this|the (?:site|website)|my (?:site|website))(?: to)? [\"“']?(.+?)[\"”']?|(?:change|set) (?:the |my )?(?:site|website)(?:'s)? (?:name|title) to [\"“']?(.+?)[\"”']?"),
  ink: whole(`(?:make|turn|colou?r|paint|change|set) ${THE}(headline|main title|subtitle|headings?|text|title)(?: colou?r)?(?: (?:to|into|in|be))? (${COLOUR}|white)`),
  words: whole(`(?:change|set|make|turn) ${THE}(headline|main title|subtitle|heading|button(?: text)?|footer|text)(?: (?:to|say|to say|into|read))* [\"“'](.+)[\"”']|(?:change|set) ${THE}(headline|main title|subtitle|button text|footer) to (.+)`),
  another: whole(`(?:re-?write|re-?word|re-?do|improve|change|try another|write|give me (?:a |an )?(?:new|another|different)|another|new|write (?:a )?(?:new|better|another)) ?(?:me )?(?:a )?(?:new |better |another )?${THE}(headline|main title|subtitle|text|words|paragraph|writing|cards|questions)`),
  page: /^(?:make|build|create|write|design)(?: me)? (?:a |an |the |my |this |whole |new )*(?:site|website|web ?page|page|homepage) (?:for|about|of) .+/i,
};

const PLEASE = /^(?:(?:please|hey|hi|ok|okay|now|just|also|then|and|so|blocky|can you|could you|would you|will you|can we|let's|i want you to|i'd like you to|i would like you to)[\s,]+)+/i;

const tidy = (s: string) =>
  s.replace(/\s+/g, " ").trim().replace(PLEASE, "").replace(/[\s,]*(?:please|thanks|thank you|now)?[\s.!?]*$/i, "").trim();

const isQuestion = (s: string) => /^(?:how|where|what|why|when|who|which|can i|do i|does|is |are |should|will )/i.test(s);

function hexOf(word: string, from: Record<string, string>): string {
  const w = word.toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(w)) return `#${[...w.slice(1)].map((c) => c + c).join("")}`;
  return w.startsWith("#") ? w : from[w];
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
  const picked = blocks.find((b) => b.id === selectedId);
  const nameOf = (b: Block) => BLOCKS[b.type]?.name.toLowerCase() ?? "block";

  const find = (ref: string): Block | undefined => {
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
  if (isQuestion(text)) {
    const known = KNOWS.find((k) => k.ask.test(text));
    return known ? { say: known.say } : null;
  }

  if (RULES.page.test(text)) {
    if (blocks.length > 0) {
      return canAsk ? null : { say: "This page already has things on it, and I don't want to write over them. Add an empty page, or start from the home page, and ask me there." };
    }
    if (canAsk) return null;
    const written = writeSite(text, n);
    const next = withBlocks(written.pages[0].blocks);
    const untitled = /^(?:my new site|untitled)?$/i.test(site.title.trim());
    return {
      say: "Here's a first go. I guessed the details, so read it through and change whatever isn't right.",
      site: { ...next, title: untitled ? written.title : site.title, theme: { ...site.theme, ...(site.pages.length === 1 ? written.theme : {}) } },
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

export function askBlocky(asked: Asked): Answer {
  // "Thanks!" is all politeness, and there has to be something left to answer.
  const text = tidy(asked.text) || asked.text.trim().replace(/[\s.!?]+$/, "");
  const brief = briefOf(asked.site);
  const once = step(asked, text, brief);
  if (once) return { ...once, missed: [] };

  const parts = pieces(text);
  if (parts.length < 2) return { say: "", missed: [text] };
  let site = asked.site;
  let show: string | undefined;
  const said: string[] = [];
  const missed: string[] = [];
  parts.forEach((part, i) => {
    const did = step({ ...asked, site, n: asked.n + i }, part, brief);
    if (!did || did.undo) return missed.push(part);
    site = did.site ?? site;
    show = did.show ?? show;
    said.push(did.say);
  });
  return { say: said.join(" "), site: site === asked.site ? undefined : site, show, missed };
}
