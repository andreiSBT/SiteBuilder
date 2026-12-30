import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getPool } from "./db";
import { projectSlug } from "./publishShared";

/** Where a site's page lives in the blob store. */
export const sitePath = (id: string) => `sites/${id}.html`;

/** Ids are used in a storage path, so nothing but these characters is allowed. */
export const VALID_ID = /^[a-z0-9][a-z0-9-]{1,59}$/;

export function newSiteId(title: string): string {
  const slug = projectSlug(title).slice(0, 40).replace(/-+$/, "");
  return `${slug || "site"}-${randomBytes(3).toString("hex")}`;
}

/**
 * The key that proves you're the one who made a site.
 *
 * Derived from the id with a server-side secret rather than stored, so there's
 * no key sitting anywhere to be read, and nothing to keep in step with the
 * page itself. `turn` is for a page that was handed to somebody else: a number
 * that goes into the key, so the last owner's stops working.
 */
export function editKeyFor(id: string, turn = 0): string {
  const secret = process.env.SITE_EDIT_SECRET;
  if (!secret) throw new Error("SITE_EDIT_SECRET is not set");
  return createHmac("sha256", secret).update(turn ? `${id}#${turn}` : id).digest("hex").slice(0, 32);
}

/** The key a page has now. Throws if the database can't be asked. */
export async function currentKey(id: string): Promise<string> {
  if (!process.env.DATABASE_URL) return editKeyFor(id);
  const { rows } = await getPool().query(`select turn from live_keys where id = $1`, [id]);
  return editKeyFor(id, rows[0]?.turn ?? 0);
}

/** Throws rather than guess: an old key could be somebody who gave the page away. */
export async function keyMatches(id: string, key: unknown): Promise<boolean> {
  if (typeof key !== "string" || key.length !== 32) return false;
  const expected = Buffer.from(await currentKey(id));
  const given = Buffer.from(key);
  // Same length by construction, but compare in constant time anyway.
  return expected.length === given.length && timingSafeEqual(expected, given);
}
