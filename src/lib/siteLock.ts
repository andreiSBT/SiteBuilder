import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { get } from "@vercel/blob";
import { visitorKey } from "./aiBudget";
import { getPool } from "./db";
import { sitePath } from "./liveSite";

/**
 * A password on a published page.
 *
 * It's written on the first line of the stored page, as a hash, rather than in the
 * database: the page can't be served without reading it, it can't get out of step,
 * and pages without one don't come to depend on the database being up.
 */
export type Lock = { salt: string; hash: string };

const LOCK = /^<!--sb-lock ([0-9a-f]{32}) ([0-9a-f]{64})-->\n/;

export const MIN_PASSWORD = 6;
export const MAX_PASSWORD = 100;

const hashOf = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFC"), salt, 32, (error, key) => (error ? reject(error) : resolve(key)))
  );

export async function makeLock(password: string): Promise<Lock> {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: (await hashOf(password, salt)).toString("hex") };
}

export async function opens(lock: Lock, password: string): Promise<boolean> {
  return timingSafeEqual(await hashOf(password, lock.salt), Buffer.from(lock.hash, "hex"));
}

/** Tell a stored page from the lock on it. */
export function splitLock(stored: string): { lock: Lock | null; html: string } {
  const found = stored.match(LOCK);
  if (!found) return { lock: null, html: stored };
  return { lock: { salt: found[1], hash: found[2] }, html: stored.slice(found[0].length) };
}

/** Whatever was sent, only the lock given here ends up on it. */
export const withLock = (html: string, lock: Lock | null) => {
  let bare = html;
  while (LOCK.test(bare)) bare = splitLock(bare).html;
  return lock ? `<!--sb-lock ${lock.salt} ${lock.hash}-->\n${bare}` : bare;
};

/** The page at an address, or null if there isn't one. Throws if it couldn't be asked. */
export async function readPage(id: string): Promise<{ lock: Lock | null; html: string } | null> {
  const blob = await get(sitePath(id), { access: "private", useCache: false });
  if (!blob || blob.statusCode !== 200 || !blob.stream) return null;
  return splitLock(await new Response(blob.stream).text());
}

const COOKIE = "sb_open";
const COOKIE_DAYS = 30;

/** Made from the hash, so a new password shuts out everyone who had the old one. */
function pass(id: string, lock: Lock): string {
  const secret = process.env.SITE_EDIT_SECRET;
  if (!secret) throw new Error("SITE_EDIT_SECRET is not set");
  return createHmac("sha256", secret).update(`open:${id}:${lock.salt}:${lock.hash}`).digest("hex");
}

export function hasPass(request: Request, id: string, lock: Lock): boolean {
  const given = (request.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .filter((part) => part.startsWith(`${COOKIE}=`))
    .map((part) => Buffer.from(part.slice(COOKIE.length + 1)));
  const expected = Buffer.from(pass(id, lock));
  return given.some((one) => one.length === expected.length && timingSafeEqual(one, expected));
}

/** Sent to this one page and no other, and no script can read it. */
export function passCookie(request: Request, id: string, lock: Lock): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${pass(id, lock)}; Path=/site/${id}; Max-Age=${COOKIE_DAYS * 86_400}; HttpOnly; SameSite=Lax${secure}`;
}

/** Guesses one person gets at one page in an hour. */
const TRIES = 10;

/**
 * Count a guess before looking at it, so that many sent at once are all counted.
 * False once they've had too many. Without a database there's nowhere to count.
 */
export async function mayTry(request: Request, id: string): Promise<boolean> {
  if (!process.env.DATABASE_URL) return true;
  try {
    const { rows } = await getPool().query(
      `insert into unlock_tries (site_id, visitor, hour, tries) values ($1, $2, date_trunc('hour', now()), 1)
       on conflict (site_id, visitor, hour) do update set tries = unlock_tries.tries + 1
       returning tries`,
      [id, visitorKey(request)]
    );
    if (rows[0].tries === 1) {
      await getPool().query(`delete from unlock_tries where hour < now() - interval '2 hours'`);
    }
    return rows[0].tries <= TRIES;
  } catch (error) {
    // The password still has to be right.
    console.error("Guess not counted:", error);
    return true;
  }
}

export async function forgetTries(request: Request, id: string) {
  if (!process.env.DATABASE_URL) return;
  await getPool().query(`delete from unlock_tries where site_id = $1 and visitor = $2`, [id, visitorKey(request)]);
}

const attr = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * What everyone else sees. It says nothing about the page behind it, not even its
 * name. `from` and `mine` remember how somebody got here, for the visitor count.
 */
export function lockedPage(from: string, mine: boolean, wrong?: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>This page has a password</title>
<style>
:root{color-scheme:light dark}
body{font:16px/1.5 system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f8fafc;color:#0f172a}
form{box-sizing:border-box;width:min(22rem,100vw);padding:24px}
h1{font-size:1.4rem;line-height:1.25;margin:0 0 6px}p{margin:0 0 20px;color:#475569}
label{display:block;font-size:.875rem;font-weight:600;margin-bottom:6px}
input,button{box-sizing:border-box;width:100%;font:inherit;padding:11px 13px;border-radius:8px}
input{border:1px solid #94a3b8;background:#fff;color:inherit}
button{margin-top:12px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer}
:focus-visible{outline:3px solid #a5b4fc;outline-offset:1px}
.wrong{margin:8px 0 0;color:#be123c;font-size:.9rem}
@media(prefers-color-scheme:dark){body{background:#0f172a;color:#f1f5f9}p{color:#94a3b8}input{background:#1e293b;border-color:#475569}.wrong{color:#fda4af}}
</style></head><body>
<form method="post"><h1>This page has a password</h1>
<p>Whoever sent you the link can tell you what it is.</p>
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" maxlength="${MAX_PASSWORD}" autofocus${
    wrong ? ' aria-invalid="true" aria-describedby="wrong"' : ""
  }>
${wrong ? `<p class="wrong" id="wrong" role="alert">${attr(wrong)}</p>` : ""}
<input type="hidden" name="from" value="${attr(from)}"><input type="hidden" name="mine" value="${mine ? "1" : ""}">
<button>Open the page</button></form></body></html>`;
}
