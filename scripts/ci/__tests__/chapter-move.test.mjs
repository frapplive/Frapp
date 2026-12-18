import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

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
} from "../../chapter-move.mjs";
import { compareLedgers } from "../../lib/dump-ledger.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// The move's own lists reach the load only through these flags, so a cleared
// table missing here would be loaded with staging's rows.
test("loadArgs is one --keep-table per kept table and one --empty-table per cleared table", () => {
  const args = loadArgs();
  const named = (flag) => args.filter((_, i) => args[i - 1] === flag);
  assert.deepEqual(named("--keep-table"), KEPT_TABLES.map((entry) => entry.table));
  assert.deepEqual(named("--empty-table"), CLEARED_TABLES.map((entry) => entry.table));
  assert.equal(args.length, 2 * (KEPT_TABLES.length + CLEARED_TABLES.length));
  assert.throws(() => loadArgs({ kept: [{ table: "users; drop" }], cleared: [] }), /Not a schema\.table/);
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

test("compareCounts lets a kept table grow while the load runs, and says so", () => {
  const { problems, notes } = compareCounts(
    m({ "public.chapters": 2, "auth.sessions": 5 }),
    m({ "public.chapters": 2, "auth.sessions": 0, "public.waitlist_signups": 41 }),
    m({ "public.waitlist_signups": 40 }),
    lists,
  );
  assert.deepEqual(problems, []);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /public\.waitlist_signups is kept and grew from 40 to 41 rows/);
});

test("dumpSchemas is the schemas the dump carries rows for, less the migration ledger", () => {
  assert.deepEqual(
    dumpSchemas(m({ "public.chapters": 2, "auth.sessions": 1, "auth.users": 3, "supabase_migrations.schema_migrations": 9 })),
    ["auth", "public"],
  );
  assert.deepEqual(dumpSchemas(m({})), []);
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
  assert.match(problems.join("\n"), /public\.gone is in staging's dump with 1 rows but not in the target/);
  assert.match(problems.join("\n"), /auth\.sessions should be empty after the move, but has 2/);
  assert.match(problems.join("\n"), /public\.waitlist_signups is kept and had 40 rows before the load, but has 3 now/);
  assert.match(problems.join("\n"), /public\.left_behind is not in staging's dump, and the target still holds 4 rows/);
});

test("compareCounts notes, and does not fail, an empty dumped table the target lacks", () => {
  const { problems, notes } = compareCounts(
    m({ "public.chapters": 2, "auth.mfa_recovery_code_sets": 0 }),
    m({ "public.chapters": 2 }),
    m({}),
    { kept: [], cleared: [] },
  );
  assert.deepEqual(problems, []);
  assert.match(notes.join("\n"), /auth\.mfa_recovery_code_sets is in staging's dump with no rows and is not a table in the target/);
});

test("compareCounts refuses a list that names a table the target lacks, or a kept table nobody counted", () => {
  const { problems } = compareCounts(m({}), m({ "public.waitlist_signups": 1 }), m({}), lists);
  assert.match(problems.join("\n"), /auth\.sessions is listed in scripts\/chapter-move\.mjs but is not a table/);
  assert.match(problems.join("\n"), /public\.waitlist_signups is kept, but its count before the load was never taken/);
});

test("ledgerProblems says nothing for a match and names what each side is missing", () => {
  assert.deepEqual(ledgerProblems(compareLedgers(["2", "1"], ["1", "2"])), []);

  const [behind] = ledgerProblems(compareLedgers(["1", "2", "3"], ["1"]));
  assert.match(behind, /has not applied 2 that the dump was taken under \(2, 3\)/);
  assert.match(behind, /Deploy the target/);

  const [both] = ledgerProblems(compareLedgers(["1", "2"], ["2", "9"]));
  assert.match(both, /has not applied 1 .*\(1\); the target has applied 1 that the dump was not taken under \(9\)/);

  const [many] = ledgerProblems(compareLedgers(["1", "2", "3", "4", "5", "6", "7"], []));
  assert.match(many, /\(1, 2, 3, 4, 5 and 2 more\)/);

  assert.match(ledgerProblems(compareLedgers([], ["1"]))[0], /no applied-migration rows/);
});

test("ledgerProblems shows a version only when it is all digits", () => {
  const [problem] = ledgerProblems(compareLedgers(["1", "someone@example.com"], []));
  assert.match(problem, /has not applied 2 .*\(1 and 1 more\)/);
  assert.doesNotMatch(problem, /someone/);
  const [none] = ledgerProblems(compareLedgers(["someone@example.com"], ["1"]));
  assert.match(none, /\(1 not shown\)/);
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
      "Error: the target's applied migrations differ from the ones the dump was taken under.",
      "  only in dump:   20261211033614 20261217120000 ",
      "  only in target: ",
      "Run 'supabase db push' at the commit that produced the dump, then retry. Loading rows into a schema they were not dumped from is not a restore.",
      "  only in dump:   someone@example.com",
    ].join("\n"),
  );
  assert.deepEqual(shown, [
    "==> Restoring data into postgresql://postgres:***@host/postgres",
    "    ledger matches: 389 migrations on both sides",
    'psql:/tmp/x/data-only.sql:91: ERROR:  duplicate key value violates unique constraint "users_email_key"',
    'ERROR:  invalid input syntax for type uuid: "(value not shown)"',
    "Error: the dump carries no supabase_migrations.schema_migrations rows",
    "Error: the target's applied migrations differ from the ones the dump was taken under.",
    "  only in dump:   20261211033614 20261217120000 ",
    "  only in target: ",
    "Run 'supabase db push' at the commit that produced the dump, then retry. Loading rows into a schema they were not dumped from is not a restore.",
  ]);
  assert.equal(held, 6);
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
  assert.match(run([...base, "--empty-table", "auth.sessions"]).stderr, /need --data-only/);
  assert.match(run([...base, "--data-only", "--keep-table", "waitlist_signups"]).stderr, /takes schema\.table/);
  assert.match(run([...base, "--data-only", "--keep-table", "public.x; drop"]).stderr, /takes schema\.table/);
  assert.match(run([...base, "--data-only", "--empty-table", "public.x; drop"]).stderr, /takes schema\.table/);
  assert.match(
    run([...base, "--data-only", "--keep-table", "auth.sessions", "--empty-table", "auth.sessions"]).stderr,
    /named by both/,
  );
  // The flag the cleared tables used until 2026-12-18 is gone, not ignored.
  assert.match(run([...base, "--data-only", "--after-load", "/nonexistent.sql"]).stderr, /unknown argument/);
});

// Node's error for a failed child process quotes the whole command line, and
// the database URL on it carries the password. Nothing is listening on port 1,
// so psql fails here whether or not it is installed.
test("a failed query never prints the database password", () => {
  const run = spawnSync(
    process.execPath,
    [join(ROOT, "scripts/chapter-move-run.mjs"), "signin", "--db-url", "postgresql://postgres:not-a-real-password@127.0.0.1:1/postgres"],
    {
      encoding: "utf8",
      env: { ...process.env, SUPABASE_URL: "http://127.0.0.1:1", SUPABASE_SERVICE_ROLE_KEY: "not-a-real-key" },
    },
  );
  assert.notEqual(run.status, 0);
  assert.doesNotMatch(`${run.stdout}${run.stderr}`, /not-a-real-password/);
  assert.match(run.stderr, /Error: (a query against the target failed|psql could not be run)/);
});
