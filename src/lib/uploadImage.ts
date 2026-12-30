/** Wider than any page here gets, even on a sharp screen. */
const LONGEST_SIDE = 2000;
/** An SVG has no size of its own, so it's drawn this big: sharp as a logo. */
const SVG_SIDE = 1000;
const MAX_BYTES = 4_000_000;

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));

/**
 * An SVG, drawn as an ordinary picture.
 *
 * Logos often come as one, and it can't be stored as it is: served from here, it
 * could run scripts. Inside an <img> it can't. It's given a size first, because
 * one that only says its shape has none to draw at.
 */
async function drawSvg(file: Blob): Promise<ImageBitmap> {
  const root = new DOMParser().parseFromString(await file.text(), "image/svg+xml").documentElement;
  const box = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const width = box[2] || parseFloat(root.getAttribute("width") ?? "") || 300;
  const height = box[3] || parseFloat(root.getAttribute("height") ?? "") || 150;
  if (!root.hasAttribute("viewBox")) root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const scale = SVG_SIDE / Math.max(width, height);
  root.setAttribute("width", String(Math.max(1, Math.round(width * scale))));
  root.setAttribute("height", String(Math.max(1, Math.round(height * scale))));

  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" })
  );
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    return await createImageBitmap(picture);
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
    bitmap =
      file.type === "image/svg+xml"
        ? await drawSvg(file)
        : await createImageBitmap(file, { imageOrientation: "from-image" });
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
