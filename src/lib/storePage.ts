import { put } from "@vercel/blob";
import { sitePath } from "./liveSite";
import { withLock, type Lock } from "./siteLock";

/** Write a page to its address. The lock isn't optional, so nobody forgets there may be one. */
export async function storePage(id: string, html: string, lock: Lock | null) {
  await put(sitePath(id), withLock(html, lock), {
    access: "private",
    contentType: "text/html; charset=utf-8",
    allowOverwrite: true,
    addRandomSuffix: false,
    // Read back through our own route with the cache off, so an edit shows up
    // immediately rather than up to a minute later.
    cacheControlMaxAge: 0,
  });
}
