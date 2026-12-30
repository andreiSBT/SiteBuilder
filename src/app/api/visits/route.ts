import { VALID_ID, keyMatches } from "@/lib/liveSite";
import { jsonError } from "@/lib/publishShared";
import { sourcesOf, visitsTo } from "@/lib/visitStore";

/**
 * How many people have been to a page, for whoever can change it. A POST so that
 * the key isn't in an address, where logs would keep it.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = body?.id;
  const refused = () => jsonError("Only the person who made this page can see its visitors.", 403);
  if (typeof id !== "string" || !VALID_ID.test(id)) return refused();
  if (!process.env.DATABASE_URL) return jsonError("Visitors aren't counted here.", 503);
  try {
    if (!(await keyMatches(id, body.editKey))) return refused();
    const [days, sources] = await Promise.all([visitsTo(id), sourcesOf(id)]);
    return Response.json({ days, sources }, { headers: { "cache-control": "no-store" } });
  } catch {
    return jsonError("Couldn't get the numbers. Try again in a moment.", 502);
  }
}
