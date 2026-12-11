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
// the patterns below match more than they need to (a `drop … cascade` of
// anything, a string literal that happens to read `delete from`), and anything
// this can't read (a file it can't open) counts as removing data. What it
// leaves out on purpose: a function body (`as $$ … $$`), which runs when the
// function is called, not when the migration applies. A `do $$ … $$` block
// runs at apply time and is read like any other statement.
//
// ── Outputs ─────────────────────────────────────────────────────────────────
// To GITHUB_OUTPUT: `count` (pending files), `files` (their names, space
// separated), `removes_data` (true or false). The log names every pending file
// and every statement that matched.
//
// ── Where the migrations come from ───────────────────────────────────────────
// `supabase/migrations/` in the working directory, or, with MIGRATIONS_REF set,
// that commit's tree read from git's object store: the deploy's backup job
// checks out the trusted ref and must not run anything from the deployed one.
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

import { fetchAppliedMigrations, parseMigrationFilename, readLocalMigrations } from "./check-migration-drift.mjs";
import { requireEnv } from "./lib/env.mjs";
import { executableSql } from "./lib/executable-sql.mjs";
import { resilientFetch } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const MIGRATIONS_PATH = "supabase/migrations";

/**
 * The statement shapes that remove or rewrite data, each with the words the
 * log uses for it. Matched against one statement at a time, lowercased, after
 * comments and function bodies are gone.
 */
export const REMOVING_PATTERNS = Object.freeze([
  { what: "drops a table", pattern: /^drop\s+table\b/ },
  { what: "drops a schema", pattern: /^drop\s+schema\b/ },
  { what: "drops with cascade, which takes dependent columns and rows with it", pattern: /^drop\b.*\bcascade\b/ },
  // `alter table t drop c` drops column c; COLUMN is optional in Postgres.
  // What else can follow `drop` in ALTER TABLE removes no rows.
  {
    what: "drops a column",
    pattern: /^alter\s+table\b.*\bdrop\s+(?!constraint\b|default\b|not\s+null\b|identity\b|expression\b)/,
  },
  {
    what: "changes a column's type, which rewrites every value in it",
    pattern: /^alter\s+table\b.*\balter\s+(?:column\s+)?(?:"[^"]+"|[a-z_][a-z0-9_$]*)\s+(?:set\s+data\s+)?type\b/,
  },
  { what: "truncates a table", pattern: /^truncate\b/ },
  { what: "deletes rows", pattern: /\bdelete\s+from\b/ },
  // An UPDATE with no WHERE rewrites the whole column. `with … update` and an
  // update inside a `do` block are statements too, so this isn't anchored.
  { what: "updates every row (an UPDATE with no WHERE)", pattern: /\bupdate\s+(?!.*\bwhere\b)\S+\s+set\b/ },
]);

/** The same patterns matched anywhere in a statement, for the body of a `do` block. */
const UNANCHORED_PATTERNS = REMOVING_PATTERNS.map(({ what, pattern }) => ({
  what,
  pattern: new RegExp(pattern.source.replace(/^\^/, "\\b")),
}));

/** `as $tag$ … $tag$` (a function body) replaced by `as $body$`; a `do` block is kept. */
export function withoutFunctionBodies(sql) {
  return sql.replace(/\bas\s+(\$[A-Za-z_]*\$)[\s\S]*?\1/gi, "as $body$");
}

/**
 * Statements split on `;`, ignoring one inside a quoted literal or a
 * dollar-quoted block. A `do` block stays whole; what it runs is read inside it
 * by the unanchored patterns.
 */
export function splitStatements(sql) {
  const statements = [];
  let current = "";
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < sql.length && !(sql[j] === c && sql[j + 1] !== c)) j += sql[j] === c ? 2 : 1;
      current += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))?.[0];
      const close = tag ? sql.indexOf(tag, i + tag.length) : -1;
      if (tag && close !== -1) {
        current += sql.slice(i, close + tag.length);
        i = close + tag.length;
        continue;
      }
    }
    if (c === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
    } else {
      current += c;
    }
    i += 1;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

/** Every statement in `text` (a migration file) that removes data, with why. */
export function removingStatements(text) {
  const found = [];
  for (const statement of splitStatements(withoutFunctionBodies(executableSql(text)))) {
    const lower = statement.toLowerCase();
    // A `do` block's body is read as statements of its own. Control flow
    // (`begin`, `if … then`, `loop`) can stand before any of them, so there
    // the patterns are matched anywhere in a statement, not only at its start.
    const inner = /^do\s+(\$[A-Za-z_]*\$)([\s\S]*)\1/i.exec(statement);
    const candidates = inner ? splitStatements(inner[2]).map((s) => s.toLowerCase()) : [lower];
    const patterns = inner ? UNANCHORED_PATTERNS : REMOVING_PATTERNS;
    for (const candidate of candidates) {
      const hit = patterns.find(({ pattern }) => pattern.test(candidate));
      if (hit) {
        found.push({ what: hit.what, statement: statement.length > 160 ? `${statement.slice(0, 160)}…` : statement });
        break;
      }
    }
  }
  return found;
}

/** The repo's migrations a database hasn't applied, by version. */
export function pendingMigrations(local, applied) {
  const done = new Set(applied.map((m) => m.version));
  return local.filter((m) => !done.has(m.version));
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
  const names = exec("git", ["ls-tree", "--name-only", `${ref}:${MIGRATIONS_PATH}`], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const local = names
    .map(parseMigrationFilename)
    .filter(Boolean)
    .sort((a, b) => a.version.localeCompare(b.version));
  const readSql = (file) => exec("git", ["cat-file", "blob", `${ref}:${MIGRATIONS_PATH}/${file}`], { encoding: "utf8" });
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
