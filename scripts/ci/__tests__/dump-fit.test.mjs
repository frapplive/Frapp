import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

import { dumpLines, filterDump, planLoad, readDump, readTarget } from "../../lib/dump-fit.mjs";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "lib", "dump-fit.mjs");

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
  'COPY "supabase_migrations"."schema_migrations" ("version") FROM stdin;',
  "20260101000000",
  "\\.",
  "SELECT pg_catalog.setval('\"auth\".\"refresh_tokens_id_seq\"', 7, true);",
  // Every pg_dump data file ends this way.
  "RESET ALL;",
];

test("readDump counts rows per table, with its columns, keeps a table the dump names with none, and lists the sequences it sets", async () => {
  const dump = await readDump(DUMP);
  assert.deepEqual(Object.fromEntries(dump.tables), {
    "public.chapters": { rows: 2, columns: ["id", "name"] },
    "public.documents_closed_20261214": { rows: 0, columns: ["id"] },
    "auth.sessions": { rows: 1, columns: ["id"] },
    "supabase_migrations.schema_migrations": { rows: 1, columns: ["version"] },
  });
  assert.deepEqual(dump.sequences, ["auth.refresh_tokens_id_seq"]);
});

// A chat message can be any text, including a line of SQL.
const TRICKY = [
  'COPY "public"."chat_messages" ("body") FROM stdin;',
  'COPY "public"."users" ("id") FROM stdin;',
  "SELECT pg_catalog.setval('\"public\".\"gone_seq\"', 7, true);",
  "\\\\.",
  "\\.",
];

test("readDump does not take a row that looks like SQL for a new table or a sequence", async () => {
  const dump = await readDump(TRICKY);
  assert.deepEqual(Object.fromEntries(dump.tables), { "public.chat_messages": { rows: 3, columns: ["body"] } });
  assert.deepEqual(dump.sequences, []);
});

test("readDump refuses a dump that stops inside a table", async () => {
  await assert.rejects(readDump(['COPY "public"."users" ("id") FROM stdin;', "u1"]), /cut short/);
});

// Such a table would be loaded without being emptied first.
test("readDump refuses a COPY line it cannot read, naming the table and no row", async () => {
  await assert.rejects(readDump(['COPY "public"."MixedCase" ("id") FROM stdin;', "r1", "\\."]), /cannot read: COPY "public"\."MixedCase"$/);
});

test("readTarget groups the columns by table and lists the sequences", () => {
  const target = readTarget(["column public.chapters.id", "column public.chapters.name", "", " column auth.sessions.id ", "sequence auth.refresh_tokens_id_seq"]);
  assert.deepEqual([...target.tables.get("public.chapters")], ["id", "name"]);
  assert.deepEqual([...target.tables.get("auth.sessions")], ["id"]);
  assert.equal(target.tables.size, 2);
  assert.deepEqual([...target.sequences], ["auth.refresh_tokens_id_seq"]);
});

const shape = (rows, ...columns) => ({ rows, columns });
const dumpOf = (tables, sequences = []) => ({ tables: new Map(Object.entries(tables)), sequences });
const TARGET = readTarget([
  "column public.chapters.id",
  "column public.chapters.name",
  "column public.waitlist_signups.id",
  "column auth.users.id",
  "column auth.sessions.id",
  "column auth.flow_state.id",
  "sequence auth.refresh_tokens_id_seq",
]);

test("planLoad loads and empties a table the target has, extra target columns included, and never the ledger", () => {
  const plan = planLoad(
    dumpOf({ "public.chapters": shape(2, "id"), "auth.users": shape(3, "id"), "supabase_migrations.schema_migrations": shape(9, "version") }),
    TARGET,
  );
  assert.deepEqual(plan, {
    load: ["auth.users", "public.chapters"],
    truncate: ["auth.users", "public.chapters"],
    dropSequences: [],
    notes: [],
    problems: [],
  });
});

// The first rehearsal on staging's real data, 2026-12-17: staging's auth
// service had a table the runner's stack did not.
test("planLoad leaves out an empty table the target lacks, and refuses one with rows", () => {
  const empty = planLoad(dumpOf({ "auth.mfa_recovery_code_sets": shape(0, "id"), "public.chapters": shape(1, "id") }), TARGET);
  assert.deepEqual(empty.load, ["public.chapters"]);
  assert.deepEqual(empty.truncate, ["public.chapters"]);
  assert.deepEqual(empty.problems, []);
  assert.match(empty.notes[0], /^leaving out auth\.mfa_recovery_code_sets: the target has no such table/);

  const filled = planLoad(dumpOf({ "auth.mfa_recovery_code_sets": shape(4, "id") }), TARGET);
  assert.deepEqual(filled.load, []);
  assert.match(filled.problems[0], /^auth\.mfa_recovery_code_sets: the dump holds 4 row\(s\) for it, and the target has no such table\.$/);
});

test("planLoad empties, and does not load, an empty table whose columns differ, and refuses one with rows", () => {
  const empty = planLoad(dumpOf({ "auth.flow_state": shape(0, "id", "made_up") }), TARGET);
  assert.deepEqual(empty.load, []);
  assert.deepEqual(empty.truncate, ["auth.flow_state"]);
  assert.deepEqual(empty.problems, []);

  const filled = planLoad(dumpOf({ "auth.users": shape(32, "id", "new_one", "new_two") }), TARGET);
  assert.deepEqual(filled.truncate, []);
  assert.match(filled.problems[0], /^auth\.users: the dump's 32 row\(s\) carry "new_one", "new_two", which the target's table lacks\.$/);
});

