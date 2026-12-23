import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { PGlite, type Transaction } from "@electric-sql/pglite";
import { inject } from "vitest";

import type { Db } from "../db.js";

export const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

/** What a test's database starts from, made once a run by migrated-database.ts. */
export type Migrated = {
  /** The file holding a data directory with the console's migrations applied (#7688). */
  dataDir: string;
  /** The rows the migrations themselves wrote, as JSON, to put back when a database is used again. */
  seeds: { table: string; rows: string }[];
};

declare module "vitest" {
  interface ProvidedContext {
    migrated: Migrated;
  }
}

let dataDir: Promise<Blob> | null = null;
const migratedDataDir = () => (dataDir ??= readFile(inject("migrated").dataDir).then((bytes) => new Blob([bytes])));

/** The console's tables a row was ever written to, a deleted or rolled back one included: its file is no longer empty. */
export async function writtenTables(pglite: PGlite): Promise<string[]> {
  const { rows } = await pglite.query<{ name: string }>(
    "select c.oid::regclass::text as name from pg_class c join pg_namespace n on n.oid = c.relnamespace " +
      "where n.nspname in ('console', 'console_meta') and c.relkind = 'r' and pg_relation_size(c.oid) > 0 order by 1",
  );
  return rows.map((row) => row.name);
}

/**
 * Databases a test closed, each back as the migrations left it, for the next
 * test in this worker. Loading a new one took longer than most tests' own work
 * (0.3 s, some 900 times a run); putting one back takes about 0.01 s.
 */
const idle: PGlite[] = [];

/** SQL that changes more than rows. A database that ran some is thrown away, since only its rows are put back. */
const CHANGES_SHAPE = /\b(?:(?:alter|create|drop|grant|revoke|comment|security)\b|do\s+(?:\$|language\b))/i;

/** Puts a used database back as the migrations left it: its rows, its ids counting from 1, and its session's settings. */
async function putBack(pglite: PGlite): Promise<void> {
  await pglite.exec("discard all");
  const written = await writtenTables(pglite);
  if (written.length > 0) await pglite.exec(`truncate ${written.join(", ")} cascade`);
  // Every counter that moved, not `restart identity`: a refused insert takes an id and leaves its table's file empty.
  await pglite.query("select setval(format('%I.%I', schemaname, sequencename)::regclass, start_value, false) from pg_sequences where last_value is not null");
  for (const { table, rows } of inject("migrated").seeds) {
    await pglite.query(`insert into ${table} overriding system value select * from json_populate_recordset(null::${table}, $1::json)`, [rows]);
  }
}

/** One test's hold on a PGlite, as the console's `Db`. Once it is closed it answers nothing, whoever has the PGlite next. */
export function handleOn(pglite: PGlite, release: (reusable: boolean) => Promise<void>): Db {
  let open = true;
  let reusable = true;
  const wrap = (queryable: Pick<PGlite | Transaction, "query" | "exec">, transaction: Db["transaction"], close: Db["close"]): Db => {
    const check = (sql: string) => {
      if (!open) throw new Error("This test's database is closed.");
      if (CHANGES_SHAPE.test(sql)) reusable = false;
    };
    return {
      async query<R>(text: string, params?: readonly unknown[]) {
        check(text);
        const result = await queryable.query<R>(text, params as unknown[] | undefined);
        return { rows: result.rows };
      },
      async exec(sql) {
        check(sql);
        await queryable.exec(sql);
      },
      transaction,
      close,
    };
  };
  const nested = () => Promise.reject(new Error("nested transaction"));
  return wrap(
    pglite,
    (work) => pglite.transaction((tx) => work(wrap(tx, nested, async () => {}))) as Promise<never>,
    async () => {
      if (!open) return;
      open = false;
      await release(reusable);
    },
  );
}

/** A real Postgres, in this process, with the console's migrations applied and nothing else in it. */
export async function testDatabase(): Promise<Db> {
  const pglite = idle.pop() ?? new PGlite({ loadDataDir: await migratedDataDir() });
  return handleOn(pglite, async (reusable) => {
    if (!reusable) return pglite.close();
    await putBack(pglite);
    idle.push(pglite);
  });
}
