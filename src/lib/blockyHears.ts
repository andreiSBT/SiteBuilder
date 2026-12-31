import { richToText } from "./sanitize";
import type { Block, BlockType } from "./types";

/**
 * Working out what somebody meant from how they really say it.
 *
 * People don't type commands. They type "its too crowded i cant breathe", or
 * "take that photo off i hate it", with no apostrophes. The patterns in
 * `blocky.ts` got 6 of 80 messages like that. So this one listens for clues
 * instead: something to do, a part of the page, and how they feel about it.
 *
 * It turns what it hears into the plain requests that `blocky.ts` already knows
 * how to carry out. It only runs when there's no Claude to ask, because clues
 * can mislead; everything it does comes with Undo, and says what was done.
 */
export type Act =
  | string
  | { do: "restyle"; style: string }
  | { do: "swap"; a: string; b: string }
  | { do: "words"; id: string; key: string; words: string }
  | { do: "replace"; id: string; from: string; to: string }
  | { do: "about"; topic: string; facts: string }
  | { do: "contrast" }
  | { do: "put"; kind: "heading" | "text" | "button"; words: string; by?: string; after: boolean }
  | { do: "write"; id: string | null; from: string }
  | { do: "length"; id: string; longer: boolean }
  | { do: "reading"; bigger: boolean }
  | { do: "reach"; phone?: string; email?: string }
  | { do: "say"; say: string; show?: string };

export type Heard = { acts: Act[]; undo?: boolean; options?: string[] };

/** Said without apostrophes, in slang, or in a hurry. */
const SHORT: Record<string, string> = {
  u: "you", ur: "your", r: "are", pls: "please", plz: "please", ppl: "people", thx: "thanks", ty: "thanks",
  pic: "picture", pics: "pictures", photo: "picture", photos: "pictures", image: "picture", images: "pictures",
  foto: "picture", fotos: "pictures", photograph: "picture", photographs: "pictures", pix: "pictures",
  color: "colour", colors: "colours", gray: "grey", center: "middle", centre: "middle", centred: "middle",
  centered: "middle", vid: "video", vids: "video", clip: "video", wanna: "want", gonna: "going to",
  gimme: "give", abit: "a bit", bg: "background", txt: "text", msg: "message", msgs: "messages",
  sth: "something", smth: "something", summat: "something", bc: "because", cuz: "because", cos: "because",
  tho: "though", em: "them", soo: "so", kinda: "a bit", rn: "now", ya: "you", yh: "yes", dunno: "dont know", para: "paragraph", btn: "button",
};

/** Words worth recognising through a spelling mistake. */
const VOCAB = (
  "add remove delete move background button picture pictures gallery headline title subtitle paragraph writing text " +
  "colour colours colourful green yellow orange purple brown white black cream font fonts letters corners rounded " +
  "spacing space crowded squashed narrow wider narrower stretched bigger smaller contact message messages questions " +
  "opening hours prices menu footer video review reviews translate publish download domain boring professional modern " +
  "elegant middle bottom section something somewhere business restaurant undo different better nicer paragraph bookings"
).split(" ");
const KNOWN = new Set([...VOCAB, ..."them then that this they there their here have what when want will with where were wont were your from more most some same come home rows card cards page pages site website words order orders link links list line lines form forms front phone email address music shop shopping food dish dishes table tables book books booking team staff people person about story story's under above below after before over first last left right side sides high higher lower long longer short shorter loud quiet soft softer calm calmer bright brighter light lighter dark darker shade rest test best next text take make made like look looks bits bit part parts change changed square squares round rounder pointy sharp plain title titles letter less lots tiny huge massive small large size sized near line white while write writes wrote spice space place places spare share free three tree green greet great grey blue black block blocks blank back pack bold cold gold old new menu mean men house hour hours our ours open opens closed close clothes".split(" ")]);

/** Letters added, dropped, changed or swapped to get from one word to the other. */
function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function spell(word: string): string {
  if (word.length < 5 || KNOWN.has(word) || !/^[a-z]+$/.test(word)) return word;
  const close = VOCAB.find((v) => v[0] === word[0] && Math.abs(v.length - word.length) <= 2 && slips(word, v) <= (word.length > 7 ? 2 : 1));
  // "Gardens" isn't a slip for anything, it's a plural.
  // Nor is "deleted" a slip for "delete": that reading once took away a gallery
  // from somebody saying they'd lost theirs.
  const ending = close && (word.startsWith(close.slice(0, -1)) || close.startsWith(word)) && Math.abs(word.length - close.length) > 0;
  return close && !ending ? close : word;
}

/** Lower case, no apostrophes, slang spelled out, slips put right. */
export function plainly(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’'‘`]/g, "")
    .replace(/([^elso])\1{2,}/g, "$1")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/[a-z]+/g, (w) => spell(Object.hasOwn(SHORT, w) ? SHORT[w] : w))
    .replace(/\s+/g, " ")
    // However strongly it's put, it comes to the same: there's too much of it.
    .replace(/\b(is|its|are|theyre|thats|looks?|feels?|everythings) (?:just )?(?:so|really|very|way too|far too|well|proper|super|a bit(?: too)?|a little(?: too)?|quite) (?=(?:wide|narrow|thin|small|tiny|big|large|huge|dark|bright|white|black|long|wordy|busy|close|tight|loud)\b)/g, "$1 too ")
    .trim();
}

