import { deleteCloud, listCloud, readCloud, writeCloud } from "@/lib/accountStore";
import { fromHere, whoIs, type Account } from "@/lib/auth";
import { jsonError } from "@/lib/publishShared";

/** Under Vercel's own limit on a request. */
const MAX_BYTES = 4_000_000;
const VALID_ID = /^[a-z0-9-]{1,60}$/;

/** Run something for whoever is signed in, and nobody else. */
async function signedIn(
  request: Request,
  run: (user: Account) => Promise<Response>
): Promise<Response> {
  if (request.method !== "GET" && !fromHere(request)) return jsonError("Not from here.", 403);
  try {
    const user = await whoIs(request);
    if (!user) return jsonError("Sign in first.", 401);
    const response = await run(user);
    response.headers.set("cache-control", "no-store");
    return response;
  } catch {
    return jsonError("Couldn't reach your account. Try again in a moment.", 503);
  }
}

/** What's in the account, or one project in full with `?id=`. */
export function GET(request: Request) {
  return signedIn(request, async (user) => {
    const id = new URL(request.url).searchParams.get("id");
    if (id === null) return Response.json({ projects: await listCloud(user.id) });
    const body = await readCloud(user.id, id);
    if (!body) return jsonError("That site isn't in your account.", 404);
    return new Response(body, { headers: { "content-type": "application/json" } });
  });
}

export function PUT(request: Request) {
  return signedIn(request, async (user) => {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BYTES) return jsonError("That site is too big.", 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return jsonError("That request didn't make sense.");
    }
    const { id, name, site, base } = body ?? {};
    if (typeof id !== "string" || !VALID_ID.test(id) || !Array.isArray(site?.pages)) {
      return jsonError("That isn't a site.");
    }
    const written = await writeCloud(user.id, {
      id,
      name: (typeof name === "string" ? name : "Untitled").replaceAll("\0", "").slice(0, 200),
      site: JSON.stringify(site),
      base: Number.isInteger(base) && base > 0 ? base : 0,
    });
    if (written.ok) return Response.json({ version: written.version });
    return written.why === "full"
      ? jsonError("Your account is full. Delete a site you don't need.", 507)
      : jsonError("It was changed somewhere else.", 409);
  });
}

export function DELETE(request: Request) {
  return signedIn(request, async (user) => {
    await deleteCloud(user.id, new URL(request.url).searchParams.get("id") ?? "");
    return Response.json({ ok: true });
  });
}
