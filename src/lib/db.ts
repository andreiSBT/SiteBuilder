import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

let pool: Pool | null = null;

/** Opened on first use, so the app still builds and runs without a database. */
export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      // "require" already means this today, and pg warns that it soon won't.
      connectionString: process.env.DATABASE_URL?.replace("sslmode=require", "sslmode=verify-full"),
    });
    // Lets go of idle connections before a function is put to sleep.
    attachDatabasePool(pool);
  }
  return pool;
}
