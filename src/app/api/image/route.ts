import { MAX_IMAGE_BYTES, sniffImage, storeImage } from "@/lib/imageStore";
import { jsonError } from "@/lib/publishShared";

const TOO_BIG = "That picture is too big. Try a smaller one.";

/** Keep a picture, and say where it lives. The body is the file itself. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES) {
    return jsonError(TOO_BIG, 413);
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) return jsonError(TOO_BIG, 413);

  const extension = sniffImage(bytes);
  if (!extension) return jsonError("That isn't a picture this can use. Try a JPEG or PNG.", 415);

  try {
    // On your own machine it's your own store and your own decision.
    const rationed = process.env.NODE_ENV === "production";
    const stored = await storeImage(request, bytes, extension, rationed);
    if (!stored.ok) return jsonError(stored.reason, 429);
    return Response.json({ url: new URL(`/image/${stored.id}`, request.url).toString() });
  } catch {
    return jsonError("Couldn't save the picture. Try again in a moment.", 502);
  }
}
