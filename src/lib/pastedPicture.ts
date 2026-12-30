import { uploadImage } from "./uploadImage";

/** What was on the clipboard, as far as a picture goes. */
export type Pasted = { file: Blob | null; html: string; text: string };

/** The picture itself, or where on the web it is. */
export type Picture = Blob | string;

const LOOKS_LIKE_ONE = /^https?:\/\/\S+\.(?:png|jpe?g|jfif|gif|webp)(?:[?#]\S*)?$/i;
const USABLE = /^(?:https?:\/\/|data:image\/)/i;

export function readClipboard(data: DataTransfer | null): Pasted {
  const file = Array.from(data?.files ?? []).find((f) => f.type.startsWith("image/")) ?? null;
  return { file, html: data?.getData("text/html") ?? "", text: data?.getData("text/plain") ?? "" };
}

/**
 * The picture in what was pasted, if there is one.
 *
 * "Copy image" gives the picture. Copying a piece of a page gives only its HTML,
 * with the picture's address in it, and "Copy image address" only the address.
 */
export function pictureIn({ file, html, text }: Pasted): Picture | null {
  if (file) return file;
  if (/<img\b/i.test(html)) {
    // Parsed on its own, where nothing in it loads or runs.
    for (const img of new DOMParser().parseFromString(html, "text/html").images) {
      const src = img.getAttribute("src") ?? "";
      if (USABLE.test(src)) return src;
    }
  }
  const address = text.trim();
  return LOOKS_LIKE_ONE.test(address) ? address : null;
}

/** Put it where our own pictures are, so it stays when the page it came from goes. */
export async function keepPicture(picture: Picture): Promise<string> {
  if (typeof picture !== "string") return uploadImage(picture);
  if (/^data:/i.test(picture)) return uploadImage(await (await fetch(picture)).blob());
  let response: Response;
  try {
    response = await fetch("/api/image/web", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: picture }),
    });
  } catch {
    throw new Error("Couldn't get the picture. Check your internet connection.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.url !== "string") throw new Error(data?.error ?? "Couldn't get that picture.");
  return data.url;
}
