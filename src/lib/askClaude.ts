import { jsonError } from "./publishShared";
import { reserveBudget, settleBudget, visitorKey } from "./aiBudget";

/**
 * One question to Claude, with nothing attached that isn't needed to answer it.
 *
 * The Agent SDK authenticates with a Claude subscription rather than an API key:
 * a plan includes a monthly Agent SDK credit, and when that runs out requests
 * simply stop instead of quietly becoming a bill. On your own machine it uses
 * the login already sitting there. Deployed, it needs CLAUDE_CODE_OAUTH_TOKEN
 * (from `claude setup-token`) and stays off without one.
 */
const HAS_TOKEN = !!(process.env.CLAUDE_CODE_OAUTH_TOKEN || process.env.ANTHROPIC_API_KEY);
const IS_LOCAL = process.env.NODE_ENV !== "production";
export const AVAILABLE = IS_LOCAL || HAS_TOKEN;

/** The small, quick one. The work is short and spelled out, so it's enough. */
const MODEL = "claude-haiku-5-5";

export class ClaudeError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function ask(systemPrompt: string, prompt: string): Promise<{ text: string; cost: number }> {
  // Loaded here rather than at the top of the file: it's megabytes of runtime
  // that a deployment without a token can never use.
  const { query } = await import("@anthropic-ai/claude-agent-sdk");
  const run = query({
    prompt,
    options: {
      model: MODEL,
      systemPrompt,
      // `tools`, not `allowedTools`: that one only says which run without asking.
      tools: [],
      // Nor are those all of them: the connectors on the login this uses, like Canva,
      // joined in whenever they loaded fast enough. That was fifty thousand
      // tokens more, and it would reach for one instead of answering.
      strictMcpConfig: true,
      maxTurns: 1,
      // It thinks before answering whether or not it's told to, and that's paid for
      // by the word. Asked to keep it short, it spends about half as much.
      effort: "low",
      // Left to itself it asks a model to name the conversation, every time.
      title: "Blocky",
      persistSession: false,
      // A deployed function has no writable home directory, so point the
      // runtime's config at the one place it can write.
      env: IS_LOCAL ? process.env : { ...process.env, CLAUDE_CONFIG_DIR: "/tmp/claude" },
      // This project's own CLAUDE.md is about building Sitebuilder.
      settingSources: [],
    },
  });
  for await (const message of run) {
    if (message.type !== "result") continue;
    return { text: message.subtype === "success" ? message.result : "", cost: message.total_cost_usd };
  }
  return { text: "", cost: 0 };
}

/**
 * Do a job that takes one question, or sometimes two, inside the daily cap.
 *
 * Only the public site is rationed: on your own machine it's your own credit
 * and your own decision.
 */
export async function withClaude(
  request: Request,
  job: (ask: (system: string, prompt: string) => Promise<string>) => Promise<Response>
): Promise<Response> {
  if (!IS_LOCAL) {
    const verdict = await reserveBudget(visitorKey(request));
    if (!verdict.ok) return jsonError(verdict.reason, 429);
  }
  let spent = 0;
  try {
    return await job(async (system, prompt) => {
      const { text, cost } = await ask(system, prompt);
      spent += cost;
      if (!text) throw new ClaudeError("Claude couldn't do that one. Try saying it differently.", 502);
      return text;
    });
  } catch (error) {
    if (error instanceof ClaudeError) return jsonError(error.message, error.status);
    const detail = error instanceof Error ? error.message : "";
    if (/auth|login|credential|unauthor/i.test(detail)) {
      return jsonError("Claude isn't signed in here. Run `claude` once in a terminal.", 401);
    }
    return jsonError("Couldn't reach Claude.", 502);
  } finally {
    // Whatever went wrong, it was still paid for.
    if (!IS_LOCAL && spent > 0) await settleBudget(spent);
  }
}
