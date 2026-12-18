import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLEARED_TABLES,
  KEPT_TABLES,
  cleanupSql,
  compareCounts,
  copyCounts,
  keepTableArgs,
  orphanQueries,
  quoteTable,
  safeLoadLines,
} from "../../chapter-move.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const DUMP = [
  "SET statement_timeout = 0;",
  'COPY "public"."chapters" ("id", "name") FROM stdin;',
  "a\tOne",
  "b\tTwo",
  "\\.",
  "",
  'COPY "public"."documents_closed_20261214" ("id") FROM stdin;',
  "\\.",
  'COPY "auth"."sessions" ("id") FROM stdin;',
  "s1",
  "\\.",
  "SELECT pg_catalog.setval('\"auth\".\"refresh_tokens_id_seq\"', 7, true);",
];

test("copyCounts counts rows per table and keeps a table the dump names with none", async () => {
  const counts = await copyCounts(DUMP);
  assert.deepEqual(Object.fromEntries(counts), {
    "public.chapters": 2,
    "public.documents_closed_20261214": 0,
    "auth.sessions": 1,
  });
});

test("copyCounts does not take a row that looks like SQL for a new table", async () => {
  const counts = await copyCounts([
    'COPY "public"."chat_messages" ("body") FROM stdin;',
    'COPY "public"."users" ("id") FROM stdin;',
    "\\\\.",
    "\\.",
  ]);
  assert.deepEqual(Object.fromEntries(counts), { "public.chat_messages": 2 });
});

test("copyCounts refuses a dump that stops inside a table", async () => {
  await assert.rejects(
    copyCounts(['COPY "public"."users" ("id") FROM stdin;', "u1"]),
    /cut short/,
  );
});

test("cleanupSql deletes every cleared table, a table before the one it points at", () => {
  const sql = cleanupSql();
  const order = [...sql.matchAll(/^DELETE FROM "([a-z_]+)"\."([a-z0-9_]+)";$/gm)].map(
    (match) => `${match[1]}.${match[2]}`,
  );
  assert.deepEqual(order, CLEARED_TABLES.map((entry) => entry.table));
  const before = (child, parent) => order.indexOf(child) < order.indexOf(parent);
  assert.ok(before("public.member_devices", "auth.sessions"));
  assert.ok(before("auth.refresh_tokens", "auth.sessions"));
  assert.ok(before("auth.mfa_amr_claims", "auth.sessions"));
  assert.ok(before("public.push_receipt_tickets", "public.push_tokens"));
  assert.doesNotMatch(sql, /TRUNCATE/);
});

test("no table is both kept and cleared, and each says why", () => {
  const kept = new Set(KEPT_TABLES.map((entry) => entry.table));
  for (const entry of CLEARED_TABLES) assert.ok(!kept.has(entry.table), entry.table);
  for (const entry of [...KEPT_TABLES, ...CLEARED_TABLES]) {
    assert.ok(entry.why.length > 10, entry.table);
    quoteTable(entry.table);
  }
});

test("quoteTable refuses anything that is not schema.table", () => {
  assert.equal(quoteTable("public.documents_closed_20261214"), '"public"."documents_closed_20261214"');
  for (const bad of ["users", "public.users; drop table x", 'public."users"', "Public.Users", "a.b.c"]) {
    assert.throws(() => quoteTable(bad), /Not a schema\.table name/);
  }
});

test("keepTableArgs is one --keep-table per kept table", () => {
  assert.deepEqual(keepTableArgs([{ table: "public.a" }, { table: "public.b" }]), [
    "--keep-table", "public.a", "--keep-table", "public.b",
  ]);
});

const lists = {
  kept: [{ table: "public.waitlist_signups" }],
  cleared: [{ table: "auth.sessions" }],
};
const m = (object) => new Map(Object.entries(object));

