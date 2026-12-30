import { createHash } from "node:crypto";
import { visitorKey } from "./aiBudget";
import { getPool } from "./db";

export type VisitDay = { day: string; visitors: number; views: number };
/** Where visitors came from, what they used and which country they're in. */
export type VisitSource = { kind: "from" | "device" | "country"; name: string; visitors: number };
/** How somebody got to a page. `mine` is its owner, opening it from the builder. */
export type Arrival = { from: string; mine: boolean };

/** How far back the owner is shown. */
export const VISIT_DAYS = 30;

const BOTS = /bot|crawl|spider|slurp|preview|externalhit|headless|lighthouse|monitor|uptime/i;

const dayAt = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Longer than any real one, and about as many as anybody would read. */
const MAX_NAME = 80;
const MAX_NAMES = 100;

/**
 * The site that linked here, by its name alone: the rest of the address can say
 * things about a person. Empty when there's nothing to go by, which is what most
 * apps send, and somebody typing the address in.
 */
export function cameFrom(referrer: string, ours: string): string {
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return "";
  }
  if (url.host === ours || !/^https?:$/.test(url.protocol)) return "";
  // Facebook and the like send people through l., lm. and m.
  const host = url.hostname.toLowerCase().replace(/^(?:www|m|l|lm|out)\.(?=.+\.)/, "");
  return /^[a-z0-9.-]+$/.test(host) && host.length <= MAX_NAME ? host : "";
}

/**
 * The builder is at the same address as the pages, so one opened from there says
 * "same-origin", which nobody arriving from anywhere else does.
 */
export function arrival(request: Request): Arrival {
  return {
    from: cameFrom(request.headers.get("referer") ?? "", new URL(request.url).host),
    mine: request.headers.get("sec-fetch-site") === "same-origin",
  };
}

export function deviceOf(agent: string): string {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(agent)) return "tablet";
  return /Mobi|iPhone|iPod/i.test(agent) ? "phone" : "computer";
}

/**
 * Is this somebody looking at the page?
 *
 * Chat apps fetch a link to draw its card, search engines read it, and the editor
 * asks whether it still answers. None of those is a visitor. Nor is the person who
 * made it.
 */
export function isVisit(request: Request, how: Arrival): boolean {
  const header = (name: string) => request.headers.get(name) ?? "";
  const agent = header("user-agent");
  if (!agent.startsWith("Mozilla/") || BOTS.test(agent)) return false;
  if (/prefetch|prerender/.test(header("sec-purpose") + header("purpose"))) return false;
  if (how.mine) return false;
  return ["", "document", "iframe"].includes(header("sec-fetch-dest"));
}

export async function countVisit(request: Request, siteId: string, how: Arrival) {
  if (!process.env.DATABASE_URL || !isVisit(request, how)) return;
  const day = dayAt(Date.now());
  const agent = request.headers.get("user-agent") ?? "";
  const visitor = createHash("sha256")
    .update(`${visitorKey(request)}:${agent}:${siteId}:${day}`)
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
     returning views, (select count(*)::int from fresh) as fresh`,
    [siteId, day, visitor]
  );
  // The day's first visit to a page is as good a moment as any to tidy up.
  if (rows[0].views === 1) {
    await getPool().query(`delete from visits_seen where day < $1`, [day]);
    await getPool().query(`delete from visit_sources where day < $1`, [dayAt(Date.now() - VISIT_DAYS * 86_400_000)]);
  }
  if (!rows[0].fresh) return;

  // Vercel's own word for where the request came from. Not there anywhere else.
  const country = request.headers.get("x-vercel-ip-country") ?? "";
  // Anybody can say they came from anywhere, so the list of names has an end.
  await getPool().query(
    `insert into visit_sources (site_id, day, kind, name, visitors)
     select $1, $2, kind,
       case when kind <> 'from' or exists (
              select 1 from visit_sources v where v.site_id = $1 and v.day = $2 and v.kind = 'from' and v.name = given.name
            ) or (select count(*) from visit_sources v where v.site_id = $1 and v.day = $2 and v.kind = 'from') < ${MAX_NAMES}
            then name else 'other' end, 1
     from (values ('from', $3), ('device', $4), ('country', $5)) as given (kind, name)
     where kind <> 'country' or name <> ''
     on conflict (site_id, day, kind, name) do update set visitors = visit_sources.visitors + 1`,
    [siteId, day, cameFrom(`https://${how.from}`, ""), deviceOf(agent), /^[A-Z]{2}$/.test(country) ? country : ""]
  );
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

/** The same days added up, most first. */
export async function sourcesOf(siteId: string): Promise<VisitSource[]> {
  const { rows } = await getPool().query(
    `select kind, name, sum(visitors)::int as visitors from visit_sources
     where site_id = $1 and day >= $2 group by kind, name order by visitors desc, name`,
    [siteId, dayAt(Date.now() - (VISIT_DAYS - 1) * 86_400_000)]
  );
  return rows;
}

export async function forgetVisits(siteIds: string[]) {
  await getPool().query(`delete from visits where site_id = any($1)`, [siteIds]);
  await getPool().query(`delete from visits_seen where site_id = any($1)`, [siteIds]);
  await getPool().query(`delete from visit_sources where site_id = any($1)`, [siteIds]);
}
