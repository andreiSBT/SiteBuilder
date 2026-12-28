// Sets up the database. Safe to run again: everything in the file is "if not exists".
//   node --env-file=.env.local scripts/db.mjs
import { readFile } from "node:fs/promises";
import pg from "pg";

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
});
await client.connect();
try {
  await client.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const { rows } = await client.query(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1"
  );
  console.log("Tables:", rows.map((r) => r.table_name).join(", "));
} finally {
  await client.end();
}
