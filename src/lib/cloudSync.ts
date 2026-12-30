import { listProjects, sameSite, writeAll, type SavedProject } from "./projects";
import { migrate, newId } from "./site";
import type { Site } from "./types";
import { putAside } from "./kept";
import { mergeWhole } from "./merge";
import { ownedStore, recallKey, rememberKey } from "./liveClient";

/**
 * Keeping the sites in this browser and the ones in an account the same.
 *
 * The browser's copy is still the one being worked on, so everything carries on
 * without a connection. Each site remembers which version in the account it
 * matches, and whether it's been changed since, which is enough to tell "newer
 * there" from "newer here" from "both" without trusting anybody's clock.
 */

type Cloud = {
  id: string;
  name: string;
  version: number;
  updatedAt: number;
  /** Whose it is, when it's somebody else's, and how many work on it. */
  owner?: string | null;
  people?: number;
};
type Full = { name: string; version: number; site: Site };

const teamOf = ({ owner, people }: Cloud): SavedProject["team"] =>
  owner || (people ?? 1) > 1 ? { owner: owner ?? null, people: people ?? 1 } : undefined;

export type Plan = {
  /** Newer in the account, or only there. */
  fetch: Cloud[];
  /** Newer here, or only here. */
  push: { id: string; base: number }[];
  /** Deleted from another computer, and untouched here since. */
  remove: string[];
};

export function planSync(local: SavedProject[], cloud: Cloud[], user: string): Plan {
  const plan: Plan = { fetch: [], push: [], remove: [] };
  const here = new Map(local.map((p) => [p.id, p]));
  const there = new Set(cloud.map((c) => c.id));

  for (const c of cloud) {
    const mine = here.get(c.id);
    if (mine?.synced && mine.synced.user !== user) continue;
    if (!mine || mine.synced?.version !== c.version) plan.fetch.push(c);
    else if (mine.dirty) plan.push.push({ id: c.id, base: c.version });
  }
  for (const p of local) {
    if (there.has(p.id)) continue;
    // Somebody else signed in here before. Theirs stays theirs.
    if (p.synced && p.synced.user !== user) continue;
    // Off somebody else's site, or it's gone. Nothing of it was theirs to keep.
    if (p.synced && (!p.dirty || p.team?.owner)) plan.remove.push(p.id);
    else plan.push.push({ id: p.id, base: 0 });
  }
  return plan;
}

/**
 * Put a site from the account into this browser's list. If the one here has
 * been changed as well, both are kept: this one steps aside under a new id,
 * because there's no telling which of the two somebody would rather lose.
 */
export function takeCloud(
  local: SavedProject[],
  cloud: Cloud,
  full: Full,
  user: string
): { projects: SavedProject[]; movedTo?: string; merged?: boolean } {
  const team = teamOf(cloud);
  const entry: SavedProject = {
    id: cloud.id,
    name: full.name,
    updatedAt: cloud.updatedAt,
    site: migrate(full.site),
    synced: { user, version: full.version },
    dirty: false,
    ...(team && { team, base: migrate(full.site) }),
  };
  const at = local.findIndex((p) => p.id === cloud.id);
  if (at === -1) return { projects: [...local, entry] };

  const projects = [...local];
  const mine = projects[at];
  projects[at] = entry;
  const changedHere = mine.synced ? mine.dirty : true;
  if (!changedHere || sameSite(mine.site, entry.site)) return { projects };

  // People working together would end up with a copy each. What this one was changed
  // from is known, so both changes can go in.
  if (team && mine.base) {
    const site = mergeWhole(mine.base, entry.site, mine.site);
    projects[at] = { ...entry, site, name: site.title, dirty: !sameSite(site, entry.site) };
    return { projects, merged: true };
  }

  const movedTo = newId("proj");
  projects.push({
    id: movedTo,
    name: `${mine.name} (from this browser)`,
    updatedAt: mine.updatedAt,
    // Two sites can't share a link, or a contact form's messages.
    site: { ...mine.site, title: `${mine.site.title} (from this browser)`, published: undefined, inbox: undefined },
  });
  return { projects, movedTo };
}

export type SyncChange =
  | { id: string; what: "replaced" }
  | { id: string; what: "moved"; to: string }
  | { id: string; what: "removed" }
  /** Its new owner said yes. */
  | { id: string; what: "handed"; name: string };

async function ask(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init);
  if (!response.ok && response.status !== 409) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? "Couldn't reach your account.");
  }
  return response;
}

const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Make sure pages put online from here can be changed from anywhere. */
async function shareKeys(user: string) {
  for (const project of listProjects()) {
    const id = project.site.published?.live?.id;
    // Somebody else's page is changed by being on its site, not with its key.
    if (!id || project.synced?.user !== user || project.team?.owner) continue;
    const key = recallKey(id);
    if (key && localStorage.getItem(ownedStore(id)) === user) continue;
    const response = await fetch("/api/site/claim", send("POST", key ? { id, editKey: key } : { id }));
    if (!response.ok) continue;
    const data = await response.json();
    if (typeof data.editKey === "string") rememberKey(id, data.editKey);
    localStorage.setItem(ownedStore(id), user);
  }
}

/**
 * Bring the two together, and report what happened to anything that might be
 * open. Reads this browser's list afresh after every wait, since somebody may
 * have been typing in the meantime.
 */