test("compareCounts passes a clean move", () => {
  const { problems, rows } = compareCounts(
    m({ "public.chapters": 2, "auth.sessions": 5, "public.waitlist_signups": 3, "supabase_migrations.schema_migrations": 9 }),
    m({ "public.chapters": 2, "auth.sessions": 0, "public.waitlist_signups": 40, "public.empty": 0 }),
    m({ "public.waitlist_signups": 40 }),
    lists,
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(
    rows.map((row) => `${row.table}:${row.kind}`),
    ["auth.sessions:cleared", "public.chapters:moved", "public.empty:moved", "public.waitlist_signups:kept"],
  );
});

test("compareCounts names each way a move can be wrong", () => {
  const { problems } = compareCounts(
    m({ "public.chapters": 2, "public.gone": 1, "auth.sessions": 5, "public.waitlist_signups": 3 }),
    m({ "public.chapters": 1, "auth.sessions": 2, "public.waitlist_signups": 3, "public.left_behind": 4 }),
    m({ "public.waitlist_signups": 40 }),
    lists,
  );
  assert.equal(problems.length, 5);
  assert.match(problems.join("\n"), /public\.chapters: the dump has 2 rows, the target has 1/);
  assert.match(problems.join("\n"), /public\.gone is in staging's dump but not in the target/);
  assert.match(problems.join("\n"), /auth\.sessions should be empty after the move, but has 2/);
  assert.match(problems.join("\n"), /public\.waitlist_signups is kept and had 40 rows before the load, but has 3 now/);
  assert.match(problems.join("\n"), /public\.left_behind is not in staging's dump, and the target still holds 4 rows/);
});

test("compareCounts refuses a list that names a table the target lacks, or a kept table nobody counted", () => {
  const { problems } = compareCounts(m({}), m({ "public.waitlist_signups": 1 }), m({}), lists);
  assert.match(problems.join("\n"), /auth\.sessions is listed in scripts\/chapter-move\.mjs but is not a table/);
  assert.match(problems.join("\n"), /public\.waitlist_signups is kept, but its count before the load was never taken/);
});

test("orphanQueries checks every column of a key and skips rows with a null", () => {
  const [query] = orphanQueries([
    {
      name: "fk",
      child: "public.member_devices",
      parent: "auth.sessions",
      child_columns: ["session_id", "user_id"],
      parent_columns: ["id", "user_id"],
    },
  ]);
  assert.equal(
    query.sql,
    'SELECT count(*)::int AS orphans FROM "public"."member_devices" c WHERE c."session_id" IS NOT NULL AND c."user_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "auth"."sessions" p WHERE p."id" = c."session_id" AND p."user_id" = c."user_id")',
  );
  assert.throws(
    () => orphanQueries([{ name: "fk", child: "public.a", parent: "public.b", child_columns: ["x"], parent_columns: [] }]),
    /mismatched columns/,
  );
});

test("safeLoadLines shows the script's lines and the error, and holds back what quotes a row", () => {
  const { shown, held } = safeLoadLines(
    [
      "==> Restoring data into postgresql://postgres:***@host/postgres",
      "    ledger matches: 389 migrations on both sides",
      " setval ",
      "--------",
      "      7",
      'psql:/tmp/x/data-only.sql:91: ERROR:  duplicate key value violates unique constraint "users_email_key"',
      "DETAIL:  Key (email)=(someone@example.com) already exists.",
      'CONTEXT:  COPY users, line 3: "6f1c\tsomeone@example.com\tSomeone"',
      'ERROR:  invalid input syntax for type uuid: "someone@example.com"',
      "Error: the dump carries no supabase_migrations.schema_migrations rows",
    ].join("\n"),
  );
  assert.deepEqual(shown, [
    "==> Restoring data into postgresql://postgres:***@host/postgres",
    "    ledger matches: 389 migrations on both sides",
    'psql:/tmp/x/data-only.sql:91: ERROR:  duplicate key value violates unique constraint "users_email_key"',
    'ERROR:  invalid input syntax for type uuid: "(value not shown)"',
    "Error: the dump carries no supabase_migrations.schema_migrations rows",
  ]);
  assert.equal(held, 5);
  assert.doesNotMatch(shown.join("\n"), /someone/);
});

// The lists are only right while they name real tables. A rename or a drop
// that forgets them fails here, in the PR that makes it, and not on move day.
test("every kept and cleared public table is created by a migration and never dropped", () => {
  const dir = join(ROOT, "supabase/migrations");
  const sql = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .join("\n");
  for (const { table } of [...KEPT_TABLES, ...CLEARED_TABLES]) {
    const [schema, name] = table.split(".");
    if (schema !== "public") continue;
    const target = `(public\\.)?"?${name}"?\\b`;
    assert.match(sql, new RegExp(`create table (if not exists )?${target}`, "i"), `${table} is created by no migration`);
    assert.doesNotMatch(sql, new RegExp(`drop table (if exists )?${target}`, "i"), `${table} is dropped by a migration`);
    assert.doesNotMatch(sql, new RegExp(`alter table (if exists )?${target} rename to`, "i"), `${table} is renamed by a migration`);
  }
});

test("db-restore.sh accepts the flags the move passes and refuses them outside --data-only", () => {
  const script = join(ROOT, "scripts/db-restore.sh");
  const run = (args) => {
    try {
      execFileSync("bash", [script, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      return { status: 0, stderr: "" };
    } catch (error) {
      return { status: error.status, stderr: String(error.stderr) };
    }
  };
  const base = ["--backup-dir", ROOT, "--db-url", "postgresql://postgres:postgres@127.0.0.1:1/postgres"];
  assert.match(run([...base, "--keep-table", "public.waitlist_signups"]).stderr, /need --data-only/);
  assert.match(run([...base, "--after-load", "/nonexistent.sql"]).stderr, /need --data-only/);
  assert.match(run([...base, "--data-only", "--keep-table", "waitlist_signups"]).stderr, /takes schema\.table/);
  assert.match(run([...base, "--data-only", "--keep-table", "public.x; drop"]).stderr, /takes schema\.table/);
  assert.match(run([...base, "--data-only", "--after-load", "/nonexistent.sql"]).stderr, /no such --after-load file/);
});
