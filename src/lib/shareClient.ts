import type { Invite, LinkKind, Person } from "./shareStore";

export type Shares = { people: Person[]; links: Partial<Record<LinkKind, number>> };

/** Throws words to show. */
async function ask<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("Couldn't get through. Check your internet connection.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "That didn't work. Try again in a moment.");
  return data as T;
}

export const sharesOf = (id: string) => ask<Shares>(`/api/shares?id=${encodeURIComponent(id)}`);

/** After the #, so it's never sent to a server or kept in its logs. */
const MARK = "#invite=";

export async function makeLink(id: string, kind: LinkKind): Promise<string> {
  const { token } = await ask<{ token: string }>("/api/shares", "POST", { id, kind });
  return `${window.location.origin}/${MARK}${token}`;
}

export const cancelLink = (id: string, kind: LinkKind) => ask("/api/shares", "DELETE", { id, kind });
export const removePerson = (id: string, person: string) => ask("/api/shares", "DELETE", { id, person });
export const lookAtLink = (token: string) => ask<Invite>("/api/shares/open", "POST", { token });
export const acceptLink = (token: string) => ask<{ id: string }>("/api/shares/open", "PUT", { token });

const KEY = "sitebuilder:invite:v1";

/**
 * The invitation somebody arrived with, if they did. It's kept until it's answered,
 * because signing in goes by way of Google and comes back without it.
 */
export function takeInvite(): string | null {
  try {
    const { hash, pathname, search } = window.location;
    if (hash.startsWith(MARK)) {
      localStorage.setItem(KEY, hash.slice(MARK.length));
      window.history.replaceState(null, "", pathname + search);
    }
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function forgetInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // It was never kept.
  }
}
