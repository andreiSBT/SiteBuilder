import { createHash, randomBytes } from "node:crypto";
import { list, put } from "@vercel/blob";
import { visitorKey } from "./aiBudget";

/** Under Vercel's 4.5MB limit on a request, with room to spare. */
export const MAX_IMAGE_BYTES = 4_000_000;

/**
 * There are no accounts, so there has to be some other reason one person can't
 * fill the store. Generous for making a site, useless as free file hosting.
 */
const PER_VISITOR_DAILY = 60;
const EVERYONE_DAILY = 600;

const TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
} as const;
type Extension = keyof typeof TYPES;

/** "2026-12-28-ab12cd34-0123456789abcdef.webp" */
const VALID_IMAGE = /^(\d{4}-\d{2}-\d{2})-([0-9a-f]{8})-([0-9a-f]{16})\.(jpg|png|webp|gif)$/;

/**
 * What a file really is, from its first few bytes.
 *
 * Never from its name or what the browser called it: these are served from the
 * builder's own address, where an HTML or SVG file pretending to be a picture
 * could run scripts.
 */
export function sniffImage(bytes: Uint8Array): Extension | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "webp";
  if (text(0, 6) === "GIF87a" || text(0, 6) === "GIF89a") return "gif";
  return null;
}

export function imageAt(id: string): { path: string; type: string } | null {
  const match = VALID_IMAGE.exec(id);
  if (!match) return null;
  const [, day, who, name, extension] = match;
  return {
    path: `images/${day}/${who}/${name}.${extension}`,
    type: TYPES[extension as Extension],
  };
}

/**
 * Who is uploading, for today only. The day is mixed in because this ends up in
 * the picture's address, and shouldn't tie one day's pictures to the next.
 */
function uploader(request: Request, day: string): string {
  return createHash("sha256").update(`${visitorKey(request)}:${day}`).digest("hex").slice(0, 8);
}

export type StoredImage = { ok: true; id: string } | { ok: false; reason: string };

export async function storeImage(
  request: Request,
  bytes: Uint8Array,
  extension: Extension,
  rationed: boolean
): Promise<StoredImage> {
  const day = new Date().toISOString().slice(0, 10);
  const who = uploader(request, day);

  // The pictures are their own tally: counting what's there can't drift from
  // the truth the way a separate counter could.
  if (rationed) {
    const { blobs } = await list({ prefix: `images/${day}/`, limit: EVERYONE_DAILY });
    if (blobs.length >= EVERYONE_DAILY) {
      return { ok: false, reason: "No more pictures can be added today. Try again tomorrow." };
    }
    const mine = blobs.filter((b) => b.pathname.startsWith(`images/${day}/${who}/`)).length;
    if (mine >= PER_VISITOR_DAILY) {
      return { ok: false, reason: `That's ${PER_VISITOR_DAILY} pictures today — more tomorrow.` };
    }
  }

  const id = `${day}-${who}-${randomBytes(8).toString("hex")}.${extension}`;
  const at = imageAt(id)!;
  await put(at.path, Buffer.from(bytes), {
    access: "private",
    contentType: at.type,
    addRandomSuffix: false,
  });
  return { ok: true, id };
}
