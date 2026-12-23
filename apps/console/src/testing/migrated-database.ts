import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import type { TestProject } from "vitest/node";

import { migrate, readMigrations } from "../migrate.js";
import { handleOn, MIGRATIONS, type Migrated, writtenTables } from "./database.js";

/**
 * Applies the console's migrations once a run, for every spec file's databases
 * to start from. Replaying them took each of some sixty files two seconds.
 */
export default async function setup(project: TestProject) {
  const dir = await mkdtemp(join(tmpdir(), "console-migrated-"));
  const make = async () => {
    const pglite = new PGlite();
    await migrate(
      handleOn(pglite, async () => {}),
      readMigrations(MIGRATIONS),
    );
    const seeds: Migrated["seeds"] = [];
    for (const table of await writtenTables(pglite)) {
      const { rows } = await pglite.query<{ rows: string | null }>(`select json_agg(t)::text as rows from ${table} t`);
      if (rows[0]?.rows) seeds.push({ table, rows: rows[0].rows });
    }
    const dataDir = join(dir, "data.tar");
    await writeFile(dataDir, Buffer.from(await (await pglite.dumpDataDir("none")).arrayBuffer()));
    await pglite.close();
    project.provide("migrated", { dataDir, seeds });
  };
  await make();
  // Watching: a migration may be what changed.
  project.onTestsRerun(make);
  return () => rm(dir, { recursive: true, force: true });
}
