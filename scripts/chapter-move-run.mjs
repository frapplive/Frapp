#!/usr/bin/env node
//
// CLI for the chapter move (#7334). The decisions live in
// `scripts/chapter-move.mjs`; this file is the I/O around them.
//
//   plan  read-only. What the move would do to this target: whether it has
//         applied the migrations the dump was taken under, which tables keep
//         the target's own rows, which are emptied, and for every other table
//         the rows the dump brings against the rows the target holds now.
//   move  take the kept tables' counts, load the dump with
//         `db-restore.sh --data-only`, which empties the staging-only tables
//         and loads nothing into them, then prove the result: every table's count against
//         the dump, and no row pointing at a row that is not there.
//   signin prove a moved member can sign in: pick one member of exactly one
//         chapter, sign in as them through the target's auth server, and read
//         the chapter out of the token. Rehearsals only: it signs in as a real
//         person, so it refuses a target that is not a local stack.
//
// Usage:
//   node scripts/chapter-move-run.mjs plan --backup-dir <dir> --db-url <url>
//   node scripts/chapter-move-run.mjs move --backup-dir <dir> --db-url <url> [--force]
//                                           [--private-data]
//   node scripts/chapter-move-run.mjs signin --db-url <url>
//       (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY name the same local stack)
//
// `--backup-dir` is a `db-backup.sh` directory of the SOURCE (staging).
// `--db-url` is the TARGET. `move` REPLACES the target's data and passes
// `--force` through to `db-restore.sh`, whose fences still apply: a non-local
// target needs `--force`, and production needs DB_RESTORE_ALLOW_PRODUCTION=true
// as well. Procedure: docs/ops/database/chapter-move.md.
//
// It prints table names and counts, never a row: this repository's Actions
// logs are public and the data is a real chapter's. The one place a row could
// still reach the log is Postgres itself, which quotes the failing row when a
// load stops. `--private-data` is for any dump of real people: it shows the
// restore script's own lines and each Postgres ERROR line, and holds back the
// DETAIL and CONTEXT lines that carry the row.

import { spawnSync } from "node:child_process";
import { appendFileSync, createReadStream, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";

import {
  CLEARED_TABLES,
  KEPT_TABLES,
  compareCounts,
  dumpSchemas,
  ledgerProblems,
  loadArgs,
  orphanQueries,
  quoteTable,
  safeLoadLines,
} from "./chapter-move.mjs";
import { FIT_HELP, planLoad, readDump, readTarget } from "./lib/dump-fit.mjs";
import { compareLedgers } from "./lib/dump-ledger.mjs";

const SCRIPTS = dirname(fileURLToPath(import.meta.url));

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = { command, backupDir: "", dbUrl: "", force: false, privateData: false };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--backup-dir") opts.backupDir = rest[(i += 1)] ?? "";
    else if (arg === "--db-url") opts.dbUrl = rest[(i += 1)] ?? "";
    else if (arg === "--force") opts.force = true;
    else if (arg === "--private-data") opts.privateData = true;
    else fail(`unknown argument '${arg}'`);
  }
  if (command !== "plan" && command !== "move" && command !== "signin") {
    fail("the first argument is `plan`, `move` or `signin`");
  }
  if (!opts.dbUrl) fail("--db-url is required");
  if (command === "signin") return opts;
  if (!opts.backupDir) fail("--backup-dir is required");
  if (!existsSync(join(opts.backupDir, "data.sql.gz"))) {
    fail(`no data.sql.gz in ${opts.backupDir}: --backup-dir takes a db-backup.sh directory`);
  }
  return opts;
}

/**
 * One query's rows, as unaligned text lines. psql, as `db-restore.sh` connects.
 * `what` is `--command <sql>` or `--file <path>`, with any `--variable` pairs.
 *
 * A failed psql is reported here and never thrown: Node's own error for a
 * failed child quotes the whole command line, and the database URL on it
 * carries the password. psql has already said what went wrong on stderr.
 */
