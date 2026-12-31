import { HAS_LINKS, type AiItem } from "./aiPage";
import { changesFrom, refTo, translating, type Changes, type Sheet } from "./aiNotes";
import { BLOCKS } from "./blocks";

/**
 * Checking that a translation got to the end.
 *
 * Asked for a whole site in French, Claude would do the open page, leave the rest
 * in English and say it was all done. This is the one kind of request where what's
 * missing can be counted, so it is, and only those words are asked for again.
 */

const WORDS = ["heading", "subheading", "title", "text", "buttonText", "alt", "caption"] as const;
/** The small words of the form and the stars. They aren't in the notes until somebody has changed them. */
const small = (type: "form" | "review") => BLOCKS[type].fields.flatMap((f) => (f.type === "text" && f.key !== "buttonText" ? [f.key] : []));

type Fields = Record<string, unknown>;
const isFields = (v: unknown): v is Fields => !!v && typeof v === "object" && !Array.isArray(v);
const wordy = (v: unknown): v is string => typeof v === "string" && /\p{L}{2}/u.test(v.replace(/<[^>]*>/g, ""));

/** The words of one block that an answer says nothing about. */
function leftOf(item: AiItem, given: Fields): Fields {
  const left: Fields = {};
  for (const key of WORDS) if (wordy(item[key]) && !(key in given)) left[key] = item[key];

  if (item.type === "form" || (item.type === "review" && item.look?.rate !== "no")) {
    const look = isFields(given.look) ? given.look : {};
    const usual = BLOCKS[item.type].defaults();
    const unsaid = small(item.type).filter((key) => !(key in look) && !(key in given)).map((key) => [key, item.look?.[key] ?? usual[key]]);
    const words = unsaid.filter(([, value]) => wordy(value));
    if (words.length) left.look = Object.fromEntries(words);
  }

  // A full list has them all in it.
  if (!Array.isArray(given.cards)) {
    const done = isFields(given.cards) ? given.cards : {};
    const cards = (item.cards ?? []).flatMap((card, i) => {
      const change = done[String(i + 1)];
      if (change === null) return [];
      // Under a link is an address, not words.
      const keys = HAS_LINKS.has(item.type) ? (["title"] as const) : (["title", "body"] as const);
      const words = keys.filter((key) => wordy(card[key]) && !(isFields(change) && key in change)).map((key) => [key, card[key]]);
      return words.length ? [[String(i + 1), Object.fromEntries(words)]] : [];
    });
    if (cards.length) left.cards = Object.fromEntries(cards);
  }
  return left;
}

/** What to ask for the rest of a translation, or nothing when it's all there. */
export function untranslated(changes: Changes, said: string, open: string, sheets: Sheet[]): string {
  const pages = translating(said, open, sheets);
  if (!pages.length || !Object.keys(changes.set ?? {}).length) return "";
  const given = new Map<string, Fields>();
  for (const [ref, words] of Object.entries(changes.set ?? {})) {
    const at = refTo(ref, open);
    if (at) given.set(`${at.slug}/${at.n}`, words);
  }
  const gone = new Set((changes.drop ?? []).map((ref) => refTo(ref, open)).map((at) => at && `${at.slug}/${at.n}`));
  const left: Record<string, Fields> = {};
  for (const { slug, blocks } of sheets.filter((sheet) => pages.includes(sheet.slug))) {
    blocks.forEach((item, i) => {
      const ref = `${slug}/${i + 1}`;
      const words = gone.has(ref) ? {} : leftOf(item, given.get(ref) ?? {});
      if (Object.keys(words).length) left[ref] = words;
    });
  }
  // One page by itself keeps its name. A few, like "Menu", are the same in both.
  const names = pages.length > 1 && !Object.keys(changes.pages?.rename ?? {}).length
    ? Object.fromEntries(sheets.map(({ slug, name }) => [slug, name]))
    : null;
  if (!Object.keys(left).length && !names) return "";
  return `Request: ${said}
You've done some of it. These words were left as they are:
${JSON.stringify({ set: left, ...(names ? { pages: { rename: names } } : {}) })}
Answer with only that JSON, in the same shape, its words translated. Leave out names and anything that's the same in both languages. If the request wasn't about these, answer {}`;
}

/** The rest of a translation, put with the start of it. What was there first stays. */
export function withRest(changes: Changes, answer: string, open: string): Changes {
  const rest = changesFrom(answer);
  if (!rest) return changes;
  const set: Record<string, Fields> = { ...changes.set };
  const nameOf = new Map(Object.keys(set).map((ref) => [JSON.stringify(refTo(ref, open)), ref]));
  for (const [ref, words] of Object.entries(rest.set ?? {})) {
    const at = nameOf.get(JSON.stringify(refTo(ref, open))) ?? ref;
    const was = set[at] ?? {};
    const both = { ...words, ...was };
    if (isFields(words.look) && isFields(was.look)) both.look = { ...words.look, ...was.look };
    if (isFields(words.cards) && isFields(was.cards)) {
      const cards: Fields = { ...words.cards, ...was.cards };
      for (const [n, card] of Object.entries(words.cards)) {
        const had = was.cards[n];
        if (isFields(card) && isFields(had)) cards[n] = { ...card, ...had };
      }
      both.cards = cards;
    }
    set[at] = both;
  }
  const rename = { ...rest.pages?.rename, ...changes.pages?.rename };
  return { ...changes, set, ...(Object.keys(rename).length ? { pages: { ...changes.pages, rename } } : {}) };
}
