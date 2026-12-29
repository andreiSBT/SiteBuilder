import { jsonError } from "@/lib/publishShared";
import { AiPageSchema } from "@/lib/aiPage";
import { changesFrom, notesOn, promptFor, relevant, unread } from "@/lib/aiNotes";
import { AVAILABLE, ClaudeError, withClaude } from "@/lib/askClaude";

/**
 * Change the page someone is looking at.
 *
 * Deliberately stateless: each message carries the page as it stands, so Claude
 * sees the edits made by hand in between rather than its own last answer. What
 * reaches Claude is notes on that page, and what comes back is only the changes.
 */
const MAX_INSTRUCTION = 400;
const MAX_PAGE_CHARS = 60_000;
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
  const pages = (Array.isArray(body?.pages) ? body.pages : [])
    .slice(0, 30)
    .map((p: { name?: unknown; slug?: unknown }) => `${clip(p?.name, 60)} (#${clip(p?.slug, 60)})`);
  // One exchange back is enough for "no, darker" and "the other one".
  const said = clip(body?.before?.said, 160);
  const answered = clip(body?.before?.answered, 160);
  const around = [
    pages.length > 1 ? `Pages: ${pages.join(", ")}` : "",
    said ? `Just before: "${said}" → you said "${answered}"` : "",
    selected >= 0 ? `Selected: ${selected + 1}` : last >= 0 ? `Last talked about: ${last + 1}` : "",
    `Request: ${instruction}`,
  ].filter(Boolean).join("\n");

  const full = relevant(page, instruction, [selected, last].filter((i) => i >= 0));
  const system = promptFor(page, instruction);

  return withClaude(request, async (ask) => {
    const put = async () => {
      const notes = notesOn(page, full);
      if (notes.length > MAX_NOTES) throw new ClaudeError("That's a lot of words to change at once. Try it one part at a time.", 400);
      const question = `${notes}\n\n${around}`;
      const changes = changesFrom(await ask(system, question)) ?? changesFrom(await ask(system, question));
      if (!changes) throw new ClaudeError("That came back muddled. Try again.", 502);
      return changes;
    };
    let changes = await put();
    const missing = unread(changes, page, full);
    if (missing.length) {
      missing.forEach((i) => full.add(i));
      changes = await put();
    }
    return Response.json({ changes });
  });
}
