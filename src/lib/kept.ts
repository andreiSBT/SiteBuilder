import { listProjects, notAnother, sameSite, saveProject, getProject, type SavedProject } from "./projects";
import { migrate } from "./site";
import type { Site } from "./types";

/**
 * What a saved site used to look like, and the sites that were deleted.
 *
 * In IndexedDB rather than with the sites themselves: localStorage stops at about
 * 5MB for everything, and a month of versions would crowd out the sites. Nothing
 * here is worth interrupting anybody for, so most of it fails quietly.
 */

export type Version = { key: number; project: string; at: number; site: Site };
export type Deleted = { id: string; name: string; at: number; site: Site; user?: string };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const KEEP_DAYS = 30;
/** While somebody works, one this often. Undo covers what happens in between. */
const EVERY = 10 * MINUTE;

const dayOf = (at: number) => new Date(at).toDateString();

/**
 * Which versions to let go of: any past their thirty days, and all but the last of
 * each day once that day is over. Without this, one busy week would be hundreds.
 */
export function tooMany(versions: { key: number; at: number }[], now: number): number[] {
  const lastOf = new Map<string, number>();
  const newestFirst = [...versions].sort((a, b) => b.at - a.at || b.key - a.key);
  return newestFirst
    .filter(({ key, at }) => {
      if (now - at > KEEP_DAYS * DAY) return true;
      const day = dayOf(at);
      if (!lastOf.has(day)) lastOf.set(day, key);
      return now - at > DAY && lastOf.get(day) !== key;
    })
    .map(({ key }) => key);
}

/** Where it's published and where its form sends aren't part of how it looked. */
const looks = (site: Site): Site => ({ ...site, published: undefined, inbox: undefined });

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const asked = indexedDB.open("sitebuilder", 1);
    asked.onupgradeneeded = () => {
      const versions = asked.result.createObjectStore("versions", { keyPath: "key", autoIncrement: true });
      versions.createIndex("project", ["project", "at"]);
      asked.result.createObjectStore("deleted", { keyPath: "id" });
    };
    asked.onsuccess = () => {
      // A later version of the app in another tab mustn't be left waiting for this one.
      asked.result.onversionchange = () => {
        asked.result.close();
        opening = null;
      };
      resolve(asked.result);
    };
    asked.onerror = () => reject(asked.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Resolves once it's really written, not just asked for. */
async function change(store: "versions" | "deleted", run: (store: IDBObjectStore) => void | Promise<void>) {
  const work = (await open()).transaction(store, "readwrite");
  const done = new Promise<void>((resolve, reject) => {
    work.oncomplete = () => resolve();
    work.onabort = work.onerror = () => reject(work.error);
  });
  await Promise.all([run(work.objectStore(store)), done]);
}

const ofProject = (project: string) => IDBKeyRange.bound([project, 0], [project, Infinity]);

/**
 * Keep the site as it is now, unless it's the same as last time or that was only
 * minutes ago. `always` skips the wait: for opening a site, pressing Save, and
 * just before something replaces it.
 */
export async function keepVersion(project: string, site: Site, always = false): Promise<void> {
  try {
    const now = Date.now();
    await change("versions", async (store) => {
      const last = await answer(store.index("project").openCursor(ofProject(project), "prev"));
      const newest = last?.value as Version | undefined;
      if (newest && ((!always && now - newest.at < EVERY) || sameSite(newest.site, looks(site)))) return;
      if (!site.pages.some((page) => page.blocks.length)) return;
      store.add({ project, at: now, site: looks(site) });
    });
  } catch {
    // Storage is off or full. The site itself is saved elsewhere.
  }
}

/** Newest first. */
export async function versionsOf(project: string): Promise<Version[]> {
  const store = (await open()).transaction("versions").objectStore("versions");
  const found: Version[] = await answer(store.index("project").getAll(ofProject(project)));
  const old = new Set(tooMany(found, Date.now()));
  return found
    .filter(({ key }) => !old.has(key))
    .reverse()
    .map((version) => ({ ...version, site: migrate(version.site) }));
}

/** Keep a site that's about to be deleted. Throws if it can't be. */
export async function putAside({ id, name, site, synced }: SavedProject): Promise<void> {
  await change("deleted", (store) => {
    store.put({ id, name, at: Date.now(), site, ...(synced && { user: synced.user }) } satisfies Deleted);
  });
}

/** Newest first. */
export async function listDeleted(): Promise<Deleted[]> {
  try {
    const store = (await open()).transaction("deleted").objectStore("deleted");
    const found: Deleted[] = await answer(store.getAll());
    // One that's in the list again came back from the account, or another tab.
    const here = new Set(listProjects().map((p) => p.id));
    return found
      .filter(({ id, at }) => Date.now() - at <= KEEP_DAYS * DAY && !here.has(id))
      .sort((a, b) => b.at - a.at)
      .map((one) => ({ ...one, site: migrate(one.site) }));
  } catch {
    return [];
  }
}

export const daysLeft = (at: number) => Math.max(1, Math.ceil((at + KEEP_DAYS * DAY - Date.now()) / DAY));

/**
 * Put a deleted site back in the list, with the id it had: that's what its older
 * versions are under. False if the browser has no room for it.
 */
export async function bringBack({ id, name, site }: Deleted): Promise<boolean> {
  if (!getProject(id) && !saveProject(notAnother(site), name, id)) return false;
  await change("deleted", (store) => void store.delete(id)).catch(() => {});
  return true;
}

async function dropVersions(which: (version: Version) => boolean) {
  await change("versions", async (store) => {
    // One at a time: all of them at once is every site there ever was, in memory.
    await new Promise<void>((resolve, reject) => {
      const walk = store.openCursor();
      walk.onerror = () => reject(walk.error);
      walk.onsuccess = () => {
        const at = walk.result;
        if (!at) return resolve();
        if (which(at.value)) at.delete();
        at.continue();
      };
    });
  });
}

/** For good, this time, and everything it used to look like too. */
export async function forgetDeleted(id: string): Promise<void> {
  await change("deleted", (store) => void store.delete(id));
  await dropVersions((version) => version.project === id);
}

/** An account is signing out of this browser, so nothing of its sites stays. */
export async function forgetKept(user: string, gone: string[]): Promise<void> {
  try {
    const ids = new Set(gone);
    const store = (await open()).transaction("deleted").objectStore("deleted");
    const deleted: Deleted[] = await answer(store.getAll());
    const theirs = deleted.filter((one) => one.user === user).map(({ id }) => id);
    await change("deleted", (all) => theirs.forEach((id) => all.delete(id)));
    theirs.forEach((id) => ids.add(id));
    await dropVersions((version) => ids.has(version.project));
  } catch {
    // Nothing was ever kept, then.
  }
}

/** Let go of what's had its time. Once each time the app opens is plenty. */
export async function tidyKept(): Promise<void> {
  try {
    const seen = new Map<string, { key: number; at: number }[]>();
    await dropVersions(({ key, project, at }) => {
      seen.set(project, [...(seen.get(project) ?? []), { key, at }]);
      return false;
    });
    const now = Date.now();
    const old = new Set([...seen.values()].flatMap((versions) => tooMany(versions, now)));
    if (old.size) await change("versions", (store) => old.forEach((key) => store.delete(key)));
    const store = (await open()).transaction("deleted").objectStore("deleted");
    const past = ((await answer(store.getAll())) as Deleted[]).filter(({ at }) => now - at > KEEP_DAYS * DAY);
    for (const { id } of past) await forgetDeleted(id);
  } catch {
    // Storage is off, so there's nothing to tidy.
  }
}
