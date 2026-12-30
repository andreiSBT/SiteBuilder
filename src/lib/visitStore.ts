import { createHash } from "node:crypto";
import { visitorKey } from "./aiBudget";
import { getPool } from "./db";

export type VisitDay = { day: string; visitors: number; views: number };

/** How far back the owner is shown. */
export const VISIT_DAYS = 30;

const BOTS = /bot|crawl|spider|slurp|preview|externalhit|headless|lighthouse|monitor|uptime/i;

const dayAt = (at: number) => new Date(at).toISOString().slice(0, 10);

/**
 * Is this somebody looking at the page?
 *
 * Chat apps fetch a link to draw its card, search engines read it, and the editor
 * asks whether it still answers. None of those is a visitor. Nor is the person who
 * made it: the builder is at this same address, so a page opened from there says
 * "same-origin", which nobody arriving from anywhere else does.
 */
export function isVisit(request: Request): boolean {
  const header = (name: string) => request.headers.get(name) ?? "";
  const agent = header("user-agent");
  if (!agent.startsWith("Mozilla/") || BOTS.test(agent)) return false;
  if (/prefetch|prerender/.test(header("sec-purpose") + header("purpose"))) return false;
  if (header("sec-fetch-site") === "same-origin") return false;
  return ["", "document", "iframe"].includes(header("sec-fetch-dest"));
}

export async function countVisit(request: Request, siteId: string) {
  if (!process.env.DATABASE_URL || !isVisit(request)) return;
  const day = dayAt(Date.now());
  const visitor = createHash("sha256")
    .update(`${visitorKey(request)}:${request.headers.get("user-agent")}:${siteId}:${day}`)
    .digest("hex")
    .slice(0, 16);
  const { rows } = await getPool().query(
    `with fresh as (
       insert into visits_seen (day, site_id, visitor) values ($2, $1, $3)
       on conflict do nothing returning 1
     )
     insert into visits (site_id, day, visitors, views)
     values ($1, $2, (select count(*) from fresh), 1)
     on conflict (site_id, day) do update
       set visitors = visits.visitors + excluded.visitors, views = visits.views + 1
     returning views`,
    [siteId, day, visitor]
  );
  // The day's first visit to a page is as good a moment as any to tidy up.
  if (rows[0].views === 1) await getPool().query(`delete from visits_seen where day < $1`, [day]);
}

/** Every one of the last days, oldest first, with the empty ones filled in. */
export async function visitsTo(siteId: string): Promise<VisitDay[]> {
  const now = Date.now();
  const days = Array.from({ length: VISIT_DAYS }, (_, i) => dayAt(now - (VISIT_DAYS - 1 - i) * 86_400_000));
  const { rows } = await getPool().query(
    `select to_char(day, 'YYYY-MM-DD') as day, visitors, views from visits where site_id = $1 and day >= $2`,
    [siteId, days[0]]
  );
  const found = new Map(rows.map((row) => [row.day, row as VisitDay]));
  return days.map((day) => found.get(day) ?? { day, visitors: 0, views: 0 });
}

export async function forgetVisits(siteIds: string[]) {
  await getPool().query(`delete from visits where site_id = any($1)`, [siteIds]);
  await getPool().query(`delete from visits_seen where site_id = any($1)`, [siteIds]);
}
