import { expect, it } from "vitest";

import type { Db } from "../db.js";
import { testDatabase } from "./database.js";

/** Everything a test could find different: each table's rows, each id counter, and the session's settings. */
async function everythingIn(db: Db) {
  const { rows: tables } = await db.query<{ name: string }>(
    "select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('console', 'console_meta') order by 1",
  );
  const rows: Record<string, unknown> = {};
  for (const { name } of tables) rows[name] = (await db.query(`select to_jsonb(t) as row from ${name} t`)).rows;
  return {
    rows,
    counters: (await db.query("select schemaname, sequencename, last_value from pg_sequences order by 1, 2")).rows,
    settings: (await db.query("select name, setting from pg_settings where source = 'session' order by 1")).rows,
  };
}

const PLACE = "select current_setting('data_directory') as place, pg_postmaster_start_time()::text as started";

it("gives the next test a database as the migrations left it, whatever the last one wrote", async () => {
  // Shaped by its own change of a table, so it is never one another test had.
  const untouched = await testDatabase();
  await untouched.exec("create table if not exists public.never_reused (id int)");
  const asMigrated = await everythingIn(untouched);
  await untouched.close();

  const used = await testDatabase();
  const { rows: before } = await used.query(PLACE);
  await used.exec("set timezone to 'Asia/Tokyo'");
  await used.query("insert into console.github_items (number, is_pull, title, state, created_at, updated_at) values (1, false, 'One', 'open', now(), now())");
  await used.query("update console.github_sync set last_read_at = now()");
  await used.query("delete from console.sentry_sync");
  await used.query("delete from console_meta.migrations");
  await used.query("insert into console.audit_log (action) values ('one')").catch(() => {});
  await used
    .transaction(async (tx) => {
      await tx.query(
        "insert into console.github_items (number, is_pull, title, state, created_at, updated_at) values (2, false, null, 'closed', now(), now())",
      );
    })
    .catch(() => {});
  expect(await everythingIn(used)).not.toEqual(asMigrated);
  await used.close();

  const next = await testDatabase();
  expect((await next.query(PLACE)).rows, "the same database").toEqual(before);
  expect(await everythingIn(next)).toEqual(asMigrated);
  await next.close();
});

it("throws away a database whose tables a test changed", async () => {
  const db = await testDatabase();
  await db.exec("alter table console.audit_log add column extra text");
  await db.close();
  const next = await testDatabase();
  const { rows } = await next.query("select 1 from information_schema.columns where table_schema = 'console' and column_name = 'extra'");
  expect(rows).toEqual([]);
  await next.close();
});

it("answers nothing once it is closed, so a test's late work can't reach the next one", async () => {
  const db = await testDatabase();
  await db.close();
  const next = await testDatabase();
  for (const late of [() => db.query("select 1"), () => db.exec("select 1"), () => db.transaction(async (tx) => tx.query("select 1"))]) {
    await expect(late()).rejects.toThrow("This test's database is closed.");
  }
  await next.close();
});
