#!/usr/bin/env node

// What a deploy is about to apply, and whether any of it removes data (#7639).
//
// ── Why ─────────────────────────────────────────────────────────────────────
// Migrations apply with no click from the owner once the deploy's automated
// checks pass (#7333). A migration that drops a table or column, truncates,
// deletes rows or rewrites a column's type can't be undone by a later
// migration: the rows are gone. So the deploy takes a fresh offsite backup
// before applying one, and stops if the backup fails. This script is how it
// knows: it reads the environment's applied migrations from the Supabase
// Management API (the read check-migration-replay.mjs makes), lists what the
// commit would apply, and reads each pending file's SQL for statements that
// remove data.
//
// The deploy job reads the list too: it starts the disposable stack and boots
// the API on it only when something is pending.
//
// ── Conservative on purpose ─────────────────────────────────────────────────
// A false "yes" costs one backup, a few minutes. A false "no" costs data. So
// this lists what keeps data (`KEEPS_DATA`: defining things, grants, comments,
// plain inserts, ALTER without a dropped column or a type change, dropping a
// definition without cascade) and counts every other statement as removing
// it: an UPDATE of any shape, a DELETE, a MERGE, an upsert, a `select` or
// `call` that runs a function, dynamic SQL. A `do` block is judged statement
// by statement. A function body is not read: it runs when the function is
// called, and a call is not on the list. A file this can't read counts too.
// Statements are split by the lexer `executableSql` uses (lib/executable-sql.mjs),
// so a quoted semicolon or a function body never merges or hides one. Over the
// repo's last 60 migrations on 2026-12-11, 19 would have taken a backup, every
// one of them for an update, a delete, a drop or code that runs.
//
// ── Outputs ─────────────────────────────────────────────────────────────────
// To GITHUB_OUTPUT: `count` (pending files), `files` (their names, space
// separated), `removes_data` (true or false). The log names every pending file
// and every statement that matched.
//
// ── Where the migrations come from ───────────────────────────────────────────
// `supabase/migrations/` in the working directory, or, with MIGRATIONS_REF set,
// that commit's tree read from git's object store: the deploy job lists them
// before it checks the deployed commit out, from its trusted window.
//
// Env inputs:
//   SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF — required; from Infisical
//   TARGET_ENVIRONMENT — required; staging or production, for the log
//   MIGRATIONS_REF     — optional; a full commit SHA to read migrations from
//
// Exits 0 with the outputs written, 1 when the applied state can't be read or
// an input is missing: a list nobody could read is never "nothing pending".
// Unit tests: `scripts/ci/__tests__/classify-migration-risk.test.mjs`.

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { fetchAppliedMigrations, readLocalMigrations, readMigrationVersionsAtRef } from "./check-migration-drift.mjs";
import { partitionMigrations } from "./check-migration-replay.mjs";
import { requireEnv } from "./lib/env.mjs";
import { dollarTagAt, sqlStatements } from "./lib/executable-sql.mjs";
import { resilientFetch } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const MIGRATIONS_PATH = "supabase/migrations";

/**
 * The statements known to keep every row and value, matched against one
 * lowercased statement. Anything else counts as removing data: the list says
 * what is safe, never what is dangerous, so a statement nobody thought of (an
 * UPDATE behind an alias or a subquery, a MERGE, a `select` that runs a
 * function, a `do` block) gets a backup rather than a pass (#7639 review).
 */
export const KEEPS_DATA = Object.freeze([
  // Defines something. A function body runs when the function is called, and
  // a call (`select f()`, `call p()`, `perform`) is not on this list.
  /^create\b/,
  /^comment on\b/,
  /^(?:grant|revoke)\b/,
  /^security label\b/,
  /^(?:begin|commit|end|start transaction)\b/,
  /^(?:set|reset)\b/,
  /^(?:notify|analyze|vacuum)\b/,
  /^lock\b/,
  /^refresh materialized view\b/,
  // pg_notify (PostgREST's schema reload) and set_config change no row.
  /^select (?:pg_catalog\.)?(?:pg_notify|set_config)\s*\([^;]*\)$/,
  // An insert adds rows; one that updates on conflict rewrites them.
  /^insert into\b(?!.*\bon conflict\b.*\bdo update\b)/,
  // Removes a definition, not rows, unless it cascades.
  /^drop (?:policy|trigger|index|view|materialized view|function|procedure|type|domain|publication|rule|aggregate|operator|cast|event trigger)\b(?!.*\bcascade\b)/,
]);

