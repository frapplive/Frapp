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
//   restore-newest-backup.mjs files <staging|production>
//     Read every file back from the environment's offsite mirror and compare
//     its content with the hash Storage recorded, then put a sample of them
//     into the local stack's Storage and read those back. Needs the four
//     BACKUP_S3_* names, and SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the
//     environment's, only read).
//
// The nightly mirror checks that each file is there at the right length;
// `files` is what checks the bytes.
//
// The dump is real members' data and this repository's logs are public, so
// everything here prints table names and totals and never a row, a file's
// path or its content: the load's output passes through `safeLoadLines`.
//
// Unit tests: scripts/ci/__tests__/restore-newest-backup.test.mjs.

import { spawnSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { appendFileSync, createReadStream, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";

import { dumpLines, readDump } from "../lib/dump-fit.mjs";
import {
  STORAGE_BACKUP_PREFIXES,
  assertStorageBackupTarget,
  backupKey,
  downloadObject,
  runPool,
  sha256,
  stillListed,
  uploadObject,
  withRetry,
} from "../storage-backup.mjs";
import { parseStatusEnv } from "./boot-api-on-rehearsal.mjs";
import { readLocalMigrations } from "./check-migration-drift.mjs";
import { partitionMigrations } from "./check-migration-replay.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const LOCAL_STORAGE = "http://127.0.0.1:54321";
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

const READ_CONCURRENCY = 24;
const SAMPLE_PER_BUCKET = 25;
const SAMPLE_MAX_BYTES = 20 * 1024 * 1024;

/** AWS's percent-encoding of an object key: everything but the unreserved set, slashes kept. */
const encodeKey = (key) =>
  key
    .split("/")
    .map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");

/**
 * A signed GET of one object (AWS Signature Version 4, which R2 takes). The
 * `aws` CLI starts Python for every call, which is hours for tens of thousands
 * of files, and a `cp --recursive` needs more disk than a runner has.
 */
export function signedGet({ endpoint, bucket, key, accessKeyId, secretAccessKey, region = "auto", now = new Date() }) {
  const url = new URL(`${endpoint.replace(/\/+$/, "")}/${bucket}/${encodeKey(key)}`);
  const at = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const scope = `${at.slice(0, 8)}/${region}/s3/aws4_request`;
  const empty = sha256("");
  const signed = "host;x-amz-content-sha256;x-amz-date";
  const request = `GET\n${url.pathname}\n\nhost:${url.host}\nx-amz-content-sha256:${empty}\nx-amz-date:${at}\n\n${signed}\n${empty}`;
  const hmac = (secret, text) => createHmac("sha256", secret).update(text).digest();
  const signingKey = [at.slice(0, 8), region, "s3", "aws4_request"].reduce(hmac, `AWS4${secretAccessKey}`);
  const signature = hmac(signingKey, `AWS4-HMAC-SHA256\n${at}\n${scope}\n${sha256(request)}`).toString("hex");
  return {
    url: url.href,
    headers: {
      "x-amz-content-sha256": empty,
      "x-amz-date": at,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
    },
  };
}

/**
 * Whether `body` is what Storage recorded for the file. A file uploaded in one
 * piece has its MD5 as its etag; one uploaded in parts has a hash of hashes
 * (`<md5>-<parts>`), which says nothing about the whole, so it answers null and
 * the caller compares the bytes with Storage's own copy.
 */
export function matchesEtag(body, etag) {
  if (!/^[0-9a-f]{32}$/.test(etag ?? "")) return null;
  return createHash("md5").update(body).digest("hex") === etag;
}

/** Up to `perBucket` live files of each bucket, spread evenly over its list, none over `maxBytes`. */
export function sampleOf(records, { perBucket = SAMPLE_PER_BUCKET, maxBytes = SAMPLE_MAX_BYTES } = {}) {
  const byBucket = Map.groupBy(
    records.filter((o) => !o.deleted_at && o.size <= maxBytes),
    (o) => o.bucket,
  );
  return [...byBucket.values()].flatMap((list) => {
    const step = Math.max(1, list.length / perBucket);
    return Array.from({ length: Math.min(perBucket, list.length) }, (_, i) => list[Math.floor(i * step)]);
  });
}

/** An error whose message holds no path, chapter or address, so it may be printed. */
class Unproven extends Error {}

/** What of an error may reach the public log. Storage's and `fetch`'s own messages name a folder or a host. */
const printable = (error) =>
  error instanceof Unproven ? error.message : `no usable answer (${error?.status ? `HTTP ${error.status}` : "the connection failed"})`;

/**
 * Read every file a manifest lists and prove its content, then put the sample
 * into `local` and read it back. `read(key)` answers one offsite object's
 * bytes. Returns the totals and, for each file that isn't proven, why, with no path.
 */
export async function proveFiles({ manifest, prefix, read, source, local, fetchImpl = fetch, sleep, log = () => {} }) {
  const records = manifest.objects.filter((o) => !o.lost_offsite_at);
  const sampled = new Set(sampleOf(records));
  const total = { read: 0, bytes: 0, byHash: 0, byCopy: 0, bySize: 0, restored: 0, lost: manifest.objects.length - records.length };

  /** Storage's own copy; null once the file is gone from Storage, when only the length written is left to compare. */
  const liveCopy = async (o) => {
    if (o.deleted_at) return null;
    const at = { ...source, bucket: o.bucket, path: o.path, fetchImpl, sleep };
    try {
      return await withRetry(() => downloadObject(at), { sleep });
    } catch (error) {
      if (await stillListed(at)) throw error;
      return null;
    }
  };

  const { failures } = await runPool(records, { limit: READ_CONCURRENCY, maxFailures: 50 }, async (o) => {
    const body = await withRetry(() => read(backupKey(prefix, o.bucket, o.path)), { sleep });
    total.read += 1;
    total.bytes += body.length;
    if (total.read % 2000 === 0) log(`  ${total.read} of ${records.length} files read`);
    const matches = matchesEtag(body, o.etag);
    if (matches === false) throw new Unproven("not the content Storage recorded");
    if (matches) total.byHash += 1;
    else {
      const live = await liveCopy(o);
      if (live ? sha256(live) !== sha256(body) : body.length !== (o.backed_up_bytes ?? o.size)) {
        throw new Unproven("not the content Storage holds");
      }
      total[live ? "byCopy" : "bySize"] += 1;
    }
    if (sampled.has(o)) {
      const at = { ...local, bucket: o.bucket, path: o.path, fetchImpl };
      await withRetry(() => uploadObject({ ...at, body, contentType: o.mime_type }), { sleep }).catch(() => {
        throw new Unproven("the throwaway Storage did not take it back");
      });
      const back = await withRetry(() => downloadObject(at), { sleep });
      if (sha256(back) !== sha256(body)) throw new Unproven("came back from the throwaway Storage changed");
      total.restored += 1;
    }
  });

  const problems = [...Map.groupBy(failures, ({ item, error }) => `${item.bucket}: ${printable(error)}`)].map(
    ([why, list]) => `${list.length} file(s) in ${why}`,
  );
  if (failures.length === 0 && total.read !== records.length) problems.push(`only ${total.read} of ${records.length} files were read`);
  if (total.restored === 0) problems.push("no file was put back into Storage, so restoring is not proven");
  if (manifest.behind) problems.push(`the mirror is still catching up (${manifest.behind.left ?? "some"} left), so some files have no backup yet`);
  return { problems, total };
}

async function files(environment) {
  const prefix = STORAGE_BACKUP_PREFIXES[environment];
  if (!prefix) fail(`'${environment}' is not an environment with a files backup.`);
  const need = (name) => process.env[name] || fail(`${name} is not set.`);
  const source = { supabaseUrl: need("SUPABASE_URL"), serviceKey: need("SUPABASE_SERVICE_ROLE_KEY") };
  assertStorageBackupTarget({ supabaseUrl: source.supabaseUrl, prefix, mode: "verify", expectedEnvironment: environment });
  const serviceKey = parseStatusEnv(run("supabase", ["status", "-o", "env"]).stdout).get("SERVICE_ROLE_KEY");
  if (!serviceKey) fail("The throwaway stack gave no service key, so nothing can be put back into its Storage.");
  const bucket = {
    endpoint: need("BACKUP_S3_ENDPOINT"),
    bucket: need("BACKUP_S3_BUCKET"),
    accessKeyId: need("BACKUP_S3_ACCESS_KEY_ID"),
    secretAccessKey: need("BACKUP_S3_SECRET_ACCESS_KEY"),
    region: process.env.BACKUP_S3_REGION || "auto",
  };
  const read = async (key) => {
    const { url, headers } = signedGet({ ...bucket, key });
    const res = await fetch(url, { headers });
    if (!res.ok) throw Object.assign(new Unproven(`the offsite bucket answered HTTP ${res.status}`), { status: res.status });
    return Buffer.from(await res.arrayBuffer());
  };

  const manifest = JSON.parse(
    String(await withRetry(() => read(`${prefix}/manifest.json`)).catch((error) => fail(`The files' manifest: ${printable(error)}.`))),
  );
  const { problems, total } = await proveFiles({
    manifest, prefix, read, source, local: { supabaseUrl: LOCAL_STORAGE, serviceKey }, log: console.log,
  });
  for (const problem of problems) console.error(`    ${problem}`);
  if (problems.length > 0) fail("The files' backup is not proven. The lines above say why.");
  const result =
    `Read back all ${total.read} files (${(total.bytes / 1e9).toFixed(1)} GB) from the mirror of ${manifest.generated_at}: ` +
    `${total.byHash} match the hash Storage recorded, ${total.byCopy} match Storage's own copy byte for byte, and ` +
    `${total.bySize} already deleted from Storage match the length written. ${total.restored} put into a throwaway Storage came back unchanged.` +
    (total.lost > 0 ? ` ${total.lost} deleted file(s) the mirror had already recorded as lost were not read.` : "");
  console.log(result);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Files read back from the backup\n\n${result}\n`);
}

if (isInvokedDirectly(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "fetch" && args.length === 2) fetchNewest(args[0], args[1]);
  else if (command === "match" && args.length === 1) match(args[0]);
  else if (command === "restore" && args.length === 1) await restore(args[0]);
  else if (command === "files" && args.length === 1) await files(args[0]);
  else {
    console.error("Usage: restore-newest-backup.mjs fetch <staging|production> <dir> | match <dir> | restore <dir> | files <staging|production>");
    process.exit(2);
  }
}