/** What parts of a page get called. The first that fits wins, so the exact ones come first. */
const PARTS: [part: string, match: RegExp][] = [
  ["subtitle", /\b(?:subtitle|tag ?line|slogan|(?:little |small |tiny )?(?:line|bit|words?|text|writing|sentence) (?:under|below|underneath) (?:the |that )?(?:\w+ )?(?:title|headline|name|heading))\b/],
  ["footer", /\b(?:footer|copyright|small print|(?:that |the )?(?:very )?bottom (?:bit|part|section|line|thing|bar)|(?:bar|thing|bit|stuff) (?:right )?at the (?:very )?bottom|the bottom(?= (?:should|says?|still|has|needs|is)\b))\b/],
  ["hero", /\b(?:hero|banner|header|(?:the |that )?(?:very )?top (?:bit|part|section|area|thing)|top of (?:the|my|our) (?:page|site|website)|first (?:bit|thing (?:you|people|they) see)|(?:massive|big|huge|giant) (?:picture|thing|box|block) at the top|the top$|^top$)\b/],
  ["headline", /\b(?:headline|(?:big|main|massive|top|huge) (?:title|words|writing|text|heading|letters)|title|name at the top|welcome (?:message|bit|text|words))\b/],
  ["heading", /\bheadings?\b/],
  ["hours", /\b(?:(?:opening|open|closing|business|our) (?:times?|hours)|hours|times (?:were|we are|we) open|when (?:were|we are|we) open|the times|timetable)\b/],
  ["faq", /\b(?:faqs?|q ?(?:and|&) ?a|(?:same|common|frequent\w*|silly|all the|3|three|few) (?:\w+ )?questions|questions?|asks? (?:\w+ ){0,4}(?:same|stuff|things|if|whether))\b/],
  ["review", /\b(?:reviews? us|rate (?:us|me|my \w+|the (?:site|website|page|place|shop))|ratings?|stars? (?:rating|people|to press)|leave (?:\w+ )?(?:a )?reviews?|ask(?:ing)? (?:\w+ ){0,3}for (?:\w+ )?reviews?|review (?:buttons?|links?)|(?:google|tripadvisor|trustpilot) reviews?)\b/],
  ["reviews", /\b(?:reviews?|testimonials?|(?:nice |lovely |good )?(?:things|stuff|what) (?:people|customers|guests) (?:say|said|have said|wrote))\b/],
  ["team", /\b(?:(?:the|our|my) (?:team|staff|crew|gang|chefs?|people who work)|who works|meet the|whos who)\b/],
  ["directions", /\b(?:directions|how to (?:get|find)|where (?:we|to find|you|are we)|find us|address|location|parking|park)\b/],
  ["form", /\b(?:contact|forms?|get in touch|get hold of|(?:message|email|write to|reach|text|ask|talk to|contact|book with) (?:us|me)|message box|bookings?|book a|reserv\w+|enquir\w+|inquir\w+|send (?:us|me)|sign ?up|leave (?:a|their) (?:message|number|details))\b/],
  ["prices", /\b(?:menus?|prices?|price ?list|what (?:it|things|stuff) costs?|how much (?:it|things|everything|stuff)|(?:list of |the |our |my )(?:dishes|drinks|meals|food|specials|services)|specials)\b/],
  ["video", /\b(?:videos?|tik ?toks?|youtube|reels?|film(?:ed)?|recorded)\b/],
  ["button", /\b(?:buttons?|(?:thing|something) (?:you|to|they|people) (?:press|click|tap))\b/],
  ["gallery", /\b(?:gallery|picture (?:grid|row|strip|wall|section|collage|album)|pictures|slideshow|album|carousel)\b/],
  ["image", /\b(?:picture|logo)\b/],
  ["cards", /\b(?:cards|reasons (?:why|to)|boxes|tiles|squares|little boxes)\b/],
  ["spacer", /\b(?:gaps?|divider|dividing line|empty (?:space|bit|gap)|blank (?:space|bit)|line between)\b/],
  ["about", /\b(?:about (?:us|me|bit|section|part|text)|our story|(?:the |our )story|who we are|our history|history)\b/],
  ["text", /\b(?:paragraphs?|writing|text|blurb|essay|description|wall of (?:text|words)|words|waffle|long bit)\b/],
];

const TYPE: Record<string, BlockType> = {
  footer: "footer", hero: "hero", faq: "faq", form: "form", prices: "prices", video: "video", button: "button", review: "review",
  gallery: "gallery", image: "image", cards: "features", spacer: "spacer", about: "text", text: "text", heading: "heading",
};

const DROP = /\b(?:delete|cut out|remove|get rid|take (?:\w+ ){0,6}(?:off|out|away|down)|bin|ditch|scrap|lose|dont (?:need|want|like)|do not (?:need|want)|hates?|drop (?!a\b|an\b|in\b|some\b)|kill|hide|chuck|pointless|useless|(?:shouldnt|doesnt need to) be (?:there|here)|no need for|why is there|(?:can|could) (?:\w+ ){1,5}(?:go|disappear)$|gone|without|not needed)\b/;
const NEW = /\b(?:add|put|stick|pop|need|want|wheres|where (?:is|are) (?:the|my|our)|theres no|there is no|there isnt|there arent|theres nowhere|nowhere|no way|we (?:dont|havent) (?:have|got)|isnt (?:a|any|anywhere|on)|have|include|give|show|somewhere|something|somehow|some way|a way|a place|a bit where|a thing where|missing|forgot|more|another|new|insert|chuck in|bung|drop (?:a|an|in|some)|throw in|get|should be able|let (?:people|them|customers)|so (?:people|they|customers) can|can (?:people|customers|they)|people (?:can|to)|ask the same|do (?:a|an|some)|make (?:a|an)|(?:can|could) (?:that|it|this|they) go (?:on|in)|create|would be (?:good|nice|great)|answer them)\b/;
const SHIFT = /\b(?:move|shift|swap|switch|higher|lower|up top|go (?:up|down|above|below|under|at|near|before|after|first|last)|(?:should|needs? to|has to|want|wants|better|can|could|to) (?:\w+ ){0,4}(?:be |go |come )?(?:at the (?:very )?(?:top|bottom|start|end)|above|below|under|before|first|last|nearer|near the|up top|up the top)|(?:put|stick|bring|get|have) (?:\w+ ){1,6}(?:at the (?:very )?(?:top|bottom|start|end)|first|last|up top|above|below|under|before|after|higher|lower|further (?:up|down))|(?:too|so) (?:far down|low down|high up|low)|scroll (?:\w+ ){0,5}(?:to (?:get|find|see|reach)|for)|the other way (?:round|around)|wrong (?:place|order|way|spot))\b/;
const WRITE = /\b(?:write|rewrite|reword|redo|come up with|think of|better words|new words|sounds? (?:\w+ ){0,2}(?:boring|bad|rubbish|weird|cheesy|robotic|like|wrong|posh|formal|stupid|silly|naff|lame|cringe|corny)|(?:cringe|cheesy|corny|lame|naff)|say something (?:\w+ )?(?:else|better|different|nicer)|something (?:better|catch\w+|punchier|snappier|different)|catchier|catchy|funnier|wittier|cleverer|sounds? \w+$|punchier|snappier|more exciting|doesnt sound|waffle|help me with)\b/;
const LONG = /\b(?:(?:too|so|really|very|way too|bit) (?:\w+ )?(?:long|wordy)|shorter|shorten|cut (?:\w+ ){0,3}(?:down|back)|trim|less (?:words|writing|text|waffle)|nobody (?:is |will |is going to )?(?:reads?|reading)|too much (?:text|writing|words|to read|reading)|wall of (?:text|words|writing)|(?:make|keep) (?:\w+ ){0,3}(?:short|brief|snappy)|waffle|essay|half as long)\b/;
const SHORTISH = /\b(?:longer|more (?:words|writing|text|detail|about)|too short|say more|expand|flesh out|bulk (?:it )?out)\b/;
const BIG = /\b(?:bigger|larger|too (?:small|tiny|little)|cant (?:read|see)|hard to (?:read|see)|squint\w*|tiny|enlarge|huge(?=$| please)|massive(?=$| please)|make (?:\w+ ){1,4}(?:big|huge|massive|giant)|barely (?:read|see)|glasses|stand out|(?:should|wants to|needs to) be big\w*)\b/;
const SMALL = /\b(?:smaller|too (?:big|large|huge|massive)|(?:is|are|s|its|everythings) (?:\w+ )?(?:huge|massive|enormous|giant|shouting)|shrink|shouting|shouty|make (?:\w+ ){1,4}(?:small|tiny|little)|less big|tone (?:\w+ )?down|takes? up (?:the whole|half|too|all|so))\b/;

