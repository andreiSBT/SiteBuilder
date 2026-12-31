import { jsonError } from "@/lib/publishShared";
import { AiPageSchema } from "@/lib/aiPage";
import { changesFrom, pagesMissed, promptFor, showMore, shownFor, siteNotes, withLanguage, type Sheet } from "@/lib/aiNotes";
import { untranslated, withRest } from "@/lib/translating";
import { AVAILABLE, ClaudeError, withClaude } from "@/lib/askClaude";

/**
 * Change the site someone is working on, starting from the page on screen.
 *
 * Deliberately stateless: each message carries the page as it stands, so Claude
 * sees the edits made by hand in between rather than its own last answer. What
 * reaches Claude is notes on that page, and what comes back is only the changes.
 */
const MAX_INSTRUCTION = 400;
const MAX_PAGE_CHARS = 60_000;
/** Every page together. Past this, the others go by name only. */
const MAX_SITE_CHARS = 250_000;
const MAX_SHEETS = 30;
/** How far back "no, darker" and "the other one" can point. */
const MAX_BEFORE = 3;
/** What a message's notes can come to, however much of the page it's about. */
const MAX_NOTES = 20_000;

const clip = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function POST(request: Request) {
  if (!AVAILABLE) {
    return jsonError("Talking to Claude isn't switched on here.", 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError("That request didn't make sense.");
  }

  const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) return jsonError("Say what you'd like changed.");
  if (instruction.length > MAX_INSTRUCTION) {
    return jsonError(`Keep it under ${MAX_INSTRUCTION} characters.`);
  }

  const current = AiPageSchema.safeParse(body?.page);
  if (!current.success) return jsonError("Couldn't read the page to change.");
  const page = current.data;
  if (JSON.stringify(page).length > MAX_PAGE_CHARS) {
    return jsonError("This page is too big to talk about. Try splitting it over two pages.");
  }

  const at = (value: unknown) => (Number.isInteger(value) && page.blocks[value as number] ? (value as number) : -1);
  const selected = at(body?.selected);
  const last = at(body?.last);

  const open = clip(body?.open, 80) || "home";
  const roomy = JSON.stringify(body?.pages ?? []).length <= MAX_SITE_CHARS;
  const sheets: Sheet[] = (Array.isArray(body?.pages) ? body.pages : [])
    .slice(0, MAX_SHEETS)
    .map((p: { name?: unknown; slug?: unknown; blocks?: unknown }) => {
      const blocks = roomy ? AiPageSchema.shape.blocks.safeParse(p?.blocks) : null;
      return { name: clip(p?.name, 60), slug: clip(p?.slug, 80), blocks: blocks?.success ? blocks.data : [] };
    });
  const here = sheets.find((sheet) => sheet.slug === open);
  if (here) here.blocks = page.blocks;
  else sheets.unshift({ name: "This page", slug: open, blocks: page.blocks });

  const before = [body?.before ?? []].flat().slice(-MAX_BEFORE).flatMap((turn: { said?: unknown; answered?: unknown } | null) => {
    const said = clip(turn?.said, 160);
    return said ? [`"${said}" → you said "${clip(turn?.answered, 160)}"`] : [];
  });
  const about = clip(body?.about, 400);
  const around = [
    about ? `Settings: ${about}` : "",
    before.length ? `Just before: ${before.join("; then ")}` : "",
    selected >= 0 ? `Selected: ${selected + 1}` : last >= 0 ? `Last talked about: ${last + 1}` : "",
    `Request: ${instruction}`,
  ].filter(Boolean).join("\n");

  const shown = shownFor(open, sheets, page, instruction, [selected, last].filter((i) => i >= 0));
  const system = promptFor(page, instruction);

  return withClaude(request, async (ask) => {
    const put = async (more = "") => {
      const notes = siteNotes(open, sheets, page, shown);
      if (notes.length > MAX_NOTES) throw new ClaudeError("That's a lot of words to change at once. Try it one part at a time.", 400);
      const question = `${notes}\n\n${around}${more && `\n\n${more}`}`;
      const changes = changesFrom(await ask(system, question)) ?? changesFrom(await ask(system, question));
      if (!changes) throw new ClaudeError("That came back muddled. Try again.", 502);
      return changes;
    };
    let changes = await put();
    if (showMore(changes, open, sheets, shown)) changes = await put();
    const missed = pagesMissed(changes, instruction, open, sheets);
    // Some of the pages is still better than an apology.
    if (missed) changes = await put(missed).catch(() => changes);
    const left = untranslated(changes, instruction, open, sheets);
    if (left) changes = withRest(changes, await ask(system, left).catch(() => ""), open);
    return Response.json({ changes: withLanguage(changes, instruction, open, sheets) });
  });
}