function psql(dbUrl, what) {
  const run = spawnSync(
    "psql",
    ["--dbname", dbUrl, "--no-psqlrc", "--tuples-only", "--no-align", "--variable", "ON_ERROR_STOP=1", ...what],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] },
  );
  if (run.error) fail(`psql could not be run (${run.error.code ?? "unknown error"}).`);
  if (run.status !== 0) fail(`a query against the target failed (psql exit ${run.status}); its own message is above.`);
  return run.stdout.split("\n").filter((line) => line !== "");
}

const query = (dbUrl, sql) => psql(dbUrl, ["--command", sql]);

const SCHEMA_NAME = /^[a-z_]+$/;

/** `('public', 'auth')` for the schemas the dump carries. */
function schemaList(schemas) {
  for (const schema of schemas) {
    if (!SCHEMA_NAME.test(schema)) fail(`the dump names a schema this script will not put in a query: ${JSON.stringify(schema)}`);
  }
  if (schemas.length === 0) fail("the dump carries no table rows at all, so there is nothing to move.");
  return schemas.map((schema) => `'${schema}'`).join(", ");
}

/** Rows per ordinary table in the dump's schemas, exactly counted. */
function tableCounts(dbUrl, schemas) {
  schemaList(schemas);
  const lines = psql(dbUrl, [
    "--variable", `schemas=${schemas.join(",")}`,
    "--file", join(SCRIPTS, "lib", "table-counts.sql"),
  ]);
  const counts = new Map();
  for (const line of lines) {
    const at = line.lastIndexOf("=");
    counts.set(line.slice(0, at), Number(line.slice(at + 1)));
  }
  return counts;
}

/** Every foreign key whose rows the load writes or leaves. */
function foreignKeys(dbUrl, schemas) {
  const inSchemas = schemaList(schemas);
  // jsonb, not json: its text form is one line, which `query` reads back whole.
  const [json] = query(
    dbUrl,
    `SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM (
       SELECT con.conname AS name,
              cn.nspname || '.' || c.relname AS child,
              pn.nspname || '.' || p.relname AS parent,
              (SELECT array_agg(a.attname ORDER BY u.ord)
                 FROM unnest(con.conkey) WITH ORDINALITY u(attnum, ord)
                 JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = u.attnum) AS child_columns,
              (SELECT array_agg(a.attname ORDER BY u.ord)
                 FROM unnest(con.confkey) WITH ORDINALITY u(attnum, ord)
                 JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = u.attnum) AS parent_columns
         FROM pg_constraint con
         JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace cn ON cn.oid = c.relnamespace
         JOIN pg_class p ON p.oid = con.confrelid JOIN pg_namespace pn ON pn.oid = p.relnamespace
        WHERE con.contype = 'f' AND cn.nspname IN (${inSchemas}) AND pn.nspname IN (${inSchemas})
        ORDER BY 2, 1
     ) k`,
  );
  return JSON.parse(json);
}

/** Foreign keys that have rows pointing at nothing, with how many. */
function orphans(dbUrl, schemas) {
  const checks = orphanQueries(foreignKeys(dbUrl, schemas));
  if (checks.length === 0) return { checked: 0, found: [] };
  const sql = checks
    .map((check, index) => `SELECT ${index} AS i, (${check.sql}) AS orphans`)
    .join("\nUNION ALL\n");
  const found = [];
  for (const line of query(dbUrl, `SELECT i || '=' || orphans FROM (${sql}) q WHERE orphans > 0 ORDER BY i`)) {
    const [index, count] = line.split("=").map(Number);
    found.push({ ...checks[index], orphans: count });
  }
  return { checked: checks.length, found };
}

