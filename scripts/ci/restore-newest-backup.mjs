#!/usr/bin/env node
// Prove an environment's newest offsite database backup can be restored, on a
// throwaway stack on an Actions runner. db-backup.yml's `restore-production`
// job runs the three steps in order:
//
//   restore-newest-backup.mjs fetch <staging|production> <dir>
//     Download the newest dump under the environment's prefix. Needs the four
//     BACKUP_S3_* names.
//   restore-newest-backup.mjs match <dir>
//     Leave in supabase/migrations/ only what the dump was taken under, so the
//     stack started next has the dump's schema (`db-restore.sh --data-only`
//     refuses any other). It deletes tracked files, so it runs only on an
//     Actions runner, whose checkout is thrown away.
//   restore-newest-backup.mjs restore <dir>
//     Load the dump into the local stack and compare every table's row count
//     with the dump's own.
//
// The dump is real members' data and this repository's logs are public, so
// everything here prints table names and totals and never a row: the load's
// output passes through `safeLoadLines`.
//
// Unit tests: scripts/ci/__tests__/restore-newest-backup.test.mjs.

import { spawnSync } from "node:child_process";
import { appendFileSync, createReadStream, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";

import { dumpLines, readDump } from "../lib/dump-fit.mjs";
import { readLocalMigrations } from "./check-migration-drift.mjs";
import { partitionMigrations } from "./check-migration-replay.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const LABEL = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;
// `db push` writes the ledger, so the load leaves it out.
const LEDGER_SCHEMA = "supabase_migrations.";

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

/** The newest dump in an `aws s3 ls` of an environment's prefix. Labels are UTC times, so the last in order. */
export function newestLabel(listing) {
  return listing
    .split("\n")
    .map((line) => /^\s*PRE (.+)\/$/.exec(line)?.[1])
    .filter((name) => name && LABEL.test(name))
    .sort()
    .at(-1);
}

const OWN_LINE = /^(==> | {4}\S|Error: |::warning::| {2}only in (dump|target): [0-9 ]*$)/;
// The Postgres messages shown whole: each names an object and quotes no value.
const NAMES_ONLY = new RegExp(
  '^(?:(?:duplicate key value|new row for relation "\\w+"|null value in column "\\w+" of relation "\\w+"|' +
    'insert or update on table "\\w+") violates [a-z -]*constraint(?: "\\w+")?|' +
    '[a-z]+ "[\\w.]+"(?: of relation "\\w+")? does not exist|permission denied for [a-z]+ \\w+)$',
);

/**
 * What of db-restore.sh's output may go to a public log: the script's own
 * lines, up to the first Postgres error, and that error's place and message
 * when the message is one that can't quote a value. Everything after it is
 * held back whatever it looks like, because DETAIL prints the failing row with
 * its line breaks, so a member's text can start a line of its own.
 */
export function safeLoadLines(stdout, stderr) {
  const shown = stdout.split("\n").filter((line) => OWN_LINE.test(line));
  const lines = stderr.split("\n").filter((line) => line.trim() !== "");
  let held = 0;
  for (const [i, line] of lines.entries()) {
    const postgres = /^(psql:[^ ]*:\d+: )?(ERROR|FATAL|psql):\s*/.exec(line);
    if (postgres) {
      const message = line.slice(postgres[0].length);
      shown.push(`${postgres[1] ?? ""}${postgres[2]}: ${NAMES_ONLY.test(message) ? message : "(message not shown)"}`);
      held += lines.length - i - 1;
      break;
    }
    if (OWN_LINE.test(line)) shown.push(line);
    else held += 1;
  }
  return { shown, held };
}

/**
 * The tables whose count after the load is not the dump's. A table the target
 * lacks is only a problem when the dump holds rows for it.
 *
 * @param {Map<string, { rows: number }>} dumped
 * @param {Map<string, number>} restored
 */
export function compareCounts(dumped, restored) {
  const problems = [];
  let tables = 0;
  let rows = 0;
  for (const [table, { rows: expected }] of dumped) {
    if (table.startsWith(LEDGER_SCHEMA)) continue;
    const actual = restored.get(table) ?? 0;
    if (actual !== expected) problems.push(`${table}: the dump has ${expected} row(s), the restored database ${actual}`);
    if (expected > 0) tables += 1;
    rows += expected;
  }
  return { problems, tables, rows };
}

/** `schema.table=count` lines (scripts/lib/table-counts.sql) as a map. */
export function readCounts(output) {
  return new Map(
    output
      .split("\n")
      .filter(Boolean)
      .map((line) => [line.slice(0, line.lastIndexOf("=")), Number(line.slice(line.lastIndexOf("=") + 1))]),
  );
}

/** A child's stdout. Its command line is never printed: it can carry an endpoint. */
function run(command, args, options = {}) {
  const child = spawnSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (child.error) fail(`${command} could not be run (${child.error.code ?? "unknown error"}).`);
  return child;
}

function fetchNewest(environment, dir) {
  const { BACKUP_S3_ENDPOINT: endpoint, BACKUP_S3_BUCKET: bucket } = process.env;
  const env = {
    ...process.env,
    AWS_ACCESS_KEY_ID: process.env.BACKUP_S3_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: process.env.BACKUP_S3_SECRET_ACCESS_KEY,
    AWS_DEFAULT_REGION: process.env.BACKUP_S3_REGION || "auto",
  };
  const aws = (args) => {
    const child = run("aws", [...args, "--endpoint-url", endpoint], { env, stdio: ["ignore", "pipe", "inherit"] });
    if (child.status !== 0) fail(`aws ${args[0]} ${args[1]} failed (exit ${child.status}); its own message is above.`);
    return child.stdout;
  };
  const label = newestLabel(aws(["s3", "ls", `s3://${bucket}/${environment}/`]));
  if (!label) fail(`The bucket holds no dump under ${environment}/.`);
  mkdirSync(dir, { recursive: true });
  aws(["s3", "cp", `s3://${bucket}/${environment}/${label}/`, dir, "--recursive", "--only-show-errors"]);
  console.log(`Downloaded the newest ${environment} dump, ${label}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `label=${label}\n`);
}

function match(dir) {
  if (process.env.GITHUB_ACTIONS !== "true") {
    fail("match deletes migration files from the checkout, so it runs only on an Actions runner.");
  }
  // The read db-restore.sh makes of the dump's ledger, from the same file.
  const ledger = run("bash", [
    "-c",
    'set -euo pipefail; gunzip -c "$1" | awk -f "$2" | sort -u',
    "ledger",
    join(dir, "data.sql.gz"),
    join(ROOT, "scripts/lib/dump-ledger-versions.awk"),
  ]);
  const versions = ledger.stdout.split("\n").filter(Boolean);
  if (ledger.status !== 0 || versions.length === 0) fail("The dump's applied migrations could not be read.");
  const migrations = join(ROOT, "supabase/migrations");
  const { pending, foreign } = partitionMigrations({
    local: readLocalMigrations(migrations),
    applied: versions.map((version) => ({ version })),
  });
  if (foreign.length > 0) {
    fail(`The dump was taken under migrations this checkout does not have: ${foreign.map((m) => m.version).join(" ")}`);
  }
  for (const { file } of pending) rmSync(join(migrations, file));
  console.log(`The stack will have the dump's ${versions.length} migrations (${pending.length} newer left out).`);
}

async function restore(dir) {
  // The dump carries production's API address, and a scheduled job here calls
  // it when something is due. Stop the stack's jobs before the rows arrive.
  const jobs = run("psql", [
    LOCAL_DB, "--no-psqlrc", "-q", "-v", "ON_ERROR_STOP=1", "-c",
    "do $$ begin if to_regclass('cron.job') is not null then perform cron.unschedule(jobid) from cron.job; end if; end $$",
  ]);
  if (jobs.status !== 0) fail("The throwaway stack's scheduled jobs could not be stopped, so nothing was loaded.");
  const load = run("bash", [
    join(ROOT, "scripts/db-restore.sh"),
    "--backup-dir", dir,
    "--db-url", LOCAL_DB,
    "--data-only",
  ]);
  const { shown, held } = safeLoadLines(load.stdout, load.stderr);
  for (const line of shown) console.log(line);
  if (held > 0) console.log(`(${held} line(s) of the load's output are not shown, because they can quote a row.)`);
  if (load.status !== 0) fail("The backup did not restore. The lines above say where it stopped.");

  const { tables: dumped } = await readDump(
    dumpLines(createReadStream(join(dir, "data.sql.gz")).pipe(createGunzip())),
  );
  const schemas = [...new Set([...dumped.keys()].map((table) => table.split(".")[0]))];
  const counted = run("psql", [
    LOCAL_DB, "--no-psqlrc", "-tA",
    "-v", "ON_ERROR_STOP=1", "-v", `schemas=${schemas.join(",")}`,
    "-f", join(ROOT, "scripts/lib/table-counts.sql"),
  ]);
  if (counted.status !== 0) fail("The restored tables could not be counted.");
  const { problems, tables, rows } = compareCounts(dumped, readCounts(counted.stdout));
  for (const problem of problems) console.error(`    ${problem}`);
  if (problems.length > 0) fail(`${problems.length} table(s) do not match the dump.`);
  if (rows === 0) fail("The dump holds no rows, so restoring it proves nothing.");
  const result = `Restored ${process.env.LABEL || "the dump"}: ${tables} tables with rows, every count the dump's own.`;
  console.log(result);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Backup restored on a throwaway database\n\n${result}\n`);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "fetch" && args.length === 2) fetchNewest(args[0], args[1]);
  else if (command === "match" && args.length === 1) match(args[0]);
  else if (command === "restore" && args.length === 1) await restore(args[0]);
  else {
    console.error("Usage: restore-newest-backup.mjs fetch <staging|production> <dir> | match <dir> | restore <dir>");
    process.exit(2);
  }
}
