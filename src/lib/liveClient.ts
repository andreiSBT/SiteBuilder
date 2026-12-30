import type { VisitDay, VisitSource } from "./visitStore";

/**
 * Talking to the live-site store from the browser.
 *
 * The edit key is kept in this browser only — never in the project, and never
 * in the exported page. Otherwise anyone you sent the .html to could overwrite
 * your live site.
 */
const keyStore = (id: string) => `sitebuilder:editkey:${id}`;

export function rememberKey(id: string, key: string) {
  try {
    localStorage.setItem(keyStore(id), key);
  } catch {
    // Without it, the site stays up but can't be updated from here.
  }
}

export function recallKey(id: string): string | null {
  try {
    return localStorage.getItem(keyStore(id));
  } catch {
    return null;
  }
}

/** Set once an account has been told this page is theirs. */
export const ownedStore = (id: string) => `sitebuilder:owned:${id}`;

/** What's at an address: a page, nothing, or something that isn't working right now. */
export type Found = "page" | "nothing" | "broken";

/**
 * Ask whether an address has a page. Throws words to show if it couldn't be asked.
 * `missing` is what this one says for "no such thing", besides the usual.
 */
export async function lookAt(url: string, missing: number[] = []): Promise<Found> {
  let said: { online?: boolean; status?: number };
  try {
    const response = await fetch(`/api/check?url=${encodeURIComponent(url)}`);
    if (!response.ok) throw new Error();
    said = await response.json();
  } catch {
    throw new Error("Couldn't check that address. Check your internet connection and try again.");
  }
  if (said.online) return "page";
  if (!said.status || [404, 410, ...missing].includes(said.status)) return "nothing";
  // Plenty of sites turn a program away and let people in, so refusing is an answer.
  return said.status < 500 ? "page" : "broken";
}

export type LiveSite = { id: string; editKey: string; url: string; locked?: boolean };

/**
 * One change to a page at a time. Every update is stored with the password the page
 * already has, so one sent just before a password was set could land after it, and
 * take it off again.
 */
let line: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const mine = line.then(run, run);
  line = mine.catch(() => {});
  return mine;
}

/** Put a site online, back at the link it had if it's had one. */
export async function createLiveSite(html: string, title: string, before?: string): Promise<LiveSite> {
  const editKey = before ? recallKey(before) : null;
  const response = await fetch("/api/site", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ html, title, ...(editKey && { id: before, editKey }) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error ?? "Couldn't put it online.");
  rememberKey(data.id, data.editKey);
  return data as LiveSite;
}

/**
 * Replace what's at an address. Returns false if this browser can't. `helping` is for
 * somebody else's site: there's no key then, and who's signed in is what counts.
 */
export async function updateLiveSite(id: string, html: string, helping = false): Promise<boolean> {
  const editKey = helping ? undefined : recallKey(id);
  if (!editKey && !helping) return false;
  const response = await inTurn(() =>
    fetch("/api/site", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, editKey, html }),
    })
  );
  return response.ok;
}

/** Put a password on a page, or take it off with null. Throws words to show. */
export async function lockLiveSite(id: string, password: string | null): Promise<void> {
  let response: Response;
  try {
    response = await inTurn(() =>
      fetch("/api/site/lock", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, editKey: recallKey(id), password }),
      })
    );
  } catch {
    throw new Error("Couldn't reach the page. Check your internet connection.");
  }
  if (response.ok) return;
  const data = await response.json().catch(() => null);
  throw new Error(data?.error ?? "Couldn't change the password.");
}

/** Take a page down. Throws words to show. The key stays, for putting it back. */
export async function removeLiveSite(id: string): Promise<void> {
  const response = await fetch("/api/site", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, editKey: recallKey(id) }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? "Couldn't take it down.");
  }
  // The account let go of it as well, so it has to be told again next time.
  localStorage.removeItem(ownedStore(id));
}

export type Visits = { days: VisitDay[]; sources: VisitSource[] };

/** Who's been to a page, day by day. Throws words to show. */
export async function fetchVisits(id: string): Promise<Visits> {
  let response: Response;
  try {
    response = await fetch("/api/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, editKey: recallKey(id) }),
    });
  } catch {
    throw new Error("Check your internet connection.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data?.days)) {
    throw new Error(data?.error ?? "Try again in a moment.");
  }
  return { days: data.days, sources: Array.isArray(data.sources) ? data.sources : [] };
}
