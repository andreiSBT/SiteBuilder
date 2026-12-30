import type { VisitDay } from "./visitStore";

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

export type LiveSite = { id: string; editKey: string; url: string };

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

/** Replace what's at an address. Returns false if this browser can't. */
export async function updateLiveSite(id: string, html: string): Promise<boolean> {
  const editKey = recallKey(id);
  if (!editKey) return false;
  const response = await fetch("/api/site", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, editKey, html }),
  });
  return response.ok;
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

/** Who's been to a page, day by day. Throws words to show. */
export async function fetchVisits(id: string): Promise<VisitDay[]> {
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
  return data.days;
}
