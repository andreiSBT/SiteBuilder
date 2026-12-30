import { claimLive, ownsLive } from "@/lib/accountStore";
import { fromHere, whoIs } from "@/lib/auth";
import { VALID_ID, currentKey, keyMatches } from "@/lib/liveSite";
import { jsonError } from "@/lib/publishShared";

/**
 * Tie a live page to an account.
 *
 * With its key: the page is now this account's. Without: if it already is, here
 * is the key — which is how a page made on one computer can be changed from
 * another, and how clearing a browser stops meaning losing the page.
 */
export async function POST(request: Request) {
  if (!fromHere(request)) return jsonError("Not from here.", 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError("That request didn't make sense.");
  }
  const id = typeof body?.id === "string" ? body.id : "";
  if (!VALID_ID.test(id)) return jsonError("That isn't an address made here.");

  try {
    const user = await whoIs(request);
    if (!user) return jsonError("Sign in first.", 401);
    if (body.editKey !== undefined) {
      if (!(await keyMatches(id, body.editKey))) return jsonError("That isn't this page's key.", 403);
      await claimLive(user.id, id);
      return Response.json({ ok: true });
    }
    if (!(await ownsLive(user.id, id))) return jsonError("That page isn't yours.", 403);
    return Response.json({ editKey: await currentKey(id) });
  } catch {
    return jsonError("Couldn't reach your account. Try again in a moment.", 503);
  }
}