/**
 * ALTER keeps data unless it drops a column (COLUMN is optional in Postgres)
 * or changes a column's type, which rewrites every value in it.
 */
const ALTER_REMOVES = [
  /\bdrop\s+(?!constraint\b|default\b|not\s+null\b|identity\b|expression\b)/,
  /\balter\s+(?:column\s+)?(?:"[^"]+"|[a-z_][a-z0-9_$]*)\s+(?:set\s+data\s+)?type\b/,
];

/** Why a statement counts as removing data, in a few words. */
export function whyRemoves(statement) {
  const lower = statement.toLowerCase();
  if (/^alter\b/.test(lower)) return ALTER_REMOVES[0].test(lower) ? "drops a column" : "changes a column's type, which rewrites every value in it";
  const first = lower.match(/^(?:with\b.*?\)\s*)?([a-z]+(?: [a-z]+)?)/)?.[1] ?? lower.slice(0, 20);
  if (/^drop table|^drop schema/.test(lower)) return "drops a table or schema";
  if (/^drop\b/.test(lower)) return "drops something with what depends on it";
  if (/^truncate\b/.test(lower)) return "truncates a table";
  if (/^delete\b/.test(lower) || (/^with\b/.test(lower) && /\bdelete\b/.test(lower))) return "deletes rows";
  if (/^update\b/.test(lower) || (/^with\b/.test(lower) && /\bupdate\b/.test(lower))) return "updates rows";
  if (/^insert\b/.test(lower)) return "updates rows on conflict";
  if (/^merge\b/.test(lower)) return "merges into a table";
  if (/^do\b/.test(lower)) return "runs a do block, which can change anything";
  if (/^(?:select|call|perform)\b/.test(lower)) return "runs code that can change anything";
  return `is a \`${first}\` statement, not one known to keep data`;
}

/**
 * PL/pgSQL that only steers (`begin`, `if … then`, `else`, a loop's head),
 * stripped from the front of a statement in a `do` body so the SQL it guards
 * is what gets judged. Stripping too much can only leave text no rule calls
 * safe, which counts as removing data.
 */
const CONTROL_PREFIX = /^(?:declare\b.*?\bbegin\b|begin\b|if\b.*?\bthen\b|elsif\b.*?\bthen\b|else\b|loop\b|(?:for|foreach|while)\b.*?\bloop\b|exception\s+when\b.*?\bthen\b)\s*/;
/** What a `do` body may hold beside SQL without changing a row. */
const CONTROL_ONLY = /^(?:$|end\b|raise\b|return\b|null$|continue\b|exit\b|[a-z_][a-z0-9_]*\s*:=)/;

/** A `do` block's statements are each judged; the block keeps data only if all of them do. */
function doBlockKeepsData(lower) {
  const head = /^do\s+(?:language\s+[a-z_]+\s+)?/.exec(lower);
  const tag = head && dollarTagAt(lower, head[0].length);
  if (!tag) return false;
  const bodyStart = head[0].length + tag.length;
  const bodyEnd = lower.indexOf(tag, bodyStart);
  if (bodyEnd === -1 || !/^(?:\s+language\s+[a-z_]+)?$/.test(lower.slice(bodyEnd + tag.length))) return false;
  return sqlStatements(lower.slice(bodyStart, bodyEnd)).every((statement) => {
    let rest = statement;
    for (let stripped = CONTROL_PREFIX.exec(rest); stripped; stripped = CONTROL_PREFIX.exec(rest)) rest = rest.slice(stripped[0].length);
    // `perform f()` and `execute '…'` run code nobody read here.
    if (/^(?:perform|execute)\b/.test(rest)) return false;
    return CONTROL_ONLY.test(rest) || keepsData(rest);
  });
}

/** Whether one statement is known to keep every row and value. */
export function keepsData(statement) {
  const lower = statement.toLowerCase();
  if (/^alter\b/.test(lower)) return !ALTER_REMOVES.some((pattern) => pattern.test(lower));
  if (/^do\b/.test(lower)) return doBlockKeepsData(lower);
  return KEEPS_DATA.some((pattern) => pattern.test(lower));
}