export async function syncProjects(user: string, onChange: (change: SyncChange) => void) {
  const store = (projects: SavedProject[]) => {
    if (!writeAll(projects)) throw new Error("This browser is out of room for your sites.");
  };

  const { projects: cloud, handed = [] } = (await (await ask("/api/projects")).json()) as {
    projects: Cloud[];
    handed?: string[];
  };

  // Given away. The page and the messages went too, so this one lets go of them.
  const there = new Set(cloud.map((c) => c.id));
  for (const project of listProjects()) {
    if (!handed.includes(project.id) || there.has(project.id) || project.synced?.user !== user) continue;
    const site = { ...project.site, published: undefined, inbox: undefined };
    // Under a new id: with the old one it would only be taken off again.
    await putAside({ ...project, id: newId("proj"), site }).catch(() => {});
    const live = project.site.published?.live?.id;
    if (live) {
      localStorage.removeItem(ownedStore(live));
      localStorage.removeItem(`sitebuilder:editkey:${live}`);
    }
    store(listProjects().filter((p) => p.id !== project.id));
    onChange({ id: project.id, what: "handed", name: project.name });
  }

  // Somebody joined or left, which doesn't change the site itself.
  const teams = new Map(cloud.map((c) => [c.id, teamOf(c)]));
  const before = listProjects();
  const after = before.map((p): SavedProject => {
    if (p.synced?.user !== user || !teams.has(p.id)) return p;
    const team = teams.get(p.id);
    if (!team) return p.team ? { ...p, team: undefined, base: undefined } : p;
    if (p.team?.people === team.people && p.team.owner === team.owner && p.base) return p;
    const version = cloud.find((c) => c.id === p.id)?.version;
    const base = p.base ?? (!p.dirty && p.synced.version === version ? p.site : undefined);
    return { ...p, team, base };
  });
  if (after.some((p, i) => p !== before[i])) store(after);

  const plan = planSync(listProjects(), cloud, user);

  for (const item of plan.fetch) {
    const path = `/api/projects?id=${encodeURIComponent(item.id)}`;
    const full = (await (await ask(path)).json()) as Full;
    const { projects, movedTo, merged } = takeCloud(listProjects(), item, full, user);
    store(projects);
    // Both had changes, so the account hasn't seen the two together yet.
    if (merged && projects.find((p) => p.id === item.id)?.dirty) {
      plan.push.push({ id: item.id, base: full.version });
    }
    if (movedTo) onChange({ id: item.id, what: "moved", to: movedTo });
    else onChange({ id: item.id, what: "replaced" });
  }

  // Deleted there, but this may be the only place left to get it back from.
  for (const project of listProjects()) {
    if (plan.remove.includes(project.id) && !project.team?.owner) await putAside(project).catch(() => {});
  }
  // Looked at again: one of these may have been edited since the plan was made.
  const gone = plan.remove.filter((id) => {
    const project = listProjects().find((p) => p.id === id);
    return !project?.dirty || project.team?.owner;
  });
  if (gone.length) {
    store(listProjects().filter((p) => !gone.includes(p.id)));
    gone.forEach((id) => onChange({ id, what: "removed" }));
  }

  for (const { id, base } of plan.push) {
    const sent = listProjects().find((p) => p.id === id);
    if (!sent) continue;
    const response = await ask(
      "/api/projects",
      send("PUT", { id, base, name: sent.name, site: sent.site })
    );
    // Beaten to it from somewhere else. The next round fetches theirs first.
    if (response.status === 409) continue;
    const { version } = await response.json();
    store(
      listProjects().map((p) =>
        p.id === id
          ? {
              ...p,
              synced: { user, version },
              dirty: p.name !== sent.name || !sameSite(p.site, sent.site),
              ...(p.team && { base: sent.site }),
            }
          : p
      )
    );
  }

  await shareKeys(user);
}

export async function deleteFromCloud(id: string) {
  await ask(`/api/projects?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/**
 * Take an account's sites off this browser when signing out, in case it's
 * shared. Anything that never made it to the account is left. Returns the ids
 * that went.
 */
export function forgetAccount(user: string): string[] {
  const projects = listProjects();
  const going = projects.filter((p) => p.synced?.user === user && !p.dirty);
  for (const { site } of going) {
    const id = site.published?.live?.id;
    if (!id || localStorage.getItem(ownedStore(id)) !== user) continue;
    localStorage.removeItem(ownedStore(id));
    localStorage.removeItem(`sitebuilder:editkey:${id}`);
  }
  writeAll(projects.filter((p) => !going.includes(p)));
  return going.map((p) => p.id);
}

/**
 * The account is gone. The sites here stay, as ones that only live here, and
 * forget the live pages and inboxes that went with it: a page would otherwise
 * be put straight back up by the next edit.
 */
export function outliveAccount(user: string, open: Site): Site {
  const letGo = (site: Site): Site => {
    const next = { ...site, published: { ...site.published }, inbox: undefined };
    const id = next.published.live?.id;
    if (id) {
      localStorage.removeItem(ownedStore(id));
      localStorage.removeItem(`sitebuilder:editkey:${id}`);
    }
    delete next.published.live;
    return next;
  };
  writeAll(
    listProjects().map((p) =>
      p.synced?.user === user
        ? { id: p.id, name: p.name, updatedAt: p.updatedAt, site: letGo(p.site) }
        : p
    )
  );
  return letGo(open);
}
