/**
 * A whole site, carried inside a link.
 *
 * The page is compressed and written into the URL's fragment (the part after
 * `#`). Nothing is stored anywhere: no account, no database, no expiry, and no
 * bill. The trade-off is a long link — a few thousand characters.
 *
 * None are made any more, since a site has one link. The ones already sent were
 * promised to work forever, so they're still read.
 *
 * Fragments are never sent to the server, so the site never leaves the two
 * browsers that open the link.
 */

const PREFIX = "s1";

function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function unpack(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read a site back out of a link's fragment. Returns null if it isn't one. */
export async function decodeSiteLink(fragment: string): Promise<string | null> {
  const raw = fragment.replace(/^#/, "");
  const [version, payload] = raw.split(".");
  if (version !== PREFIX || !payload) return null;
  try {
    const bytes = await unpack(fromBase64Url(payload));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}