// The way past a refusal for a table whose rows can go, such as sessions: a
// column only the source's auth service has must not stop the restore.
test("planLoad empties an --empty-table and never judges it, whatever the dump holds for it", () => {
  const plan = planLoad(
    dumpOf({ "auth.sessions": shape(40, "id", "column_only_the_dump_has"), "public.chapters": shape(1, "id") }),
    TARGET,
    { empty: ["auth.sessions", "auth.flow_state", "auth.not_in_target"] },
  );
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.load, ["public.chapters"]);
  // auth.flow_state is not in the dump and is emptied all the same.
  assert.deepEqual(plan.truncate, ["auth.flow_state", "auth.sessions", "public.chapters"]);
  assert.deepEqual(plan.notes, ["not emptying auth.not_in_target: the target has no such table"]);
});

test("planLoad does not set a sequence the target lacks", () => {
  const plan = planLoad(dumpOf({ "public.chapters": shape(1, "id") }, ["auth.refresh_tokens_id_seq", "auth.gone_seq", "auth.gone_seq"]), TARGET);
  assert.deepEqual(plan.dropSequences, ["auth.gone_seq"]);
  assert.match(plan.notes[0], /^not setting the sequence auth\.gone_seq/);
});

const collect = async (lines) => {
  const out = [];
  for await (const line of lines) out.push(line);
  return out;
};

test("filterDump writes the dump less the blocks that are not loaded and the sequences that are not set", async () => {
  const out = await collect(filterDump(DUMP, { load: ["public.chapters"], dropSequences: ["auth.refresh_tokens_id_seq"] }));
  assert.deepEqual(out, [
    "SET statement_timeout = 0;",
    'COPY "public"."chapters" ("id", "name") FROM stdin;',
    "a\tOne",
    "b\tTwo",
    "\\.",
    "",
    "RESET ALL;",
  ]);
});

test("filterDump keeps every row of a loaded table, even one that reads as SQL it would drop", async () => {
  const out = await collect(filterDump(TRICKY, { load: ["public.chat_messages"], dropSequences: ["public.gone_seq"] }));
  assert.deepEqual(out, TRICKY);
  assert.deepEqual(await collect(filterDump(TRICKY, { load: [], dropSequences: [] })), []);
});

function cli(dir, dataLines, extra = []) {
  const data = join(dir, "data.sql");
  const target = join(dir, "target.txt");
  writeFileSync(data, `${dataLines.join("\n")}\n`);
  writeFileSync(target, "column public.chapters.id\ncolumn auth.flow_state.id\ncolumn auth.sessions.id\n");
  const out = join(dir, "out.sql");
  const tables = join(dir, "tables.txt");
  const run = spawnSync(process.execPath, [CLI, "--data", data, "--target", target, "--out", out, "--truncate", tables, ...extra], {
    encoding: "utf8",
  });
  return { run, out, tables };
}

test("the CLI writes the file to load and the tables to empty, and says what it left out", () => {
  const dir = mkdtempSync(join(tmpdir(), "dump-fit-"));
  try {
    const { run, out, tables } = cli(
      dir,
      [
        'COPY "public"."chapters" ("id") FROM stdin;',
        "a",
        "\\.",
        'COPY "auth"."mfa_recovery_code_sets" ("id") FROM stdin;',
        "\\.",
        'COPY "auth"."flow_state" ("id", "extra") FROM stdin;',
        "\\.",
        'COPY "auth"."sessions" ("id", "extra") FROM stdin;',
        "s1",
        "\\.",
      ],
      ["--empty-table", "auth.sessions"],
    );
    assert.equal(run.status, 0, run.stderr);
    assert.equal(readFileSync(out, "utf8"), 'COPY "public"."chapters" ("id") FROM stdin;\na\n\\.\n');
    assert.equal(readFileSync(tables, "utf8"), "auth.flow_state\nauth.sessions\npublic.chapters\n");
    assert.deepEqual(run.stdout.trimEnd().split("\n"), [
      "    emptying auth.flow_state without loading it: its columns differ in the target, and the dump holds no rows for it",
      "    leaving out auth.mfa_recovery_code_sets: the target has no such table, and the dump holds no rows for it",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the CLI refuses on lines the public-log filter shows, names no row, and writes neither file", () => {
  const dir = mkdtempSync(join(tmpdir(), "dump-fit-"));
  try {
    const { run, out, tables } = cli(dir, ['COPY "auth"."mfa_recovery_code_sets" ("id") FROM stdin;', "secret-row", "\\."]);
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.doesNotMatch(run.stderr, /secret-row/);
    for (const line of run.stderr.trimEnd().split("\n")) assert.match(line, /^(Error: | {4}\S)/, line);
    assert.equal(existsSync(out), false);
    assert.equal(existsSync(tables), false);

    assert.equal(cli(dir, [], ["--empty-table", "users; drop"]).run.status, 2);

    const cut = cli(dir, ['COPY "public"."chapters" ("id") FROM stdin;', "a"]);
    assert.equal(cut.run.status, 1);
    assert.match(cut.run.stderr, /^Error: The dump ends inside the rows of public\.chapters: it is cut short\. Nothing was written\.\n$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a row holding U+2028 or U+2029 stays one row, wherever a read cuts it", async () => {
  const dump = 'COPY "public"."notes" ("id", "body") FROM stdin;\n1\thello\u2028world\u2029again\n2\tplain\n\\.\n';
  const bytes = Buffer.from(dump);
  for (const size of [1, 7, bytes.length]) {
    const chunks = [];
    for (let at = 0; at < bytes.length; at += size) chunks.push(bytes.subarray(at, at + size));
    const { tables } = await readDump(dumpLines(Readable.from(chunks, { objectMode: false })));
    assert.equal(tables.get("public.notes").rows, 2, `in reads of ${size} byte(s)`);
  }
});
