import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { visitorKey } from "./aiBudget";
import { getPool } from "./db";
import { migrate, showsAverage, showsComments, VALID_INBOX } from "./site";
import type { Site } from "./types";

/** Nobody writes to the same café six times in an hour. */
const PER_SENDER_HOURLY = 5;
/** One rating each in this many days. Any longer and their browser or address has changed anyway. */
const RATE_AGAIN_DAYS = 30;
/** Inboxes one visitor can make in a day without signing in. */
const LOOSE_DAILY = 20;
/** Past this it's an attack, and the owner's inbox is no use to them anyway. */
const PER_INBOX_DAILY = 200;
/** For each site, so a busy one can't push another's messages out. */
const SHOWN = 200;

export type Message = {
  id: string;
  inbox: string;
  site: string;
  name: string;
  email: string;
  phone: string;
  body: string;
  /** From one to five, if it came from the stars rather than the form. */
  rating?: number;
  /** A comment whose writer was told it might go on the page, and whether it's there. */
  onPage?: boolean;
  read: boolean;
  at: number;
};

export async function createInbox(userId: string, name: string): Promise<string> {
  const id = randomBytes(10).toString("hex");
  await getPool().query(`insert into inboxes (id, user_id, name) values ($1, $2, $3)`, [
    id,
    userId,
    name,
  ]);
  return id;
}

/** Shows that somebody made this inbox, for when they sign in. Derived, like the key to a page. */
function looseKey(id: string): string {
  const secret = process.env.SITE_EDIT_SECRET;
  if (!secret) throw new Error("SITE_EDIT_SECRET is not set");
  return createHmac("sha256", secret).update(`inbox:${id}`).digest("hex").slice(0, 32);
}

const today = () => new Date().toISOString().slice(0, 10);
const dailyHash = (request: Request) =>
  createHash("sha256").update(`${visitorKey(request)}:${today()}`).digest("hex").slice(0, 16);

/** Somewhere for ratings to go before there's an account. Null if this visitor has made plenty. */
export async function createLooseInbox(request: Request, name: string): Promise<{ id: string; key: string } | null> {
  const id = randomBytes(10).toString("hex");
  const key = looseKey(id);
  const made = await getPool().query(
    `insert into inboxes (id, user_id, name, maker)
     select $1, null, $2, $3 where
       (select count(*) from inboxes where maker = $3 and created_at > now() - interval '1 day') < $4`,
    [id, name, dailyHash(request), LOOSE_DAILY]
  );
  return made.rowCount ? { id, key } : null;
}

