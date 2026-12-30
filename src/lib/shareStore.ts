import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { MAX_PROJECTS } from "./accountStore";
import { getPool } from "./db";
import { VALID_ID } from "./liveSite";

/** `join` lets people work on a site; `hand` gives it away, once. */
export type LinkKind = "join" | "hand";

export const MAX_PEOPLE = 5;
export const LINK_DAYS = 7;

export type Person = { id: string; name: string; email: string };

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

async function together<T>(run: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await getPool().connect();
  try {
    await db.query("begin");
    const result = await run(db);
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

/** Who's on a site and which links are out, for its owner. Null if it isn't theirs. */
export async function sharesOf(ownerId: string, projectId: string) {
  const pool = getPool();
  const [mine, people, links] = await Promise.all([
    pool.query(`select 1 from projects where user_id = $1 and id = $2`, [ownerId, projectId]),
    pool.query(
      `select u.id, u.name, u.email from project_members m join "user" u on u.id = m.user_id
       where m.owner_id = $1 and m.project_id = $2 order by m.created_at`,
      [ownerId, projectId]
    ),
    pool.query(
      `select kind, expires_at from project_links
       where owner_id = $1 and project_id = $2 and expires_at > now()`,
      [ownerId, projectId]
    ),
  ]);
  if (!mine.rowCount) return null;
  return {
    people: people.rows as Person[],
    links: Object.fromEntries(links.rows.map((r) => [r.kind, r.expires_at.getTime()])) as Partial<
      Record<LinkKind, number>
    >,
  };
}

/** A fresh link, in place of any there was of its kind. */
export async function makeLink(
  ownerId: string,
  projectId: string,
  kind: LinkKind
): Promise<{ token: string } | { refused: string }> {
  const { rows } = await getPool().query(
    `select p.site->'published'->'live'->>'id' as live, p.site->'published'->'live'->>'down' as down, l.user_id as page_owner
     from projects p left join live_sites l on l.id = p.site->'published'->'live'->>'id'
     where p.user_id = $1 and p.id = $2`,
    [ownerId, projectId]
  );
  if (!rows[0]) return { refused: "That site isn't in your account yet. Try again in a moment." };
  if (kind === "hand" && rows[0].live && rows[0].down !== "true" && rows[0].page_owner !== ownerId) {
    // Or the client would get a site whose page only this browser could change.
    return { refused: "Its page isn't tied to your account yet. Open the site in the browser you published it from first." };
  }
  const token = randomBytes(24).toString("base64url");
  await getPool().query(
    `insert into project_links (token, owner_id, project_id, kind, expires_at)
     values ($1, $2, $3, $4, now() + interval '${LINK_DAYS} days')
     on conflict (owner_id, project_id, kind) do update
       set token = excluded.token, expires_at = excluded.expires_at`,
    [hashOf(token), ownerId, projectId, kind]
  );
  return { token };
}

export async function cancelLink(ownerId: string, projectId: string, kind: LinkKind) {
  await getPool().query(`delete from project_links where owner_id = $1 and project_id = $2 and kind = $3`, [
    ownerId,
    projectId,
    kind,
  ]);
}

export async function removePerson(ownerId: string, projectId: string, person: string) {
  await getPool().query(`delete from project_members where owner_id = $1 and project_id = $2 and user_id = $3`, [
    ownerId,
    projectId,
    person,
  ]);
}

export type Invite = { kind: LinkKind; site: string; from: string; mine: boolean };

/** What a link is for, before anybody says yes to it. */
export async function lookAtLink(token: string, userId: string | null): Promise<Invite | null> {
  const { rows } = await getPool().query(
    `select l.kind, l.owner_id, p.name as site, u.name as from_name
     from project_links l join projects p on p.user_id = l.owner_id and p.id = l.project_id
     join "user" u on u.id = l.owner_id
     where l.token = $1 and l.expires_at > now()`,
    [hashOf(token)]
  );
  const [row] = rows;
  return row ? { kind: row.kind, site: row.site, from: row.from_name, mine: row.owner_id === userId } : null;
}

const GONE = "This link doesn't work any more. Ask for a new one.";

/** Say yes. Gives back the site's id, now in this person's account. */
export function acceptLink(userId: string, token: string): Promise<{ id: string } | { refused: string }> {
  return together(async (db) => {
    const { rows } = await db.query(
      `select owner_id, project_id, kind from project_links where token = $1 and expires_at > now()`,
      [hashOf(token)]
    );
    const [link] = rows;
    if (!link) return { refused: GONE };
    const { owner_id: owner, project_id: id } = link;
    if (owner === userId) return { refused: "This is your own link. Send it to somebody else." };

    // Held until this is done, so two people can't both take the last place, or the site.
    const held = await db.query(`select site from projects where user_id = $1 and id = $2 for update`, [owner, id]);
    // Used while we waited for that.
    const still = await db.query(`select 1 from project_links where token = $1`, [hashOf(token)]);
    if (!held.rowCount || !still.rowCount) return { refused: GONE };

    const own = await db.query(`select 1 from projects where user_id = $1 and id = $2`, [userId, id]);
    if (own.rowCount) return { refused: "You have a site with the same id already, so this one can't be added." };

    if (link.kind === "join") {
      const { rows: on } = await db.query(
        `select user_id, owner_id from project_members
         where (owner_id = $1 and project_id = $2) or (user_id = $3 and project_id = $2)`,
        [owner, id, userId]
      );
      const already = on.find((r) => r.user_id === userId);
      if (already) {
        return already.owner_id === owner
          ? { id }
          : { refused: "You have a site with the same id already, so this one can't be added." };
      }
      if (on.length + 1 >= MAX_PEOPLE) return { refused: `There are ${MAX_PEOPLE} people on this site, which is as many as it takes.` };
      await db.query(`insert into project_members (owner_id, project_id, user_id) values ($1, $2, $3)`, [owner, id, userId]);
      return { id };
    }

    const { rows: count } = await db.query(`select count(*)::int as n from projects where user_id = $1`, [userId]);
    if (count[0].n >= MAX_PROJECTS) return { refused: "Your account is full. Delete a site you don't need first." };
    await handOver(db, { from: owner, to: userId, id, site: held.rows[0].site });
    return { id };
  });
}

type Handing = { from: string; to: string; id: string; site: Record<string, unknown> };

/** The site, the page it's on, and the messages people sent through it. */
async function handOver(db: PoolClient, { from, to, id, site }: Handing) {
  await db.query(`delete from project_members where owner_id = $1 and project_id = $2`, [from, id]);
  await db.query(`delete from project_links where owner_id = $1 and project_id = $2`, [from, id]);

  // A page on the old owner's own Vercel or GitHub isn't part of it.
  const live = (site.published as { live?: { id?: unknown } } | undefined)?.live;
  const moved = { ...site, published: live ? { live } : undefined };
  await db.query(
    `update projects set user_id = $3, site = $4, version = version + 1, updated_at = now()
     where user_id = $1 and id = $2`,
    [from, id, to, JSON.stringify(moved)]
  );

  // Only a page known to be theirs: the site can say it's at any address it likes.
  if (typeof live?.id === "string" && VALID_ID.test(live.id)) {
    const { rowCount } = await db.query(`update live_sites set user_id = $3 where id = $1 and user_id = $2`, [
      live.id,
      from,
      to,
    ]);
    if (rowCount) {
      // The old owner's browsers all have the key, so it's changed.
      await db.query(
        `insert into live_keys (id, turn) values ($1, 1) on conflict (id) do update set turn = live_keys.turn + 1`,
        [live.id]
      );
    }
  }

  if (typeof site.inbox === "string") {
    // Unless another site of theirs sends to the same one.
    await db.query(
      `update inboxes set user_id = $3 where id = $1 and user_id = $2
         and not exists (select 1 from projects p where p.user_id = $2 and p.site->>'inbox' = $1)`,
      [site.inbox, from, to]
    );
  }

  await db.query(`insert into handed_over (user_id, project_id) values ($1, $2) on conflict do nothing`, [from, id]);
  // It may have been given to them once before.
  await db.query(`delete from handed_over where user_id = $1 and project_id = $2`, [to, id]);
}

/** May this person change the page at an address, as one of the people on its site? */
export async function worksOnPage(userId: string, liveId: string): Promise<boolean> {
  const { rowCount } = await getPool().query(
    `select 1 from project_members m
     join projects p on p.user_id = m.owner_id and p.id = m.project_id
     join live_sites l on l.id = $2 and l.user_id = p.user_id
     where m.user_id = $1 and p.site->'published'->'live'->>'id' = $2`,
    [userId, liveId]
  );
  return !!rowCount;
}