/** Every statement in `text` (a migration file) not known to keep data, with why. */
export function removingStatements(text) {
  return sqlStatements(text)
    .filter((statement) => !keepsData(statement))
    .map((statement) => ({
      what: whyRemoves(statement),
      statement: statement.length > 160 ? `${statement.slice(0, 160)}…` : statement,
    }));
}

/** The repo's migrations a database hasn't applied: the replay's own `pending` (check-migration-replay.mjs). */
export function pendingMigrations(local, applied) {
  return partitionMigrations({ local, applied }).pending;
}

/**
 * The verdict for a pending set: `{ files, removesData, findings }`, where each
 * finding is `{ file, what, statement }`. `readSql(file)` returns a file's text;
 * one it can't read is a finding, because unread SQL is not known to be safe.
 */
export function classifyPending(pending, readSql) {
  const findings = [];
  for (const { file } of pending) {
    let text;
    try {
      text = readSql(file);
    } catch (error) {
      findings.push({ file, what: "could not be read, so it counts as removing data", statement: error.message });
      continue;
    }
    for (const hit of removingStatements(text)) findings.push({ file, ...hit });
  }
  return { files: pending.map((m) => m.file), removesData: findings.length > 0, findings };
}

/** The log's lines for a verdict. */
export function describeVerdict({ files, removesData, findings }, environment) {
  if (files.length === 0) return [`Nothing is pending against ${environment}: this deploy applies no migration.`];
  const lines = [`${files.length} migration(s) pending against ${environment}:`, ...files.map((f) => `  + ${f}`)];
  if (!removesData) {
    lines.push("None of them drops, truncates, deletes or rewrites data, so no backup is taken first.");
    return lines;
  }
  lines.push("These statements remove or rewrite data, so a fresh offsite backup is taken before the apply:");
  for (const { file, what, statement } of findings) lines.push(`  - ${file} ${what}: ${statement}`);
  return lines;
}

/** The repo's migrations at `ref`, from git's object store, and a reader for their text. */
export function migrationsAtRef(ref, { exec = execFileSync } = {}) {
  if (!/^[0-9a-f]{40}$/.test(ref)) throw new Error(`MIGRATIONS_REF must be a full commit SHA; got ${ref.slice(0, 60)}.`);
  const local = readMigrationVersionsAtRef({ ref, runGit: (args) => exec("git", args, { encoding: "utf8" }) });
  // Seed migrations run to megabytes (20261107043100 is 2.7 MB); the default
  // 1 MB buffer would fail the read, which counts as removing data.
  const readSql = (file) =>
    exec("git", ["cat-file", "blob", `${ref}:${MIGRATIONS_PATH}/${file}`], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return { local, readSql };
}

/** The migrations in the working tree, and a reader for their text. */
export function migrationsOnDisk(cwd = process.cwd()) {
  const dir = join(cwd, MIGRATIONS_PATH);
  return { local: readLocalMigrations(dir), readSql: (file) => readFileSync(join(dir, file), "utf8") };
}

export async function runClassify({ env = process.env, fetchImpl = resilientFetch, source, logger = console } = {}) {
  const environment = requireEnv("TARGET_ENVIRONMENT", { env });
  const { local, readSql } = source ?? (env.MIGRATIONS_REF ? migrationsAtRef(env.MIGRATIONS_REF) : migrationsOnDisk());
  if (local.length === 0) throw new Error(`No migrations found in ${MIGRATIONS_PATH}; refusing to call that nothing pending.`);
  const remote = await fetchAppliedMigrations({
    accessToken: requireEnv("SUPABASE_ACCESS_TOKEN", { env }),
    projectRef: requireEnv("SUPABASE_PROJECT_REF", { env }),
    fetchImpl,
  });
  if (!remote.ok) throw new Error(`Could not read ${environment}'s applied migrations: ${remote.error}.`);
  const verdict = classifyPending(pendingMigrations(local, remote.migrations), readSql);
  for (const line of describeVerdict(verdict, environment)) logger.log(line);
  return verdict;
}

async function main() {
  const verdict = await runClassify();
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `count=${verdict.files.length}\nfiles=${verdict.files.join(" ")}\nremoves_data=${verdict.removesData}\n`,
    );
  }
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
