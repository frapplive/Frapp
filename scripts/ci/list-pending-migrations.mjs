#!/usr/bin/env node

// Lists the migrations a deploy is about to apply (#7639).
//
// Migrations apply with no click from the owner once the deploy's automated
// checks pass (#7333), so a deploy that carries one rehearses it, boots both
// API builds on the result, and takes a fresh offsite backup right before the
// apply. This script is how it knows whether it carries one: it compares the
// environment's applied migrations, read from the Supabase Management API (the
// read check-migration-replay.mjs makes), with the ones the commit holds.
//
// The backup is taken for every migration, whatever its SQL does (Paul,
// 2026-12-21, #8663). Until then this script read each file's statements and
// asked for one only when a statement could remove data.
//
// To GITHUB_OUTPUT: `count` (pending files) and `files` (their names, space
// separated). The log names every pending file.
//
// Env inputs:
//   SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF: required; from Infisical
//   TARGET_ENVIRONMENT: required; `production`, for the log
//   MIGRATIONS_REF: required; the full commit SHA to read migrations from, out
//     of git's object store, because the deploy job runs this from its trusted
//     window, before it checks the deployed commit out
//
// Exits 0 with the outputs written, 1 when the applied state can't be read or
// an input is missing: a list nobody could read is never "nothing pending".
// Unit tests: `scripts/ci/__tests__/list-pending-migrations.test.mjs`.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { fetchAppliedMigrations } from "./check-migration-drift.mjs";
import { readMigrationVersionsAtRef } from "./lib/migration-files.mjs";
import { partitionMigrations } from "./check-migration-replay.mjs";
import { requireEnv } from "./lib/env.mjs";
import { resilientFetch } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/** The repo's migrations at `ref`, from git's object store. */
export function migrationsAtRef(ref, { exec = execFileSync } = {}) {
  if (!/^[0-9a-f]{40}$/.test(ref)) throw new Error(`MIGRATIONS_REF must be a full commit SHA; got ${ref.slice(0, 60)}.`);
  return readMigrationVersionsAtRef({ ref, runGit: (args) => exec("git", args, { encoding: "utf8" }) });
}

/** The log's lines for the pending files. */
export function describePending(files, environment) {
  if (files.length === 0) return [`Nothing is pending against ${environment}: this deploy applies no migration.`];
  return [
    `${files.length} migration(s) pending against ${environment}, so a fresh offsite backup is taken before the apply:`,
    ...files.map((file) => `  + ${file}`),
  ];
}

/** The names of the migrations `environment` hasn't applied, logged as it returns them. */
export async function listPending({ env = process.env, fetchImpl = resilientFetch, readLocal = migrationsAtRef, logger = console } = {}) {
  const environment = requireEnv("TARGET_ENVIRONMENT", { env });
  const local = readLocal(requireEnv("MIGRATIONS_REF", { env }));
  if (local.length === 0) throw new Error("No migrations found in the commit; refusing to call that nothing pending.");
  const remote = await fetchAppliedMigrations({
    accessToken: requireEnv("SUPABASE_ACCESS_TOKEN", { env }),
    projectRef: requireEnv("SUPABASE_PROJECT_REF", { env }),
    fetchImpl,
  });
  if (!remote.ok) throw new Error(`Could not read ${environment}'s applied migrations: ${remote.error}.`);
  const files = partitionMigrations({ local, applied: remote.migrations }).pending.map((m) => m.file);
  for (const line of describePending(files, environment)) logger.log(line);
  return files;
}

async function main() {
  const files = await listPending();
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `count=${files.length}\nfiles=${files.join(" ")}\n`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
