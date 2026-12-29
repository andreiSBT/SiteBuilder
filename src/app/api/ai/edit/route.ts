import { jsonError } from "@/lib/publishShared";
import { AiPageSchema, EDIT_PROMPT, SHAPE, pageFrom } from "@/lib/aiPage";
import { reserveBudget, settleBudget, visitorKey } from "@/lib/aiBudget";

/**
 * Change the page someone is looking at.
 *
 * Deliberately stateless: each message carries the page as it stands, so Claude
 * sees the edits made by hand in between rather than its own last answer. A
 * conversation that remembers would drift from what's actually on screen.
 */
const HAS_TOKEN = !!(process.env.CLAUDE_CODE_OAUTH_TOKEN || process.env.ANTHROPIC_API_KEY);
const IS_LOCAL = process.env.NODE_ENV !== "production";
const AVAILABLE = IS_LOCAL || HAS_TOKEN;

const MAX_INSTRUCTION = 400;
const MAX_PAGE_CHARS = 20_000;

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

  const asText = JSON.stringify(current.data);
  if (asText.length > MAX_PAGE_CHARS) {
    return jsonError("This page is too big to talk about. Try it a page at a time.");
  }

  // Where it is and what's being pointed at: "make this bigger" needs one, and a
  // button that goes to another page needs the other.
  const pages = (Array.isArray(body?.pages) ? body.pages : [])
    .slice(0, 30)
    .map((p: { name?: unknown; slug?: unknown }) => `${String(p?.name).slice(0, 60)} (#${String(p?.slug).slice(0, 60)})`);
  const at = Number(body?.selected);
  const chosen = Number.isInteger(at) ? current.data.blocks[at] : undefined;
  const around = [
    pages.length > 1 ? `The site's pages: ${pages.join(", ")}` : "",
    chosen ? `Selected: block ${at + 1}, the ${chosen.type}` : "Nothing is selected",
  ].filter(Boolean).join("\n");

  const visitor = visitorKey(request);
  if (!IS_LOCAL) {
    const verdict = await reserveBudget(visitor);
    if (!verdict.ok) return jsonError(verdict.reason, 429);
  }

  let text = "";
  try {
    const { query } = await import("@anthropic-ai/claude-agent-sdk");
    const run = query({
      prompt: `Here is the page:\n${asText}\n\n${around}\n\nThe request: ${instruction}\n\nReturn only the whole page as JSON in this shape, with no explanation and no code fence:\n${SHAPE}`,
      options: {
        model: "claude-opus-5",
        systemPrompt: EDIT_PROMPT,
        // `tools`, not `allowedTools`: that one only says which run without asking.
        tools: [],
        maxTurns: 1,
        // A deployed function has no writable home directory, so point the
        // runtime's config at the one place it can write.
        env: IS_LOCAL ? process.env : { ...process.env, CLAUDE_CONFIG_DIR: "/tmp/claude" },
        settingSources: [],
      },
    });

    for await (const message of run) {
      if (message.type === "result") {
        // Before anything else: a run that went wrong was still paid for.
        if (!IS_LOCAL) await settleBudget(message.total_cost_usd);
        if (message.subtype !== "success") {
          return jsonError("Claude couldn't do that one. Try saying it differently.", 502);
        }
        text = message.result;
      }
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    if (/auth|login|credential|unauthor/i.test(detail)) {
      return jsonError("Claude isn't signed in here. Run `claude` once in a terminal.", 401);
    }
    return jsonError("Couldn't reach Claude.", 502);
  }

  let revised;
  try {
    revised = pageFrom(text);
  } catch {
    return jsonError("That came back muddled. Try again.", 502);
  }
  if (!revised.success) {
    return jsonError("That came back muddled. Try again.", 502);
  }

  const { reply, ...page } = revised.data;
  return Response.json({ page, reply });
}
