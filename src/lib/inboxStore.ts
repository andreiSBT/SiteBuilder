import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { visitorKey } from "./aiBudget";
import { getPool } from "./db";
import { migrate, showsAverage, VALID_INBOX } from "./site";

/** Nobody writes to the same café six times in an hour. */
const PER_SENDER_HOURLY = 5;
/** One rating each in this many days. Any longer and their browser or address has changed anyway. */
const RATE_AGAIN_DAYS = 30;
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

/**
 * A rating is kept as a message that opens with its stars and has no email address.
 * The form won't send without one, so nothing else can look like this.
 */
export const ratingBody = (rating: number, words: string) => `${"★".repeat(rating)}${"☆".repeat(5 - rating)}\n${words}`;

function readRating(email: string, body: string): { rating?: number; body: string } {
  const found = email ? null : /^(★{1,5})☆{0,4}\n/.exec(body);
  return found ? { rating: found[1].length, body: body.slice(found[0].length) } : { body };
}

export type NewMessage = { name: string; email: string; phone: string; body: string };

export async function addMessage(
  request: Request,
  inbox: string,
  message: NewMessage,
  rating = false
): Promise<"ok" | "missing" | "too-many" | "already"> {
  if (!VALID_INBOX.test(inbox)) return "missing";
  const day = new Date().toISOString().slice(0, 10);
  const sender = createHash("sha256")
    .update(`${visitorKey(request)}:${day}`)
    .digest("hex")
    .slice(0, 16);
  // Somebody rating is told apart by their browser too, the way visitors are, or a café's wifi
  // would be one person. For this site alone, so nothing says they rated another as well.
  const rater = createHash("sha256")
    .update(`${visitorKey(request)}:${request.headers.get("user-agent") ?? ""}:${inbox}`)
    .digest("hex")
    .slice(0, 16);

  const { rows } = await getPool().query(
    `select
       (select count(*) from messages where inbox_id = i.id
          and created_at > now() - interval '1 day')::int as today,
       (select count(*) from messages where inbox_id = i.id and left(sender, 16) = $2
          and created_at > now() - interval '1 hour')::int as theirs
     from inboxes i where i.id = $1`,
    [inbox, sender]
  );
  if (!rows[0]) return "missing";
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
    // One at a time for each person, or two sent together would both find nothing.
    await db.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [`${inbox}:${rater}`]);
    const before = await db.query(
      `select 1 from messages where inbox_id = $1 and split_part(sender, '.', 2) = $2
         and created_at > now() - make_interval(days => $3) limit 1`,
      [inbox, rater, RATE_AGAIN_DAYS]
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

/**
 * What a page says its average is. All of them are counted, not only the ones Messages shows.
 *
 * Nothing if the owner's saved copy says to keep it to themselves, so turning it off works
 * at once, on pages already out there as well. A site that was never saved can't be asked.
 */
export async function averageRating(inbox: string): Promise<{ average: number; count: number } | null> {
  if (!VALID_INBOX.test(inbox)) return null;
  const pool = getPool();
  const [saved, ratings] = await Promise.all([
    pool.query(
      `select p.site from projects p join inboxes i on i.user_id = p.user_id
       where i.id = $1 and p.site->>'inbox' = i.id`,
      [inbox]
    ),
    pool.query(
      `select count(*)::int as count, avg(length(replace(left(body, 5), '☆', '')))::float as average
       from messages where inbox_id = $1 and email = '' and body like '★%'`,
      [inbox]
    ),
  ]);
  if (saved.rows.length && !saved.rows.some((r) => showsAverage(migrate(r.site)))) return null;
  const { count, average } = ratings.rows[0];
  return count ? { count, average } : null;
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
        phone: r.phone,
        ...readRating(r.email, r.body),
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

export async function deleteMessage(userId: string, id: string) {
  await getPool().query(`delete from messages where id = $2 and ${MINE}`, [userId, id]);
}