const LOOKS: [style: string, match: RegExp][] = [
  ["elegant", /\b(?:posh\w*|expensive|class(?:y|ier)|elegant|fanc(?:y|ier)|luxur\w+|sophisticated|high ?end|fine dining|romantic|stylish|upmarket|premium|smart(?:er)?)\b/],
  ["bold", /\b(?:cool(?:er)?|gaming|gamer|edgy|epic|neon|sick|savage|futuristic|sci ?fi|hacker|cyber\w*|street|hype|badass|aesthetic|drip)\b/],
  ["fun", /\b(?:fun|playful|colourful|cute\w*|kids|happ(?:y|ier)|cheerful|lively|bubbly|silly|rainbow|summery|jolly)\b/],
  ["professional", /\b(?:professional|serious|business ?like|corporate|proper|grown up|trustworthy|formal|tidy|tidier|legit|like a real)\b/],
  ["cosy", /\b(?:cos(?:y|ier)|warm(?:er)?|homely|rustic|friendl(?:y|ier)|welcoming|inviting|traditional|italian|family|autumn\w*|country)\b/],
  ["retro", /\b(?:retro|vintage|old school|old fashioned|80s|90s|70s|diner)\b/],
  ["modern", /\b(?:modern\w*|clean(?:er)?|sleek|minimal\w*|simple|simpler|simplify|apple|fresher|(?:look|feel)s? fresh|fresh look|up to date|too (?:busy|much going on)|dated|old(?: looking)?|(?:like|from|in) (?:19|20[01])\d+|outdated|messy)\b/],
  ["any", /\b(?:boring|plain|dull|ugly|bland|pop|nicer|prett(?:y|ier)|better|wow|meh|rubbish|basic|awful|crap|bad|jazz|spice|liven|good|interesting|finished|decent|generic|same as|every other|exciting|amazing|like (?:every|everyone)|school (?:website|project)|template|cheap|lifeless|sad|isnt doing it|not feeling|different|redesign|revamp|makeover)\b/],
];

const FONTY = /\b(?:fonts?|lettering|letters|handwriting|handwritten|typeface|the writing (?:style|looks)|comic sans|curly|swirly|typewriter)\b/;
const BIN_WORDS = /\b(?:not|instead of|rather than|not like)\s+(?!.*\b(?:enough|sure)\b)[^,.;]*$/;

const COLOUR_WORDS =
  /\b(neon green|hot pink|sky blue|light blue|light green|dark green|dark blue|dark red|dark purple|red|crimson|burgundy|maroon|coral|orange|yellow|gold|terracotta|lime|green|olive|sage|mint|emerald|teal|turquoise|blue|navy|purple|violet|lavender|magenta|pink|brown|grey|black|white|cream|beige)\b/g;

const count = (text: string) => text.split(" ").filter(Boolean).length;

/** Which part they're on about, and where that is in what they said. */
function partIn(text: string): { part: string; at: number; end: number } | null {
  for (const [part, match] of PARTS) {
    const m = match.exec(text);
    if (m) return { part, at: m.index, end: m.index + m[0].length };
  }
  return null;
}

