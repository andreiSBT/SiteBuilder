import { jsonError } from "@/lib/publishShared";
import { SYSTEM_PROMPT, aiPageToSite, pageFrom } from "@/lib/aiPage";
import { onePage } from "@/lib/blockyWrites";
import { AVAILABLE, ClaudeError, withClaude } from "@/lib/askClaude";

/** Writes a page from a description. */
const MAX_PROMPT = 600;

export async function GET() {
  return Response.json({ available: AVAILABLE });
}

export async function POST(request: Request) {
  if (!AVAILABLE) {
    return jsonError(
      "Writing with Claude isn't switched on here. It works when you run Sitebuilder yourself.",
      403
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError("That request didn't make sense.");
  }

  const description = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!description) return jsonError("Say what the site is for first.");
  if (description.length > MAX_PROMPT) {
    return jsonError(`Keep it under ${MAX_PROMPT} characters.`);
  }

  return withClaude(request, async (ask) => {
    const parsed = pageFrom(await ask(SYSTEM_PROMPT, onePage(description) ? `${description}\n\n(Only one page wanted.)` : description));
    if (!parsed.success) throw new ClaudeError("That came back muddled. Try again.", 502);
    return Response.json({ site: aiPageToSite(parsed.data), reply: parsed.data.reply });
  });
}
