import { fromHere } from "@/lib/auth";
import { MAX_IMAGE_BYTES, sniffImage, storeImage } from "@/lib/imageStore";
import { fetchPublic } from "@/lib/publicFetch";
import { jsonError } from "@/lib/publishShared";

const INSTEAD = "Right-click the picture, choose “Copy image”, and paste that.";

/**
 * Keep a copy of a picture that's somewhere on the web.
 *
 * The browser isn't allowed to read another site's picture, only to show it. Showing
 * it from there would work until they moved it, and many sites won't have it.
 */
export async function POST(request: Request) {
  if (!fromHere(request)) return jsonError("Not from here.", 403);
  const body = await request.json().catch(() => null);
  if (typeof body?.url !== "string" || body.url.length > 4000) return jsonError("That isn't a picture's address.");

  const bytes = await fetchPublic(body.url, MAX_IMAGE_BYTES, "image/webp,image/png,image/jpeg,image/gif");
  if (!bytes) return jsonError(`That site wouldn't hand the picture over, or it's too big. ${INSTEAD}`, 422);
  const extension = sniffImage(bytes);
  if (!extension) return jsonError(`That isn't a kind of picture this can use. ${INSTEAD}`, 415);

  try {
    const stored = await storeImage(request, bytes, extension, process.env.NODE_ENV === "production");
    if (!stored.ok) return jsonError(stored.reason, 429);
    return Response.json({ url: new URL(`/image/${stored.id}`, request.url).toString() });
  } catch {
    return jsonError("Couldn't save the picture. Try again in a moment.", 502);
  }
}
