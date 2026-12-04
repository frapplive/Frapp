import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { Db } from "./db.js";

/** Any constant: it only has to be the same number in every console process. */
const MIGRATION_LOCK = 660_810;

export interface Migration {
  name: string;
  sql: string;
}

/** The console's migrations, in name order. They are its own, apart from the member database's. */
export function readMigrations(directory: string): Migration[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(directory, name), "utf8") }));
}

/**
 * Applies every migration that has not run yet, each in its own transaction,
 * and returns the names it applied. Safe when two processes start at once:
 * the second waits for the first, then finds nothing to do.
 */
export async function migrate(db: Db, migrations: readonly Migration[]): Promise<string[]> {
  await db.exec(
    "create schema if not exists console_meta; " +
      "revoke all on schema console_meta from public; " +
      "create table if not exists console_meta.migrations (name text primary key, applied_at timestamptz not null default now()); " +
      "alter table console_meta.migrations enable row level security; " +
      "revoke all on console_meta.migrations from public;",
  );
  const applied: string[] = [];
  for (const migration of migrations) {
    const ran = await db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
      const { rows } = await tx.query("select 1 from console_meta.migrations where name = $1", [migration.name]);
      if (rows.length > 0) return false;
      await tx.exec(migration.sql);
      await tx.query("insert into console_meta.migrations (name) values ($1)", [migration.name]);
      return true;
    });
    if (ran) applied.push(migration.name);
  }
  return applied;
}
