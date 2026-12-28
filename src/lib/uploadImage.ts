/** Wider than any page here gets, even on a sharp screen. */
const LONGEST_SIDE = 2000;
const MAX_BYTES = 4_000_000;

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));

/**
 * Redraw a picture at a sensible size.
 *
 * Phone photos are far bigger than a page needs. Even a small one is redrawn,
 * because that's also what drops the hidden details a camera writes into it —
 * including, often, the spot where it was taken.
 */
async function shrink(file: Blob): Promise<Blob> {
  // Redrawing an animation would keep only its first frame.
  if (file.type === "image/gif") return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser can't read that picture. Try saving it as a JPEG or PNG first.");
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  // Not every browser can write WebP, and one that can't hands back a PNG
  // without saying so. That's right for a logo with a see-through background,
  // and enormous for a photo.
  const webp = await toBlob(canvas, "image/webp");
  if (webp?.type === "image/webp" || (webp && file.type === "image/png")) return webp;
  const jpeg = await toBlob(canvas, "image/jpeg");
  if (!jpeg) throw new Error("That picture couldn't be read.");
  return jpeg;
}

/** Shrink a picture, store it, and return its address. Throws words to show. */
export async function uploadImage(file: Blob): Promise<string> {
  const small = await shrink(file);
  if (small.size > MAX_BYTES) throw new Error("That picture is too big. Try a smaller one.");

  let response: Response;
  try {
    response = await fetch("/api/image", { method: "POST", body: small });
  } catch {
    throw new Error("Couldn't send the picture. Check your internet connection.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.url !== "string") {
    throw new Error(data?.error ?? "Couldn't save the picture.");
  }
  return data.url;
}
