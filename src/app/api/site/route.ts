import { del } from "@vercel/blob";
import { disownLive } from "@/lib/accountStore";
import { jsonError } from "@/lib/publishShared";
import { VALID_ID, editKeyFor, keyMatches, newSiteId, sitePath } from "@/lib/liveSite";
import { readPage, type Lock } from "@/lib/siteLock";
import { storePage } from "@/lib/storePage";

/** A page this size is already far larger than anything the builder makes. */
const MAX_BYTES = 2_000_000;

type Body = { html?: string; title?: string; id?: string; editKey?: string };

async function readBody(request: Request): Promise<Body | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function checkHtml(html: unknown): string | null {
  if (typeof html !== "string" || !html.trim()) return null;
  if (Buffer.byteLength(html, "utf8") > MAX_BYTES) return null;
  return html;
}

/**
 * Put a site online: for the first time, or back at a link it had before. Only
 * this brings back one that was taken down; an update to it is refused.
 */
export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return jsonError("That request didn't make sense.");

  const html = checkHtml(body.html);
  if (!html) return jsonError("There's nothing to publish, or it's too big.");

  if (body.id !== undefined) {
    const refused = refuse(body);
    if (refused) return refused;
  }
  const id = body.id ?? newSiteId(typeof body.title === "string" ? body.title : "site");
  let lock: Lock | null = null;
  try {
    // Another browser may have put it up already, with a password on it.
    if (body.id !== undefined) lock = (await readPage(id))?.lock ?? null;
    await storePage(id, html, lock);
  } catch {
    return jsonError("Couldn't save the page. Try again in a moment.", 502);
  }

  return Response.json({
    id,
    locked: !!lock,
    editKey: editKeyFor(id),
    url: new URL(`/site/${id}`, request.url).toString(),
  });
}

/** Prove who made it, or say why not. */
function refuse(body: Body): Response | null {
  if (typeof body.id !== "string" || !VALID_ID.test(body.id)) {
    return jsonError("That isn't an address made here.");
  }
  return keyMatches(body.id, body.editKey)
    ? null
    : jsonError("Only the person who made this page can change it.", 403);
}

/** Replace the page at an address you already made. */
export async function PUT(request: Request) {
  const body = await readBody(request);
  if (!body) return jsonError("That request didn't make sense.");

  const refused = refuse(body);
  if (refused) return refused;
  const id = body.id!;

  const html = checkHtml(body.html);
  if (!html) return jsonError("There's nothing to publish, or it's too big.");

  try {
    // One that's been taken down stays down. Another browser with the site open
    // would otherwise put it straight back with its next edit.
    const page = await readPage(id);
    if (!page) return jsonError("That page has been taken down.", 410);
    await storePage(id, html, page.lock);
  } catch {
    return jsonError("Couldn't save the page. Try again in a moment.", 502);
  }
  return Response.json({ ok: true, url: new URL(`/site/${id}`, request.url).toString() });
}

/** Take a page down. Its address answers "nothing here" from then on. */
export async function DELETE(request: Request) {
  const body = await readBody(request);
  if (!body) return jsonError("That request didn't make sense.");
  const refused = refuse(body);
  if (refused) return refused;
  try {
    await del(sitePath(body.id!));
    await disownLive(body.id!);
  } catch {
    return jsonError("Couldn't take it down. Try again in a moment.", 502);
  }
  return Response.json({ ok: true });
}
