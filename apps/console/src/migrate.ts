import { createHash } from "node:crypto";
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

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Applies every migration that has not run yet, each in its own transaction,
 * and returns the names it applied. Safe when two processes start at once:
 * every step, the bookkeeping table's own creation included, holds one lock,
 * so the second waits for the first and then finds nothing to do.
 *
 * A migration that already ran is never run again, so editing one would
 * change nothing on the machine while every test, on a fresh database, saw
 * the edit. Each one's checksum is therefore kept, and a file that no longer
 * matches stops the boot: the release fails its health check and the machine
 * goes back to the one before. `migrations.lock.json` catches the same edit
 * earlier, in the tests.
 */
export async function migrate(db: Db, migrations: readonly Migration[]): Promise<string[]> {
  await db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await tx.exec(
      "create schema if not exists console_meta; " +
        "revoke all on schema console_meta from public; " +
        "create table if not exists console_meta.migrations (name text primary key, sha256 text not null, applied_at timestamptz not null default now()); " +
        "alter table console_meta.migrations enable row level security; " +
        "revoke all on console_meta.migrations from public;",
    );
  });
  const applied: string[] = [];
  for (const migration of migrations) {
    const checksum = sha256(migration.sql);
    const ran = await db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
      const { rows } = await tx.query<{ sha256: string }>("select sha256 from console_meta.migrations where name = $1", [migration.name]);
      const before = rows[0];
      if (before) {
        if (before.sha256 !== checksum) {
          throw new Error(`Migration ${migration.name} was changed after it ran. Put it back and add a new migration instead.`);
        }
        return false;
      }
      await tx.exec(migration.sql);
      await tx.query("insert into console_meta.migrations (name, sha256) values ($1, $2)", [migration.name, checksum]);
      return true;
    });
    if (ran) applied.push(migration.name);
  }
  return applied;
}