async function dumpShape(backupDir) {
  const lines = createInterface({
    input: createReadStream(join(backupDir, "data.sql.gz")).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  return readDump(lines);
}

const rowsOf = (dump) => new Map([...dump.tables].map(([table, shape]) => [table, shape.rows]));

/**
 * The migrations the dump was taken under, read by the one script that reads
 * them for `db-restore.sh` too.
 */
function dumpLedger(backupDir) {
  const run = spawnSync(
    "bash",
    ["-c", 'set -o pipefail; gunzip -c "$1" | awk -f "$2"', "dump-ledger", join(backupDir, "data.sql.gz"), join(SCRIPTS, "lib", "dump-ledger-versions.awk")],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (run.error || run.status !== 0) fail("the dump's applied migrations could not be read from data.sql.gz.");
  return run.stdout.split("\n").filter((line) => line !== "");
}

/**
 * What `db-restore.sh` will do with this dump on this target, decided by the
 * code the restore itself runs (scripts/lib/dump-fit.mjs), so `plan` cannot
 * say one thing and the load do another.
 */
function loadPlan(dbUrl, dump) {
  return planLoad(dump, readTarget(psql(dbUrl, ["--file", join(SCRIPTS, "lib", "target-shape.sql")])), {
    keep: KEPT_TABLES.map((entry) => entry.table),
    empty: CLEARED_TABLES.map((entry) => entry.table),
  });
}

function report(title, rows, problems, extra = [], notes = []) {
  const cell = (value) => (value === null || value === undefined ? "—" : String(value));
  const shown = rows.filter((row) => row.kind !== "moved" || (row.dumped ?? 0) > 0 || (row.actual ?? 0) > 0);
  const lines = [
    `## ${title}`,
    "",
    ...extra,
    "| Table | What happens | Rows in staging's dump | Rows in the target |",
    "| --- | --- | ---: | ---: |",
    ...shown.map(
      (row) =>
        `| \`${row.table}\` | ${row.kind === "kept" ? "target keeps its own" : row.kind === "cleared" ? "emptied" : "replaced"} | ${cell(row.dumped)} | ${cell(row.actual)} |`,
    ),
    "",
    `${rows.length - shown.length} more tables are empty on both sides.`,
    "",
    problems.length === 0 ? "**No problems.**" : `**${problems.length} problem(s):**`,
    ...problems.map((problem) => `- ${problem}`),
    "",
    ...notes.map((note) => `Note: ${note}`),
    ...(notes.length > 0 ? [""] : []),
  ];
  const text = lines.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

/** Problems with the two lists that are knowable before anything is written. */
function listProblems(actual) {
  const problems = [];
  for (const { table } of [...KEPT_TABLES, ...CLEARED_TABLES]) {
    quoteTable(table);
    if (!actual.has(table)) {
      problems.push(`${table} is listed in scripts/chapter-move.mjs but is not a table in the target.`);
    }
  }
  return problems;
}

async function plan(opts) {
  const dump = await dumpShape(opts.backupDir);
  const dumped = rowsOf(dump);
  const actual = tableCounts(opts.dbUrl, dumpSchemas(dumped));
  const { rows } = compareCounts(dumped, actual, actual);
  const ledger = compareLedgers(
    dumpLedger(opts.backupDir),
    query(opts.dbUrl, "SELECT version FROM supabase_migrations.schema_migrations ORDER BY 1"),
  );
  const fitted = loadPlan(opts.dbUrl, dump);
  const problems = [...ledgerProblems(ledger), ...listProblems(actual), ...fitted.problems];
  // The kept and the cleared tables are the table above; the notes worth
  // reading here are the ones about a table or sequence the target lacks.
  const notes = fitted.notes.filter((note) => !note.startsWith("keeping "));
  report(
    "Chapter move: the plan",
    rows,
    problems,
    [
      "Nothing was written. The last column is the target as it is now.",
      "",
      ...(ledger.same ? [`Both sides have applied the same ${ledger.matched} migrations.`, ""] : []),
    ],
    [...notes, ...(fitted.problems.length > 0 ? [FIT_HELP] : [])],
  );
  process.exit(problems.length === 0 ? 0 : 1);
}

async function move(opts) {
  const dumped = rowsOf(await dumpShape(opts.backupDir));
  const schemas = dumpSchemas(dumped);
  const before = tableCounts(opts.dbUrl, schemas);
  const early = listProblems(before);
  if (early.length > 0) {
    for (const problem of early) console.error(`Error: ${problem}`);
    fail("nothing was written.");
  }

  // Whether the dump fits the target is `db-restore.sh`'s to refuse, which it
  // does before it empties anything; `plan` shows the same judgement first.
  const args = [
    join(SCRIPTS, "db-restore.sh"),
    "--backup-dir", opts.backupDir,
    "--db-url", opts.dbUrl,
    "--data-only",
    ...(opts.force ? ["--force"] : []),
    ...loadArgs(),
  ];
  const load = opts.privateData
    ? spawnSync("bash", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] })
    : spawnSync("bash", args, { stdio: "inherit" });
  if (opts.privateData) {
    const { shown, held } = safeLoadLines(`${load.stdout ?? ""}\n${load.stderr ?? ""}`);
    for (const line of shown) console.log(line);
    if (held > 0) console.log(`(${held} line(s) of the load's output are not shown, because they can quote a row.)`);
  }
  if (load.status !== 0) {
    fail("the load did not finish. It runs in one transaction, so the target is as it was.");
  }

  const actual = tableCounts(opts.dbUrl, schemas);
  const { problems, notes, rows } = compareCounts(dumped, actual, before);
  const { checked, found } = orphans(opts.dbUrl, schemas);
  for (const orphan of found) {
    problems.push(
      `${orphan.child} has ${orphan.orphans} row(s) whose ${orphan.name} points at a row ${orphan.parent} does not have.`,
    );
  }
  report(
    "Chapter move: the result",
    rows,
    problems,
    [`Checked ${checked} foreign keys for rows that point at nothing.`, ""],
    notes,
  );
  if (problems.length > 0) {
    fail("the data is loaded, but the checks above did not pass. Read them before anyone signs in.");
  }
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "host.docker.internal"]);

async function signin(opts) {
  const supabaseUrl = process.env.SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!supabaseUrl || !serviceKey) fail("signin needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  for (const [name, value] of [["--db-url", opts.dbUrl], ["SUPABASE_URL", supabaseUrl]]) {
    if (!LOCAL_HOSTS.has(new URL(value).hostname)) {
      fail(`${name} is not a local stack. signin signs in as a real member, which only a rehearsal on a copy may do.`);
    }
  }

  // One member of exactly one chapter, who has not chosen another tenant as
  // their active one: the token hook honours that choice first (a council
  // they also belong to, say) and only then falls back to the one chapter.
  // For this member it must put that chapter in the token, so its absence is
  // a fault and not a maybe.
  const [picked] = query(
    opts.dbUrl,
    `SELECT au.email || '|' || au.id || '|' || min(m.chapter_id::text)
       FROM auth.users au
       JOIN public.users u ON u.supabase_auth_id = au.id
       JOIN public.members m ON m.user_id = u.id
       JOIN public.chapters c ON c.id = m.chapter_id AND c.kind = 'chapter'
      WHERE au.email IS NOT NULL AND au.deleted_at IS NULL AND au.banned_until IS NULL
        AND (u.active_chapter_id IS NULL OR u.active_chapter_id = m.chapter_id)
      GROUP BY au.email, au.id
     HAVING count(*) = 1
      ORDER BY random() LIMIT 1`,
  );
  if (!picked) fail("no member of exactly one chapter has a sign-in, so there is nobody to sign in as.");
  const [email, authId, chapterId] = picked.split("|");

  const headers = { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" };
  // Never the response body in an error: it names the member.
  const link = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers,
    body: JSON.stringify({ type: "magiclink", email }),
  });
  if (!link.ok) fail(`the auth server refused to start a sign-in for the member (HTTP ${link.status}).`);
  const { hashed_token: tokenHash } = await link.json();
  const verify = await fetch(`${supabaseUrl}/auth/v1/verify`, {
    method: "POST",
    headers,
    body: JSON.stringify({ type: "magiclink", token_hash: tokenHash }),
  });
  if (!verify.ok) fail(`the auth server refused the member's sign-in (HTTP ${verify.status}).`);
  const { access_token: accessToken } = await verify.json();
  const claims = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString("utf8"));
  if (claims.sub !== authId) fail("the token is for someone other than the member who signed in.");
  if (claims.active_chapter_id !== chapterId) {
    fail("the member signed in, but the token does not carry their chapter: the token hook did not find their membership.");
  }
  const line = "A member of exactly one chapter signed in on the moved data, and the token carries their chapter.";
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${line}\n`);
}

const opts = parseArgs(process.argv.slice(2));
await { plan, move, signin }[opts.command](opts);
