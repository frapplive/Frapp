import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { copyShapes, fitDump, targetColumns } from "../../lib/dump-fit.mjs";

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
  "SELECT pg_catalog.setval('\"auth\".\"refresh_tokens_id_seq\"', 7, true);",
  "RESET ALL;",
];

test("copyShapes counts rows per table, with its columns, and keeps a table the dump names with none", async () => {
  const shapes = await copyShapes(DUMP);
  assert.deepEqual(Object.fromEntries(shapes), {
    "public.chapters": { rows: 2, columns: ["id", "name"] },
    "public.documents_closed_20261214": { rows: 0, columns: ["id"] },
    "auth.sessions": { rows: 1, columns: ["id"] },
  });
});

test("copyShapes does not take a row that looks like SQL for a new table", async () => {
  const shapes = await copyShapes([
    'COPY "public"."chat_messages" ("body") FROM stdin;',
    'COPY "public"."users" ("id") FROM stdin;',
    "\\\\.",
    "\\.",
  ]);
  assert.deepEqual(Object.fromEntries(shapes), { "public.chat_messages": { rows: 2, columns: ["body"] } });
});

test("copyShapes refuses a dump that stops inside a table", async () => {
  await assert.rejects(copyShapes(['COPY "public"."users" ("id") FROM stdin;', "u1"]), /cut short/);
});

test("targetColumns groups schema.table.column lines by table", () => {
  const target = targetColumns(["public.chapters.id", "public.chapters.name", "", " auth.sessions.id "]);
  assert.deepEqual([...target.get("public.chapters")], ["id", "name"]);
  assert.deepEqual([...target.get("auth.sessions")], ["id"]);
  assert.equal(target.size, 2);
});

const shape = (rows, ...columns) => ({ rows, columns });
const m = (object) => new Map(Object.entries(object));
const TARGET = targetColumns(["public.chapters.id", "public.chapters.name", "auth.users.id", "auth.flow_state.id"]);

test("fitDump passes a dump whose tables and columns the target has, extra target columns included", () => {
  assert.deepEqual(fitDump(m({ "public.chapters": shape(2, "id"), "auth.users": shape(3, "id") }), TARGET), {
    skip: [],
    empty: [],
    problems: [],
  });
});

// The first rehearsal on staging's real data, 2026-12-17: staging's auth
// service had a table the runner's stack did not.
test("fitDump leaves out an empty table the target lacks, and refuses one with rows", () => {
  const empty = fitDump(m({ "auth.mfa_recovery_code_sets": shape(0, "id"), "public.chapters": shape(1, "id") }), TARGET);
  assert.deepEqual(empty, { skip: ["auth.mfa_recovery_code_sets"], empty: [], problems: [] });

  const filled = fitDump(m({ "auth.mfa_recovery_code_sets": shape(4, "id") }), TARGET);
  assert.deepEqual(filled.skip, []);
  assert.match(filled.problems[0], /^auth\.mfa_recovery_code_sets: the dump holds 4 row\(s\) for it, and the target has no such table\.$/);
});

test("fitDump empties, and does not load, an empty table whose columns differ, and refuses one with rows", () => {
  const empty = fitDump(m({ "auth.flow_state": shape(0, "id", "linking_target_id") }), TARGET);
  assert.deepEqual(empty, { skip: [], empty: ["auth.flow_state"], problems: [] });

  const filled = fitDump(m({ "auth.users": shape(32, "id", "new_one", "new_two") }), TARGET);
  assert.deepEqual(filled.empty, []);
  assert.match(filled.problems[0], /^auth\.users: the dump's 32 row\(s\) carry "new_one", "new_two", which the target's table lacks\.$/);
});

test("the CLI prints what to leave out, and refuses on lines the public-log filter shows", () => {
  const dir = mkdtempSync(join(tmpdir(), "dump-fit-"));
  try {
    const data = join(dir, "data.sql");
    const columns = join(dir, "columns.txt");
    writeFileSync(columns, "public.chapters.id\nauth.flow_state.id\n");
    writeFileSync(
      data,
      [
        'COPY "public"."chapters" ("id") FROM stdin;',
        "a",
        "\\.",
        'COPY "auth"."mfa_recovery_code_sets" ("id") FROM stdin;',
        "\\.",
        'COPY "auth"."flow_state" ("id", "extra") FROM stdin;',
        "\\.",
        "",
      ].join("\n"),
    );
    const fits = spawnSync(process.execPath, [CLI, data, columns], { encoding: "utf8" });
    assert.equal(fits.status, 0, fits.stderr);
    assert.equal(fits.stdout, "skip auth.mfa_recovery_code_sets\nempty auth.flow_state\n");

    writeFileSync(data, ['COPY "auth"."mfa_recovery_code_sets" ("id") FROM stdin;', "secret-row", "\\.", ""].join("\n"));
    const refused = spawnSync(process.execPath, [CLI, data, columns], { encoding: "utf8" });
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, "");
    assert.doesNotMatch(refused.stderr, /secret-row/);
    for (const line of refused.stderr.trimEnd().split("\n")) {
      assert.match(line, /^(Error: | {4}\S)/, line);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
