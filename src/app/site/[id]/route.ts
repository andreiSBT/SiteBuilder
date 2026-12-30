import { after } from "next/server";
import { VALID_ID } from "@/lib/liveSite";
import {
  MAX_PASSWORD,
  forgetTries,
  hasPass,
  lockedPage,
  mayTry,
  opens,
  passCookie,
  readPage,
} from "@/lib/siteLock";
import { arrival, countVisit, type Arrival } from "@/lib/visitStore";

const MISSING = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Page not found</title>
<style>body{font:16px/1.6 system-ui,sans-serif;margin:0;display:grid;place-items:center;
height:100vh;color:#334155;text-align:center;padding:24px}p{color:#64748b;max-width:24em}</style>
</head><body><div><h1>Nothing here</h1>
<p>This address doesn't have a page on it. It may have been taken down, or the link may be
wrong.</p></div></body></html>`;

/**
 * What a published page is allowed to do.
 *
 * Anyone can publish any HTML, and it's served from the same address as the
 * builder — so without this, a page's scripts could read the builder's
 * localStorage: saved sites, edit keys, remembered GitHub and Vercel tokens.
 * Leaving out `allow-same-origin` gives the page an origin of its own, with
 * nothing in it. Never add it. Scripts are for switching pages, and popups for
 * links opened in a new tab, which shouldn't inherit any of this.
 */
const SANDBOX = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox";

const notFound = () =>
  new Response(MISSING, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8" },
  });

/** Ours rather than somebody's site, so it runs nothing and can only post back here. */
const askPassword = (how: Arrival, wrong?: string, status = 200) =>
  new Response(lockedPage(how.from, how.mine, wrong), {
    // Not a 401: the app asks whether the page answers, and it does.
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
    },
  });

/** Once the page is on its way, so nobody waits for it or misses out if it fails. */
const count = (request: Request, id: string, how: Arrival) =>
  after(() => countVisit(request, id, how).catch((e) => console.error("Visit not counted:", e)));

/**
 * Serves a published site.
 *
 * Read with the cache off so an edit is visible immediately — a cached read can
 * be up to a minute behind, which would make a page look broken right after
 * it was changed.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!VALID_ID.test(id)) return notFound();

  try {
    const page = await readPage(id);
    if (!page) return notFound();
    const how = arrival(request);
    if (page.lock && !hasPass(request, id, page.lock)) return askPassword(how);
    count(request, id, how);
    return new Response(page.html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "content-security-policy": SANDBOX,
        ...(page.lock && { "x-robots-tag": "noindex" }),
      },
    });
  } catch {
    return notFound();
  }
}

/** Somebody typed a password. The right one sends them to the page itself. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!VALID_ID.test(id)) return notFound();

  const form = await request.formData().catch(() => null);
  const said = (name: string) => {
    const value = form?.get(name);
    return typeof value === "string" ? value : "";
  };
  const how = { from: said("from").slice(0, 100), mine: said("mine") === "1" };
  try {
    const page = await readPage(id);
    if (!page) return notFound();
    const inside = { location: `/site/${id}`, "cache-control": "no-store" };
    if (!page.lock) return new Response(null, { status: 303, headers: inside });

    const password = said("password");
    if (!password) return askPassword(how, "Type the password first.");
    if (!(await mayTry(request, id))) {
      return askPassword(how, "That's a lot of guesses. Try again in an hour.", 429);
    }
    if (password.length > MAX_PASSWORD || !(await opens(page.lock, password))) {
      return askPassword(how, "That isn't it. Check it and try again.", 403);
    }
    // Here, because the page they're sent to looks like it was opened from this one.
    count(request, id, how);
    after(() => forgetTries(request, id).catch(() => {}));
    return new Response(null, {
      status: 303,
      headers: { ...inside, "set-cookie": passCookie(request, id, page.lock) },
    });
  } catch {
    return askPassword(how, "Something went wrong here. Try again in a moment.", 502);
  }
}
