import { migrate, newId } from "./site";
import type { Site } from "./types";

const KEY = "sitebuilder:projects:v1";

export type SavedProject = {
  id: string;
  name: string;
  updatedAt: number;
  site: Site;
  /** The copy in an account this matches, if it's ever been in one. */
  synced?: { user: string; version: number };
  /** Changed here since then. */
  dirty?: boolean;
  /** Several people work on it. `owner` is null when it's this person's own. */
  team?: { owner: string | null; people: number };
  /** For one of those: the site as it was last the same here and in the account. */
  base?: Site;
};

function readAll(): SavedProject[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string")
      .map((p) => ({
        id: p.id,
        name: typeof p.name === "string" ? p.name : "Untitled",
        updatedAt: Number(p.updatedAt) || 0,
        site: migrate(p.site),
        ...(typeof p.synced?.user === "string" && Number.isInteger(p.synced.version)
          ? { synced: { user: p.synced.user, version: p.synced.version }, dirty: !!p.dirty }
          : {}),
        ...(p.team && Number.isInteger(p.team.people)
          ? { team: { owner: typeof p.team.owner === "string" ? p.team.owner : null, people: p.team.people } }
          : {}),
        ...(p.team && p.base ? { base: migrate(p.base) } : {}),
      }));
  } catch {
    return [];
  }
}

export function writeAll(projects: SavedProject[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(projects));
    return true;
  } catch {
    // Almost always the ~5MB localStorage quota.
    return false;
  }
}

/** Compared as they'd be stored: `undefined` and missing are the same thing. */
export const sameSite = (a: Site, b: Site) =>
  JSON.stringify(migrate(a)) === JSON.stringify(migrate(b));

/** Newest first. */
export function listProjects(): SavedProject[] {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getProject(id: string): SavedProject | undefined {
  return readAll().find((p) => p.id === id);
}

/**
 * Save under an existing id, or create a new one. Returns the id, or null if
 * the browser refused to store it.
 */
export function saveProject(site: Site, name: string, id?: string): string | null {
  const projects = readAll();
  const projectId = id ?? newId("proj");
  const at = projects.findIndex((p) => p.id === projectId);
  const before = projects[at];
  // Opening a site isn't changing it, and an account would send it round again.
  if (before && before.name === name && sameSite(before.site, site)) return projectId;
  const entry: SavedProject = { ...before, id: projectId, name, updatedAt: Date.now(), site };
  if (entry.synced) entry.dirty = true;
  if (at === -1) projects.push(entry);
  else projects[at] = entry;
  return writeAll(projects) ? projectId : null;
}

export function deleteProject(id: string): void {
  writeAll(readAll().filter((p) => p.id !== id));
}

/**
 * A copy starts out unpublished, with a contact form of its own. Otherwise both
 * would think the same live page was theirs, and editing either would overwrite
 * it; and messages for one would turn up under the other.
 */
export function copyOf(site: Site): Site {
  return { ...structuredClone(site), title: `${site.title} copy`, published: undefined, inbox: undefined };
}

/** Whose link or messages they are when two sites claim them. Lowest wins. */
const claim = (site: Site) =>
  (site.published?.live ? 0 : 2) + (/ (copy|\(from this browser\))$/.test(site.title) ? 1 : 0);

/**
 * Is this site sending its messages to an inbox that's really another one's?
 * Copies used to keep the original's, so there are pairs like that about.
 */
export function borrowsInbox(site: Site, id: string | null, projects: SavedProject[]): boolean {
  if (!site.inbox) return false;
  return projects.some((p) => {
    if (p.id === id || p.site.inbox !== site.inbox) return false;
    const difference = claim(p.site) - claim(site);
    return difference < 0 || (difference === 0 && p.id < (id ?? "~"));
  });
}

/** A site opened from a file, without the link or inbox of one that's here already. */
export function notAnother(site: Site): Site {
  const here = listProjects();
  const live = site.published?.live?.id;
  return {
    ...site,
    published: live && here.some((p) => p.site.published?.live?.id === live) ? undefined : site.published,
    inbox: here.some((p) => p.site.inbox === site.inbox) ? undefined : site.inbox,
  };
}

export function duplicateProject(id: string): string | null {
  const source = getProject(id);
  if (!source) return null;
  return saveProject(copyOf(source.site), `${source.name} copy`);
}

/** "just now", "5 min ago", "2 days ago" — for the saved-sites list. */
export function timeAgo(ts: number): string {
  const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
