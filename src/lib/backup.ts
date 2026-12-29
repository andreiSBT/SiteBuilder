import { listProjects, sameSite, saveProject } from "./projects";
import { migrate } from "./site";
import type { Site } from "./types";

type Backup = { sitebuilder: "backup"; sites: { name: string; site: Site }[] };

/** Every saved site, in one file. */
export function makeBackup(): string {
  const sites = listProjects().map(({ name, site }) => ({ name, site }));
  return JSON.stringify({ sitebuilder: "backup", sites } satisfies Backup);
}

export const isBackup = (raw: unknown): raw is Backup =>
  !!raw &&
  typeof raw === "object" &&
  (raw as Backup).sitebuilder === "backup" &&
  Array.isArray((raw as Backup).sites);

/**
 * Put the sites in a backup back, beside whatever's here. Nothing is replaced:
 * one that has changed since comes back as a second site.
 */
export function restoreBackup(backup: Backup): { added: number; already: number; failed: number } {
  const result = { added: 0, already: 0, failed: 0 };
  // Oldest first, so they end up in the order they were in.
  for (const entry of [...backup.sites].reverse()) {
    if (!entry || typeof entry !== "object" || !entry.site) continue;
    const site = migrate(entry.site);
    const here = listProjects();
    if (here.some((p) => sameSite(p.site, site))) {
      result.already++;
      continue;
    }
    // Two sites that both think a live page is theirs would overwrite each other.
    const live = site.published?.live?.id;
    if (live && here.some((p) => p.site.published?.live?.id === live)) site.published = undefined;
    const name = typeof entry.name === "string" ? entry.name : site.title;
    if (saveProject(site, name)) result.added++;
    else result.failed++;
  }
  return result;
}
