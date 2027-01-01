import { fromHere, whoIs } from "@/lib/auth";
import { claimInboxes, createInbox, createLooseInbox } from "@/lib/inboxStore";
import { jsonError } from "@/lib/publishShared";
import { signedIn } from "@/lib/signedIn";

/**
 * Somewhere for a site's contact form or stars to send to.
 *
 * Without an account it's nobody's yet, and comes with a key that makes it
 * somebody's later. That's enough for stars: the average is on the page.
 */
export async function POST(request: Request) {
  if (!fromHere(request)) return jsonError("Not from here.", 403);
  const body = await request.json().catch(() => null);
  const name = (typeof body?.name === "string" ? body.name.replaceAll("\0", "").slice(0, 200) : "") || "Untitled";
  const headers = { "cache-control": "no-store" };
  try {
    const user = await whoIs(request);
    if (user) return Response.json({ id: await createInbox(user.id, name) }, { headers });
    const made = await createLooseInbox(request, name);
    return made ? Response.json(made, { headers }) : jsonError("That's a lot for one day.", 429);
  } catch {
    return jsonError("Couldn't make one. Try again in a moment.", 503);
  }
}

/** Take the ones made before signing in. */
export function PATCH(request: Request) {
  return signedIn(request, async (user) => {
    const body = await request.json().catch(() => null);
    const claims = (Array.isArray(body?.claims) ? body.claims.slice(0, 200) : []).filter(
      (c: unknown): c is { id: string; key: string } =>
        !!c && typeof (c as { id?: unknown }).id === "string" && typeof (c as { key?: unknown }).key === "string"
    );
    await claimInboxes(user.id, claims);
    return Response.json({ ok: true });
  });
}
