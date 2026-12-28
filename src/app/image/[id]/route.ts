import { get } from "@vercel/blob";
import { imageAt } from "@/lib/imageStore";

/**
 * Serves an uploaded picture.
 *
 * A picture never changes once it's up, so unlike a page it can be cached. A
 * week rather than forever, so that one taken down does eventually go.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = () => new Response("Not found", { status: 404 });

  const image = imageAt(id);
  if (!image) return missing();
  try {
    const blob = await get(image.path, { access: "private" });
    if (!blob || blob.statusCode !== 200 || !blob.stream) return missing();
    return new Response(blob.stream, {
      headers: {
        "content-type": image.type,
        "cache-control": "public, max-age=604800, s-maxage=604800",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return missing();
  }
}
