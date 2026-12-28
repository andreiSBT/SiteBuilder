import { getPool } from "./db";

/** What a project looks like from a distance — enough to tell what's changed. */
export type CloudProject = { id: string; name: string; version: number; updatedAt: number };

export const MAX_PROJECTS = 200;

export async function listCloud(userId: string): Promise<CloudProject[]> {
  const { rows } = await getPool().query(
    `select id, name, version, updated_at from projects where user_id = $1`,
    [userId]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    version: r.version,
    updatedAt: r.updated_at.getTime(),
  }));
}

export async function readCloud(userId: string, id: string): Promise<string | null> {
  const { rows } = await getPool().query(
    `select json_build_object('name', name, 'version', version, 'site', site)::text as body
     from projects where user_id = $1 and id = $2`,
    [userId, id]
  );
  return rows[0]?.body ?? null;
}

export type Written = { ok: true; version: number } | { ok: false; why: "changed" | "full" };

/**
 * Save a project, but only over the version it was edited from.
 *
 * `base` is 0 for one that isn't there yet. If somebody saved from another
 * computer in between, nothing is written and the browser sorts it out —
 * otherwise the last one to save would quietly wipe out the other.
 */
export async function writeCloud(
  userId: string,
  project: { id: string; name: string; site: string; base: number }
): Promise<Written> {
  const { id, name, site, base } = project;
  if (base > 0) {
    const { rows } = await getPool().query(
      `update projects set name = $3, site = $4, version = version + 1, updated_at = now()
       where user_id = $1 and id = $2 and version = $5 returning version`,
      [userId, id, name, site, base]
    );
    return rows[0] ? { ok: true, version: rows[0].version } : { ok: false, why: "changed" };
  }

  const { rows: counted } = await getPool().query(
    `select count(*)::int as n from projects where user_id = $1`,
    [userId]
  );
  if (counted[0].n >= MAX_PROJECTS) return { ok: false, why: "full" };
  const { rows } = await getPool().query(
    `insert into projects (user_id, id, name, site) values ($1, $2, $3, $4)
     on conflict do nothing returning version`,
    [userId, id, name, site]
  );
  return rows[0] ? { ok: true, version: rows[0].version } : { ok: false, why: "changed" };
}

export async function deleteCloud(userId: string, id: string) {
  await getPool().query(`delete from projects where user_id = $1 and id = $2`, [userId, id]);
}

/** The first account to show a page's key owns it. */
export async function claimLive(userId: string, id: string) {
  await getPool().query(
    `insert into live_sites (id, user_id) values ($1, $2) on conflict do nothing`,
    [id, userId]
  );
}

export async function listLive(userId: string): Promise<string[]> {
  const { rows } = await getPool().query(`select id from live_sites where user_id = $1`, [userId]);
  return rows.map((r) => r.id);
}

/** Everything else hangs off this row and goes with it. */
export async function deleteAccount(userId: string) {
  await getPool().query(`delete from "user" where id = $1`, [userId]);
}

export async function ownsLive(userId: string, id: string): Promise<boolean> {
  const { rowCount } = await getPool().query(
    `select 1 from live_sites where id = $1 and user_id = $2`,
    [id, userId]
  );
  return !!rowCount;
}

/** A page that's been taken down belongs to nobody. */
export async function disownLive(id: string) {
  if (!process.env.DATABASE_URL) return;
  await getPool().query(`delete from live_sites where id = $1`, [id]);
}