export function hear(
  said: string,
  page: { blocks: Block[]; selected: Block | null; last: Block | null }
): Heard {
  const { blocks } = page;
  let text = plainly(said).replace(/[?!.]+$/g, "");
  const acts: Act[] = [];
  const of = (type: BlockType) => (page.selected?.type === type ? page.selected : blocks.find((b) => b.type === type));
  const wordsIn = (b: Block) => richToText(JSON.stringify(b.props)).toLowerCase();

  /** The block somebody means by a part's name, going by what it says as well as what it is. */
  const blockFor = (part: string): Block | undefined => {
    if (part === "headline" || part === "subtitle") return of("hero");
    if (part === "hours") {
      return blocks.find((b) => ["features", "prices"].includes(b.type) && /\bopen|hours|monday|saturday|sunday|lunch|closed\b/.test(wordsIn(b)));
    }
    if (part === "team") return blocks.find((b) => b.type === "features" && /team|staff|crew/.test(wordsIn(b)));
    if (part === "reviews") return blocks.find((b) => b.type !== "review" && /what people say|reviews?|testimonial/.test(wordsIn(b)));
    if (part === "directions") return blocks.find((b) => /find us|get here|address|park/.test(wordsIn(b)) && b.type !== "form");
    // One picture and several are the same thing to most people.
    if (part === "button") {
      const hero = of("hero");
      return of("button") ?? (hero?.props.buttonText ? hero : undefined);
    }
    if (part === "gallery") return of("gallery") ?? of("image");
    if (part === "image") return of("image") ?? of("gallery");
    return TYPE[part] ? of(TYPE[part]) : undefined;
  };

  // ---- the whole message at once ----

  if (/\b(?:i|ive|we|weve|it|accidentally|oops|oh no) (?:\w+ ){0,3}(?:deleted|removed|lost|broke|broken|messed|ruined|wiped)\b/.test(text) && !/\bwhy\b/.test(text)) {
    return { acts, undo: true };
  }
  if (count(text) <= 14 && /\b(?:undo|go back|put (?:it|that|them) back|change it back|back (?:to )?(?:how|the way|what) it was|(?:was|looked) better before|(?:old|other|last|previous|first) (?:\w+ ){0,2}was (?:better|nicer)|liked (?:it|the old) (?:\w+ )?before|didnt (?:want|mean|ask for) that|revert|not (?:like )?that(?! (?:colour|font|one|big|much))|thats (?:worse|wrong|not (?:it|right|what i)))\b/.test(text)) {
    return { acts, undo: true };
  }

  if (/\b(?:same colour as the background|(?:writing|text|words) (?:is|are) (?:nearly |almost )?(?:the same|invisible)|cant (?:even |really )?(?:see|read) (?:\w+ ){0,3}(?:against|on) (?:\w+ )?(?:the |that |this )?(?:\w+ )?background)\b/.test(text)) {
    return { acts: [{ do: "contrast" }] };
  }

  if (/\b(?:spelled|spelt|spelling|typo)\b/.test(text)) {
    const right = said.match(/\b(?:its|it's|be|to)\s+([\p{L}'-]+),?\s+not\s+([\p{L}'-]+)/iu);
    const at = right && blocks.find((b) => wordsIn(b).includes(right[2].toLowerCase()));
    if (right && at) return { acts: [{ do: "replace", id: at.id, from: right[2], to: right[1] }] };
    return { acts: [{ do: "say", say: right ? `I can't find “${right[2]}” on this page. If it's on another one, open that and tell me again.` : "Click the word on the page and type it the right way. Or tell me, like “change Galery to Gallery”." }] };
  }
  if (/\bstill says?\b/.test(text) && !/\b(?:changed?|now|should)\b/.test(text)) {
    const old = partIn(text);
    return { acts: [{ do: "say", say: "What should it say instead? Tell me like “change 2019 to 2026”.", show: old ? blockFor(old.part)?.id : undefined }] };
  }

  const phone = said.match(/(?:\+|\b0)[\d\s().-]{7,}\d/)?.[0].trim();
  const email = said.match(/[\w.+-]+@[\w-]+\.[\w.]+\w/)?.[0];
  if (phone || email) return { acts: [{ do: "reach", phone, email }] };
  if (/\b(?:phone|number|mobile|email address|our email|my email)\b/.test(text) && /\b(?:put|add|stick|isnt|where|need|want|show|change|wrong|new|call|ring)\b/.test(text) && !/\bnumber of\b/.test(text)) {
    const wantsButton = /\bbuttons?\b/.test(text);
    return { acts: [...(wantsButton ? ["add a button"] : []), { do: "say", say: `Tell me the ${/email/.test(text) ? "email address" : "number"} and I'll put it at the bottom of the page. Like: “our ${/email/.test(text) ? "email is hello@example.com" : "number is 0123 456 789"}”.` }] };
  }
  if (/\bbuttons?\b.* (?:that |to |which |when |so )(?:\w+ ){0,5}(?:rings?|calls?|phones?|whatsapp)\b/.test(text)) {
    return { acts: ["add a button", { do: "say", say: "To make it ring you, click it and put tel: and your number under “Goes to”." }] };
  }

  // "swap the writing and the picture round" has to be read before the "and" splits it.
  if (/\b(?:swap|switch|other way (?:round|around))\b/.test(text)) {
    const first = partIn(text);
    const second = first && partIn(`${text.slice(0, first.at)}${" ".repeat(first.end - first.at)}${text.slice(first.end)}`);
    const a = first && blockFor(first.part);
    const b = second && blockFor(second.part);
    if (a && b && a !== b) return { acts: [{ do: "swap", a: a.id, b: b.id }] };
  }

  // Something that's on the page, and what it should be: "2026 not 2024".
  const quoteless = (t: string) => t.replace(/["“”]/g, "").replace(/^(?:the word|where it says|the bit that says)\s+/i, "").replace(/\s+(?:please|pls|thanks)$/i, "").trim();
  const spoken = said.replace(/[’‘]/g, "'").replace(/[.!?]+$/, "").trim();
  const trade =
    spoken.match(/\b(?:change|swap|replace|switch|correct)\s+(.{2,60}?)\s+(?:to|with|for|into)\s+(.{1,80})$/i)?.slice(1) ??
    spoken.match(/\b(?:say|says|is|be|it's|its|called)\s+([^,]{1,50}?),?\s+(?:not|instead of)\s+([^,]{2,50})$/i)?.slice(1).reverse();
  if (trade) {
    const [from, to] = trade.map(quoteless);
    const home = blocks.find((b) => richToText(JSON.stringify(b.props)).toLowerCase().includes(from.toLowerCase()));
    if (home && from.length > 1 && !/^(?:it|the|a|this|that|them)$/i.test(from) && !partIn(plainly(from)) && !COLOUR_WORDS.test(plainly(to))) {
      return { acts: [{ do: "replace", id: home.id, from, to }] };
    }
    COLOUR_WORDS.lastIndex = 0;
  }

  // Words given to go somewhere: "make the button say ORDER NOW".
  const raw = said.replace(/[’‘]/g, "'").trim();
  const given =
    raw.match(/["“]([^"”]{2,})["”]/)?.[1] ??
    raw.match(/\b(?:saying|that says?|to say|say|(?:should|needs to|has to) (?:say|be called|read)|(?:changed|change it|change that|change the name|renamed) to)\s*:?\s+(?!that\b|something\b|more\b|less\b|it\b|anything\b)(.{2,120})$/i)?.[1];
  if (given && !/^(?:hi|hello)$/i.test(given) && !/\bname to$/i.test(raw.slice(0, raw.indexOf(given)).trim())) {
    const words = given.replace(/\s*,?\s+(?:and then|not|instead of|instead|please|pls|plz|thanks|thx|last \w+)\b.*$/i, "").replace(/[.!?]+$/, (end) => (end.includes("!") ? "!" : "")).trim();
    const before = plainly(raw.slice(0, raw.indexOf(given)));
    const on = partIn(before.replace(/\b(?:above|below|under|over|before|after|near) .*$/, ""));
    const anchor = before.match(/\b(above|below|under|before|after|over)\s+(.*)$/);
    if (words && on?.part === "button" && /\b(?:add|put|need|want|new|another)\b/.test(before)) {
      return { acts: [{ do: "put", kind: "button", words, after: false }] };
    }
    if (words && /\b(?:add|put|stick|pop|need|want|new|little|another)\b/.test(before) && (!on || ["headline", "heading", "text"].includes(on.part)) && (anchor || !on)) {
      const other = anchor && partIn(anchor[2]);
      const to = other && blockFor(other.part);
      const kind = on?.part === "headline" || on?.part === "heading" || count(words) <= 5 ? "heading" : "text";
      return { acts: [{ do: "put", kind, words, by: to?.id, after: !!anchor && /below|under|after/.test(anchor[1]) }] };
    }
    const part = on?.part ?? (/\b(?:name|called)\b/.test(before) ? "name" : "headline");
    const hero = of("hero");
    const target: [Block | undefined, string] =
      part === "heading" && of("heading") ? [of("heading"), "text"]
      : ["headline", "hero", "heading"].includes(part) ? [hero, "heading"]
      : part === "subtitle" ? [hero, "subheading"]
      : part === "button" ? (of("button") ? [of("button"), "text"] : [hero, "buttonText"])
      : part === "text" || part === "about" ? [of("text"), "text"]
      : part === "footer" || /\bbottom\b/.test(before) ? [of("footer"), "text"]
      : [undefined, ""];
    if (words && target[0]) return { acts: [{ do: "words", id: target[0].id, key: target[1], words }] };
    if (words && part === "name") return { acts: [`call it ${words}`] };
  }
  const called = raw.match(/\b(?:change|update|fix) (?:the |our |my )?(?:restaurant |shop |business |site )?name (?:\w+ )?to ([^,.]{2,60})/i)?.[1] ?? raw.match(/\b(?:rebranded|changed our name) (?:to|as) ([^,.]{2,60})/i)?.[1] ?? raw.match(/\b(?:(?:place|restaurant|shop|business|site|website|club|band|cafe|bar|company|name|we|it)(?:'?s| is| are|'re)? (?:now |actually |really )?(?:called|named)|(?:the|our|my) (?:new )?name(?:'s| is)(?: now)?|(?:call|name) (?:it|us|the site|the website|the place)|we(?:'re| are) (?:now |actually ))\s+(?!when\b|what\b|open|closed|a\b|an\b|the best|not\b|on\b|in\b)([^,.]{2,60})/i)?.[1];
  if (called && !/\b(?:open|closed|shut|busy|full)\b/i.test(called)) {
    // The rest of what they said still counts: "add photos, and it's called Sweet Tooth now".
    acts.push(`call it ${called.replace(/\s+(?:not|instead|now|please|and|but|we|its|it's|because|since)\b.*$/i, "").trim()}`);
    const at = raw.search(/\b(?:(?:the|our|my) )?(?:place|restaurant|shop|business|site|website|club|band|cafe|bar|company|name|we|it|change|update|fix|call)\b[^,.]*(?:$|(?=[,.]))/i);
    const after = raw.slice(raw.indexOf(called)).match(/\s+(?:and|but)\s+(.*)$/i)?.[1] ?? "";
    text = [plainly(at > 0 ? raw.slice(0, at) : "").replace(/\s+(?:and|also|and also|but)$/, ""), plainly(after)].filter(Boolean).join(", ");
  }

  // "a bit about our chef Marco, he trained in Naples"
  const on = raw.match(/\b(?:something|bit|section|part|paragraph|words?|text|story|sentence|piece) (?:about|on) (.{3,200})$/i)?.[1];
  if (on && !/\b(?:about (?:us|me)|our story|background|button|page|phone)\b/.test(text) && !partIn(plainly(on).replace(/\b(?:chefs?|staff|crew|team|food|drinks|dishes|location)\b/g, "")) && !/\b(?:colour|font|long|short|bigger|smaller|move|delete|remove)\b/i.test(text)) {
    const [topic, ...facts] = on.split(/\s*[,.;:–—]\s*|\s+(?=(?:he|she|they|we|it|who|which|its|it's|he's|she's|they're)\s)/i).filter(Boolean);
    if (count(topic) <= 9) return { acts: [...acts, { do: "about", topic: topic.replace(/\s+(?:please|pls|thanks|on (?:the|there|it)|in there|too)$/i, ""), facts: facts.filter((f) => !/^(?:please|pls|thanks)/i.test(f)).join("; ") }] };
  }

  // "write the about us, family run since 1974, wood fired oven"
  if (/\b(?:write|do|help me with|come up with)\b/.test(text) && /\b(?:about (?:us|me)|our story|history|who we are|blurb|paragraph|something about)\b/.test(text)) {
    const facts = raw.split(/\s*[,.;:]\s+|\s+-\s+|\s+its about\s+|\s+it's about\s+/i).slice(1).filter((f) => f.length > 3 && !/\b(?:please|thanks|for me|dont know|no idea|not good|rubbish at|cant write)\b/i.test(f));
    return { acts: [{ do: "write", id: blockFor("text")?.id ?? null, from: facts.join("; ") }] };
  }

  // ---- a piece at a time ----

  const parts = text
    .split(/\s*(?:[,.;!?\n]+|\s-+\s|\s(?:and also|and then|and|but|then|also|plus|because|so that)\s|\s(?=i (?:hate|love|dont|cant|want|need)\b)|\s(?=its (?:too|all|so|got)\b)|\s(?=nobody\b))\s*/)
    .map((p) => p.replace(BIN_WORDS, (cut, at: number) => (at > 0 ? "" : cut)).trim())
    .filter(Boolean);

  /** What the last piece was about, for the next one's "it". */
  let about: string | null = null;
  const push = (act: Act) => {
    if (!acts.some((a) => JSON.stringify(a) === JSON.stringify(act))) acts.push(act);
  };
  const seen = new Set<string>();
  /** One of a kind per message: "too dark, i cant see anything, its gloomy" is one wish. */
  const once = (kind: string, act: Act) => {
    if (seen.has(kind)) return;
    seen.add(kind);
    push(act);
  };

  for (const piece of parts) {
    const colours = [...piece.matchAll(COLOUR_WORDS)].map((m) => m[1]);
    // What it's next to isn't what it's about.
    const anchor = piece.match(/\b(above|below|under|underneath|before|after|over|near|next to|nearer|between)\s+(?:the |that |my |our )?(.*)$/);
    const beside = anchor && partIn(anchor[2]);
    const here = partIn(piece);
    const alone = anchor ? partIn(piece.slice(0, anchor.index)) ?? (beside ? partIn(piece.replace(anchor[0].slice(0, anchor[0].length), "")) : here) : here;
    // "A video of our chef" is about a video, and "more pictures of the food" about pictures.
    const first = piece.split(/ (?:of|with|showing|for|about|from|like) /)[0];
    const leading = first !== piece && !anchor ? partIn(/\b(?:more|some|loads|lots)\b.*\bpictures?\b/.test(first) ? "gallery" : first) : null;
    const found = leading ?? (here?.part === "subtitle" ? here : (alone ?? (here && !beside ? here : null)));
    const pointed = /\b(?:it|that|this|them|those|one)\b/.test(piece);
    const carries = pointed || /^(?:should|needs?|has to|make|put|move|can|get rid|bin|delete)\b/.test(piece);
    let part: string | null = found?.part ?? (carries ? about : null);
    if (part === "heading" && !of("heading")) part = "headline";
    const it = pointed && !part ? page.selected ?? page.last : null;
    const target = part ? blockFor(part) : it ?? undefined;
    const ref = target && `#${target.id}`;
    if (found) about = part;
    // Which place is wrong, but not yet which is right.
    if (/\bwrong (?:place|spot|order)\b/.test(piece) && parts.length > 1) continue;

    // Appearance of the whole thing, when no part of the page is singled out.
    const site = /\b(?:background|colours?|theme|everything|everythings|whole|page|site|website|overall|screen|all of it)\b/.test(piece);

    if (/\bcorners?|pointy|edges?|rounded|rounder|curv(?:y|ed|ier)\b/.test(piece) && !/\bround the corner\b/.test(piece)) {
      once("corners", /\b(?:round|rounded|rounder|soft\w*|curv\w*|pointy|sharp|smooth\w*)\b/.test(piece) && !/\b(?:too (?:round|soft|curv)|square|sharper|less round)/.test(piece) ? "rounder corners" : "square corners");
      continue;
    }

    if (/\b(?:too (?:white|bright)|blind\w*|hurts? (?:my |your |the |peoples )?eyes)\b/.test(piece) && !FONTY.test(piece)) {
      once("paper", "make it dark");
      continue;
    }
    if (/\b(?:too (?:dark|black|gloomy)|light(?: mode)? again|back to light|lighter)\b/.test(piece) && part !== "image") {
      once("paper", "make it light");
      continue;
    }
    if (/\b(?:background|back ?drop)\b/.test(piece) && colours.length) {
      // "white background is boring can it be cream": the last one is what they want,
      // unless the rest are for something else: "yellow background black writing".
      const own = /\b(?:writing|text|words|letters)\b/.test(piece) ? piece.match(/\b([a-z]+) background\b/)?.[1] : undefined;
      once("paper", `make the background ${(own && colours.includes(own) ? own : colours.at(-1)!).replace(/^(?:red|crimson|burgundy|maroon|brown|purple|violet)$/, "dark grey").replace(/^(?:orange|coral|gold)$/, "cream").replace(/^green$/, "light green").replace(/^blue$/, "light blue")}`);
      continue;
    }
    if (part === "hero" && /\b(?:fill|whole|full|entire)\b.*\bscreen\b/.test(piece)) {
      once("tall", "make the hero full screen");
      continue;
    }
    const each = piece.match(/\b(one|two|three|four|[1-4])\b/)?.[1];
    if (/\b(?:side by side|next to each other)\b/.test(piece) || (each && /\b(?:in a row|per row|across|columns?|rows?|a line)\b/.test(piece))) {
      const n = each ?? "three";
      const grid = part === "gallery" || part === "image" ? "gallery" : part ? "cards" : blocks.some((b) => b.type === "gallery") ? "gallery" : "cards";
      once("columns", `put the ${grid} in ${n} columns`);
      continue;
    }

    if (FONTY.test(piece) && !(/\bletters\b/.test(piece) && (BIG.test(piece) || SMALL.test(piece))) && !/\b(?:letters? to)\b/.test(piece)) {
      const wish =
        /\b(?:hand ?writ\w*|curly|swirly|script|signature|cursive)\b/.test(piece) ? "handwriting"
        : /\b(?:posh\w*|fancy|fancier|elegant|class\w+|expensive|wedding|nice\w*|prett\w+|italian)\b/.test(piece) ? "elegant"
        : /\b(?:old|vintage|traditional|book|newspaper|serif)\b/.test(piece) ? "classic"
        : /\b(?:read|clear\w*|simple\w*|plain\w*|normal|basic|standard|legible)\b/.test(piece) ? "verdana"
        : /\b(?:bold\w*|loud|strong|chunk\w*|thick\w*|big)\b/.test(piece) ? "impact"
        : /\b(?:fun|playful|friendl\w*|cute|kids|bubbl\w*|round\w*)\b/.test(piece) ? "playful"
        : /\b(?:typewriter|code|hacker|computer)\b/.test(piece) ? "typewriter"
        : /\bcomic\b/.test(piece) ? "comic"
        : "modern";
      once("font", `make the ${wish === "handwriting" || wish === "impact" ? "headings" : "font"} ${wish}`);
      continue;
    }

    if (/\b(?:crowded|cramped|squashed|squished|squeezed|crammed|breathe|breathing|(?:more|bit of) (?:space|room|air)|on top of each other|too (?:close|tight|busy together)|jammed|clutter\w*|spread (?:it|things|everything) out)\b/.test(piece)) {
      once("space", "more space");
      if (/\b(?:narrow|skinny|wider)\b/.test(piece)) once("width", "make it wider");
      continue;
    }
    if (/\b(?:(?:acres|loads|lots|so much|too much|tons|miles|massive|huge|big|less|all this|all that|ton) (?:of )?(?:\w+ )?(?:space|room|gaps?|white space|air)|(?:empty|blank) (?:bit|space|area|part)|too (?:spread out|spaced|far apart|gappy)|(?:keep|have to|got to|so much) scroll\w*|scroll\w* (?:for ?ever|for ages|so much|loads)|too much nothing|closer together|too long and empty|empty space)\b/.test(piece) && !(part === "spacer" && of("spacer"))) {
      once("space", "make it tighter");
      about = null;
      continue;
    }
    if (/\bspacer|gap\b/.test(piece) && DROP.test(text)) {
      const gap = of("spacer");
      once("space", gap ? `remove #${gap.id}` : "make it tighter");
      about = null;
      continue;
    }
    if (!FONTY.test(piece) && /\b(?:too wide|(?:not|less) (?:so |as |that )?wide|narrower|skinny|skinnier|narrow strip|stretched|less wide|goes? (?:right )?(?:to|across) the (?:edges?|whole)|thinner)\b/.test(piece)) {
      once("width", "make it narrower");
      continue;
    }
    if (/\b(?:too (?:narrow|thin|skinny)|wider|full width|fill (?:the|my|up)(?: whole)? (?:screen|width)|use (?:the|more of the) (?:whole |full )?(?:screen|width)|empty (?:bits|space|sides) (?:on|at) (?:the|both) sides?)\b/.test(piece)) {
      once("width", "make it wider");
      continue;
    }

    if (/\b(?:to the|on the|in the|to|go)?\s?(?:left|right|middle)\b/.test(piece) && /\b(?:left|right|middle)\b/.test(piece) && !DROP.test(piece) && !/\b(?:gap|empty|blank|squished|squashed|doing in|of the (?:page|screen))\b/.test(piece) && !/\b(?:right now|right to the|right (?:at|above|below|under|under|up|down)|thats right|is right|isnt right|not right|looks right|left (?:out|over|it|a|with)|right (?:place|bit|time|one|way|colour|size))\b/.test(piece)) {
      const side = piece.match(/\b(left|right|middle)\b/g)!.at(0);
      const what = part === "headline" || part === "subtitle" || part === "hero" ? "the hero" : target && !site ? ref : "everything";
      once("align", `align ${what} ${side}`);
      continue;
    }

    // Reading a colour as a wish for the whole site, unless it's one part's words.
    if (colours.length && !(DROP.test(piece) && !/\b(?:dont like|hate)\b/.test(piece) && found && colours.length < 2 && !/\bcolour\b/.test(piece))) {
      const disliked = /\b(?:hate|dont like|not (?:keen|sure)|too|horrible|ugly|bored of|sick of|less|no more|get rid|off)\b/.test(piece);
      if (/\bcant (?:\w+ )?(?:read|see)\b/.test(piece)) {
        once("contrast", { do: "contrast" });
        continue;
      }
      if (/\bdark\b/.test(piece.replace(COLOUR_WORDS, ""))) once("paper", "make it dark");
      const shade = /\bdarker\b/.test(piece) ? "dark " : /\blighter\b/.test(piece) ? "light " : "";
      const shaded = (c: string) => (shade && /^(?:green|blue|red|purple)$/.test(c) && !(shade === "light " && /red|purple/.test(c)) ? shade + c : c);
      const paper = colours.filter((c) => /^(?:black|white|cream|beige)$/.test(c));
      const ink = colours.filter((c) => !paper.includes(c));
      if (disliked && !/\b(?:instead|make|want|prefer|should|can)\b/.test(piece)) once("accent", "pick a different colour");
      else {
        if (ink.length) once("accent", (part === "headline" || part === "text") && !site ? `make the ${part} ${ink[0].replace("neon ", "")}` : `make it ${shaded(ink.at(-1)!.replace("neon green", "light green"))}`);
        if (paper.length) {
          if (part === "headline" && !site) once("accent", `make the headline ${paper[0]}`);
          else once("paper", paper[0] === "black" ? "make it dark" : `make the background ${paper[0]}`);
        }
      }
      continue;
    }

    if (/\b(?:dark mode|night(?: mode| ?time)?|darker|dark|too (?:bright|white|light)|blind\w*|hurts? (?:my |your |the )?eyes|glar\w+|moody|moodier)\b/.test(piece)) {
      once("paper", "make it dark");
      continue;
    }
    if (/\b(?:light mode|lighter|too (?:dark|black|gloomy)|gloomy|depressing|(?:more )?light\b|bright and airy|like a (?:cave|dungeon|funeral))\b/.test(piece) && part !== "image") {
      once("paper", "make it light");
      continue;
    }
    if (/\b(?:bright(?:er|en)?|vibrant|more colour\w*|bolder|washed out|pale|no colour|(?:bit|splash|pop) of colour|stronger)\b/.test(piece)) {
      once("accent", "pick a bolder colour");
      continue;
    }
    if (/\b(?:calm\w*|softer|quieter|less (?:bright|loud|harsh|in your face)|too (?:loud|harsh|strong|in your face|much colour)|garish|pastel|relaxing|subtle\w*|muted)\b/.test(piece)) {
      once("accent", "pick a calmer colour");
      continue;
    }
    if (/\bcolours?\b/.test(piece) && !part) {
      once("accent", "pick a different colour");
      continue;
    }

    // Now a part of the page, and something to do to it.
    if (/\bbutton\b/.test(piece) && LONG.test(piece)) {
      push({ do: "say", say: "What should the button say? Tell me like “make the button say Book now”.", show: blockFor("button")?.id });
      continue;
    }
    if (part && LONG.test(piece) && !DROP.test(piece.replace(/\b(?:cut|lose)\b/g, "")) && (target || part === "text")) {
      const long = target?.type === "features" || target?.type === "prices" ? of("text") : target;
      if (long && !seen.has(`drop${long.id}`)) once(`length${long.id}`, part === "subtitle" ? { do: "words", id: long.id, key: "subheading", words: "" } : { do: "length", id: long.id, longer: false });
      continue;
    }
    if (part && SHORTISH.test(piece) && target?.type === "text") {
      once(`length${target.id}`, { do: "length", id: target.id, longer: true });
      continue;
    }

    const lead = (anchor ? piece.slice(0, anchor.index) : piece).replace(/\ba (?:bit|little)\b/g, "");
    const fresh = /\b(?:add|a|an|another|some|new|more)\b/.test(lead);
    const shifting = SHIFT.test(piece) || (!!anchor && !!beside && !!target && /\b(?:put|stick|should|move|want|have|get|bring)\b|^\S+(?: \S+){0,2} (?:above|below|under|before|after)\b/.test(piece));
    if (shifting && target && part && !(part === "subtitle" && DROP.test(piece)) && !fresh) {
      const other = beside && blockFor(beside.part);
      // The button in the top section comes with it, so moving that is something else.
      if (part === "button" && target.type === "hero") push({ do: "say", say: "That button belongs to the top section. Click it, and drag it by its handle to put it anywhere in there." });
      else if (part === "headline" || part === "subtitle") push({ do: "say", say: "The title belongs to the top section, so they move together. I can put it on the left, in the middle or on the right.", show: target.id });
      else if (other && other !== target && !/\bnear the (?:top|bottom)\b/.test(piece)) push(`move ${ref} ${/below|under|after/.test(anchor![1]) ? "below" : "above"} #${other.id}`);
      else {
        const down = /\b(?:bottom|end|last|lower|down|further down)\b/.test(piece.replace(/\b(?:at|to|from|down) (?:the )?bottom (?=(?:should|would|need|want|to|go|up))/, "").replace(/\b(?:too|so) (?:far|low) down\b|\blow down\b|\bscroll\w* .*?down\b|\ball the way down\b/g, ""));
        const far = /\b(?:top|first|start|bottom|end|last|straight away|scroll|right up|all the way)\b/.test(piece) || /\b(?:first|straight away|right at the top)\b/.test(text);
        push(`move ${ref} ${down ? (far ? "to the bottom" : "down") : far ? "to the top" : "up"}`);
      }
      seen.add(`moved${part}`);
      continue;
    }

    // "Can't see" is about size, unless what's missing isn't there at all.
    if ((BIG.test(piece) || SMALL.test(piece)) && !(NEW.test(piece) && /\b(?:add|theres no|need a|want a)\b/.test(piece))) {
      const up = BIG.test(piece) && !/\btoo (?:big|large|huge|massive)\b/.test(piece);
      if (part === "hero") push(`make the hero ${up ? "taller" : "compact"}`);
      else if (part === "headline" || part === "subtitle") push(`make the headline ${up ? "bigger" : "smaller"}`);
      else if (part === "text" || !target || ["features", "prices", "faq", "form", "footer"].includes(target.type)) once("reading", { do: "reading", bigger: up });
      else if (target.type === "gallery") once("columns", `put the gallery in ${up ? "two" : "four"} columns`);
      else if (target.type === "hero" && part === "button") push({ do: "words", id: target.id, key: "buttonSize", words: up ? "large" : "small" });
      else push(`make ${ref} ${up ? "bigger" : "smaller"}`);
      continue;
    }

    if (DROP.test(piece) && (part || (it && pointed))) {
      if (part === "subtitle" && target) push({ do: "words", id: target.id, key: "subheading", words: "" });
      else if (part === "headline" && /\b(?:hates?|dont like)\b/.test(piece)) push("write another headline");
      else if (part === "headline" && target) push({ do: "words", id: target.id, key: "heading", words: "" });
      else if (part === "button" && !of("button") && of("hero")) push({ do: "words", id: of("hero")!.id, key: "buttonText", words: "" });
      else if (target) once(`drop${target.id}`, `remove ${ref}`);
      else push({ do: "say", say: "I can't see one of those on this page, so there's nothing to take out." });
      continue;
    }

    if (part && /\bneeds? (?:changing|updating|fixing|sorting|to change)\b/.test(piece)) {
      push({ do: "say", say: "Tell me what it should say, or click the words on the page and type.", show: target?.id });
      continue;
    }

    if (part && WRITE.test(piece) && !/\b(?:message|email|contact|form)\b/.test(piece)) {
      if (part === "headline" || part === "hero") push("write another headline");
      else if (part === "subtitle") push("write another subtitle");
      else if (part === "faq") push(target ? "write other questions" : "add questions");
      else if (part === "cards") push("write other cards");
      else if (part === "text" || part === "about") push(target ? "rewrite the text" : "add some text");
      else if (!target) push(`add a ${TYPE[part] ?? part}`);
      continue;
    }

    if (part && (NEW.test(piece) || (found && !target && count(piece) <= 5) || (part === "form" && !target)) && !/\b(?:headline|subtitle|hero)\b/.test(part)) {
      if (seen.has(`moved${part}`)) continue;
      const other = beside && blockFor(beside.part);
      const place = other ? ` ${/below|under|after|near|next/.test(anchor![1]) ? "below" : "above"} #${other.id}` : /\bat the (?:very )?top\b/.test(piece) ? " at the top" : /\bat the (?:very )?bottom|at the end\b/.test(piece) ? " at the bottom" : "";
      const asked: Record<string, string> = { hours: "opening hours", reviews: "a section about reviews", team: "a section about the team", directions: "a section about how to find us", about: "a section about us", faq: "questions", prices: "a menu", cards: "some cards", image: "a picture", spacer: "a spacer", review: "a review us block" };
      const plain = !["hours", "reviews", "team", "directions", "about"].includes(part);
      once(`new${part}`, `add ${asked[part] ?? (TYPE[part] ? `a ${{ form: "contact form", gallery: "gallery", video: "video", button: "button", footer: "footer", text: "text" }[TYPE[part] as "form"] ?? TYPE[part]}` : part)}${plain ? place : ""}`);
      // What follows is the questions: "people ask about parking, allergies, dogs".
      if (part === "faq") break;
      continue;
    }

    // How it makes them feel. Last, because "nice" and "better" turn up everywhere.
    const look = LOOKS.find(([, m]) => m.test(piece));
    const wordy = ["headline", "subtitle", "text", "about"].includes(part ?? "");
    if (look && !(wordy && target) && !(part && part !== "hero" && look[0] === "any" && target)) {
      const plain = part === "hero" && look[0] === "modern";
      once("look", plain ? "make the hero plain" : { do: "restyle", style: look[0] });
      continue;
    }
    if (part && look && target) {
      if (part === "headline" || part === "text" || part === "about" || part === "subtitle") push(part === "headline" || part === "subtitle" ? `write another ${part}` : "rewrite the text");
      else if (part === "image" || part === "gallery") push({ do: "say", say: "To change a picture, click it and choose yours in the Block tab, or drop a new one onto it.", show: target.id });
      else once("look", { do: "restyle", style: look[0] });
      continue;
    }
    if (part && WRITE.test(text) && target) push("rewrite the text");
  }

  if (acts.length) return { acts };

  // Heard a part of the page, but not what to do with it. Better to ask than to guess.
  const part = partIn(text)?.part;
  const target = part && blockFor(part);
  const times = blockFor("hours");
  if (times && (part === "hours" || (/\b(?:shut|closed?|open)\b/.test(text) && /\b(?:\w+days?|\d+|lunch|dinner|weekends?)\b/.test(text)))) {
    return { acts: [{ do: "say", say: "Here are your times. Click them on the page and type the new ones.", show: times.id }] };
  }
  const name: Record<string, string> = { hero: "top section", headline: "headline", subtitle: "subtitle", hours: "opening hours", image: "picture", about: "text", faq: "questions", form: "contact form", prices: "price list", team: "team", reviews: "reviews", review: "review us block", directions: "directions" };
  if (part && !target) {
    const label = { hours: "opening hours", team: "a team section", reviews: "reviews", directions: "a section about how to find us", form: "a contact form", faq: "questions people ask", prices: "a price list", about: "a section about us", gallery: "a gallery", review: "a review us block" }[part] ?? `a ${part}`;
    return { acts, options: [`Add ${label}`] };
  }
  if (part && target) {
    if (part === "headline") return { acts, options: ["Write a better headline", "Make the headline bigger", "Make the headline shorter"] };
    if (part === "text" || part === "about") return { acts, options: ["Rewrite the text", "Make the text shorter", "Make the text bigger"] };
    const called = name[part] ?? part;
    return { acts, options: [`Move the ${called} up`, `Move the ${called} down`, `Remove the ${called}`] };
  }
  return { acts };
}