/** Hand over the ones made before signing in. One that's somebody's already stays theirs. */
export async function claimInboxes(userId: string, claims: { id: string; key: string }[]) {
  const good = claims.filter(({ id, key }) => {
    if (!VALID_INBOX.test(id)) return false;
    const given = Buffer.from(key);
    const expected = Buffer.from(looseKey(id));
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  await getPool().query(`update inboxes set user_id = $1 where id = any($2) and user_id is null`, [
    userId,
    good.map((c) => c.id),
  ]);
}

/**
 * A rating is kept as a message that opens with its stars. What tells it from a contact form
 * with stars typed in it is the sender, which has a second half, or no email at all:
 * the first ones didn't ask for it, and a form won't send without.
 */
export const ratingBody = (rating: number, words: string) => `${"★".repeat(rating)}${"☆".repeat(5 - rating)}\n${words}`;

const IS_RATING = `(email = '' or sender like '%.%') and body like '★%'`;

function readRating(email: string, sender: string, body: string): { rating?: number; body: string } {
  const found = email && !sender.includes(".") ? null : /^(★{1,5})☆{0,4}\n/.exec(body);
  return found ? { rating: found[1].length, body: body.slice(found[0].length) } : { body };
}

/**
 * Whether a comment may go on the page is kept where a form keeps the phone number, which a
 * rating never has. Empty means its writer was told only the owner would see it, and that stands.
 */
export const MAY_SHOW = "may show";
const SHOWN_NOW = "shown";
/** How many of them a page gets. */
const ON_PAGE = 30;

export type NewMessage = { name: string; email: string; phone: string; body: string };

export async function addMessage(
  request: Request,
  inbox: string,
  message: NewMessage,
  rating = false
): Promise<"ok" | "missing" | "too-many" | "already"> {
  if (!VALID_INBOX.test(inbox)) return "missing";
  const sender = dailyHash(request);
  // Somebody rating is told apart by their browser too, the way visitors are, or a café's wifi
  // would be one person. For this site alone, so nothing says they rated another as well.
  const rater = createHash("sha256")
    .update(`${visitorKey(request)}:${request.headers.get("user-agent") ?? ""}:${inbox}`)
    .digest("hex")
    .slice(0, 16);

  const { rows } = await getPool().query(
    `select user_id,
       (select count(*) from messages where inbox_id = i.id
          and created_at > now() - interval '1 day')::int as today,
       (select count(*) from messages where inbox_id = i.id and left(sender, 16) = $2
          and created_at > now() - interval '1 hour')::int as theirs
     from inboxes i where i.id = $1`,
    [inbox, sender]
  );
  // Nobody can read a message sent to nobody. Stars still count: the page shows their average.
  if (!rows[0] || (!rating && !rows[0].user_id)) return "missing";
  if (rows[0].today >= PER_INBOX_DAILY || rows[0].theirs >= PER_SENDER_HOURLY) return "too-many";

  const add = (db: Pick<PoolClient, "query">, from: string) =>
    db.query(
      `insert into messages (inbox_id, name, email, phone, body, sender)
       values ($1, $2, $3, $4, $5, $6)`,
      [inbox, message.name, message.email, message.phone, message.body, from]
    );
  if (!rating) {
    await add(getPool(), sender);
    return "ok";
  }

  const db = await getPool().connect();
  try {
    await db.query("begin");
    // One at a time for each site, or two sent together would both find nothing.
    await db.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [inbox]);
    const before = await db.query(
      `select 1 from messages where inbox_id = $1 and ${IS_RATING}
         and (split_part(sender, '.', 2) = $2 or ($4 <> '' and lower(email) = lower($4)))
         and created_at > now() - make_interval(days => $3) limit 1`,
      [inbox, rater, RATE_AGAIN_DAYS, message.email]
    );
    if (!before.rowCount) await add(db, `${sender}.${rater}`);
    await db.query("commit");
    return before.rowCount ? "already" : "ok";
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

export type PublicComment = { name: string; rating: number; text: string };

/**
 * What a page can show: its average, and the comments its owner picked. Every rating
 * is counted, not only the ones Messages shows.
 *
 * Nothing if the owner's saved copy says to keep it to themselves, so turning it off works
 * at once, on pages already out there as well. A site that was never saved can't be asked.
 */
export async function publicRatings(inbox: string): Promise<{ average?: number; count: number; comments?: PublicComment[] }> {
  if (!VALID_INBOX.test(inbox)) return { count: 0 };
  const pool = getPool();
  const [saved, ratings, picked] = await Promise.all([
    pool.query(
      `select p.site from projects p join inboxes i on i.user_id = p.user_id
       where i.id = $1 and p.site->>'inbox' = i.id`,
      [inbox]
    ),
    pool.query(
      `select count(*)::int as count, avg(length(replace(left(body, 5), '☆', '')))::float as average
       from messages where inbox_id = $1 and ${IS_RATING}`,
      [inbox]
    ),
    pool.query(
      `select name, body from messages where inbox_id = $1 and ${IS_RATING} and phone = $2
       order by created_at desc, id desc limit $3`,
      [inbox, SHOWN_NOW, ON_PAGE]
    ),
  ]);
  const sites = saved.rows.map((r) => migrate(r.site));
  const wants = (shows: (site: Site) => boolean) => !sites.length || sites.some(shows);
  const { count, average } = ratings.rows[0];
  const comments = picked.rows.map((r) => {
    const { rating, body } = readRating("", "", r.body);
    return { name: r.name, rating: rating!, text: body };
  });
  return {
    ...(count && wants(showsAverage) ? { count, average } : { count: 0 }),
    ...(comments.length && wants(showsComments) ? { comments } : {}),
  };
}

const MINE = `inbox_id in (select id from inboxes where user_id = $1)`;

export async function readInbox(userId: string) {
  const pool = getPool();
  const [inboxes, messages, unread] = await Promise.all([
    pool.query(`select id from inboxes where user_id = $1`, [userId]),
    // The site's name as it is now; the inbox only knows what it was called
    // when the form was first put on.
    pool.query(
      `select m.*, coalesce(
         (select p.name from projects p
          where p.user_id = i.user_id and p.site->>'inbox' = i.id
          order by p.updated_at desc limit 1), i.name) as site
       from (select *, row_number() over (partition by inbox_id order by created_at desc, id desc) as place
             from messages where ${MINE}) m
       join inboxes i on i.id = m.inbox_id
       where m.place <= $2 order by m.created_at desc, m.id desc`,
      [userId, SHOWN]
    ),
    pool.query(
      `select inbox_id, count(*)::int as n from messages
       where ${MINE} and read_at is null group by inbox_id`,
      [userId]
    ),
  ]);
  return {
    inboxes: inboxes.rows.map((r) => r.id as string),
    unread: unread.rows.reduce((sum, r) => sum + r.n, 0) as number,
    /** How many are unread for each site, by inbox. */
    unreadIn: Object.fromEntries(unread.rows.map((r) => [r.inbox_id, r.n])) as Record<string, number>,
    messages: messages.rows.map(
      (r): Message => ({
        id: String(r.id),
        inbox: r.inbox_id,
        site: r.site,
        name: r.name,
        email: r.email,
        ...(readRating(r.email, r.sender, r.body).rating
          ? { phone: "", ...(r.phone ? { onPage: r.phone === SHOWN_NOW } : {}) }
          : { phone: r.phone }),
        ...readRating(r.email, r.sender, r.body),
        read: r.read_at !== null,
        at: r.created_at.getTime(),
      })
    ),
  };
}

export async function markRead(userId: string, id: string, read: boolean) {
  await getPool().query(
    `update messages set read_at = ${read ? "coalesce(read_at, now())" : "null"}
     where id = $2 and ${MINE}`,
    [userId, id]
  );
}

/** Only ones with words, from somebody who was told. */
export async function showComment(userId: string, id: string, shown: boolean) {
  await getPool().query(
    `update messages set phone = $3
     where id = $2 and ${IS_RATING} and body ~ '^★.*\\n.' and phone in ($4, $5) and ${MINE}`,
    [userId, id, shown ? SHOWN_NOW : MAY_SHOW, MAY_SHOW, SHOWN_NOW]
  );
}

export async function deleteMessage(userId: string, id: string) {
  await getPool().query(`delete from messages where id = $2 and ${MINE}`, [userId, id]);
}
