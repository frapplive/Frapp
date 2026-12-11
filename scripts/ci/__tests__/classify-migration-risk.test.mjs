// classify-migration-risk.mjs (#7639): what a deploy would apply, and whether
// any of it removes data, which decides the backup before the apply. The
// fixture migrations under fixtures/migration-risk/ are the cases: each file
// says what it is for.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  classifyPending,
  describeVerdict,
  migrationsAtRef,
  pendingMigrations,
  removingStatements,
  runClassify,
} from "../classify-migration-risk.mjs";
import { sqlStatements } from "../lib/executable-sql.mjs";
import { parseMigrationFilename } from "../check-migration-drift.mjs";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "migration-risk");
const fixture = (file) => readFileSync(join(FIXTURES, file), "utf8");
const local = readdirSync(FIXTURES).map(parseMigrationFilename).filter(Boolean);
const source = { local, readSql: fixture };

/** A Management API answer listing `versions` as applied. */
const applied = (versions) => async (url) => {
  assert.match(url, /\/v1\/projects\/ref123\/database\/migrations$/);
  return new Response(JSON.stringify(versions.map((version) => ({ version, name: "x" }))), { status: 200 });
};
const ENV = { TARGET_ENVIRONMENT: "staging", SUPABASE_ACCESS_TOKEN: "t", SUPABASE_PROJECT_REF: "ref123" };
const quiet = { log: () => {} };

describe("removingStatements", () => {
  const verdicts = {
    "20991231000001_drop_chapters.sql": ["drops a table or schema"],
    "20991231000002_drop_column.sql": ["drops a column"],
    "20991231000003_delete_rows.sql": ["deletes rows"],
    "20991231000004_create_index.sql": [],
    "20991231000005_function_body.sql": [],
    "20991231000006_do_block.sql": ["runs a do block, which can change anything"],
    "20991231000007_column_type.sql": ["changes a column's type, which rewrites every value in it"],
    "20991231000008_update_all.sql": ["updates rows", "updates rows"],
    "20991231000009_two_functions.sql": ["drops a column", "drops a table or schema"],
    "20991231000010_hidden_rewrites.sql": [
      "updates rows",
      "updates rows",
      "updates rows",
      "merges into a table",
      "runs code that can change anything",
      "updates rows on conflict",
    ],
    "20991231000011_quoting.sql": ["runs a do block, which can change anything", "runs a do block, which can change anything"],
    "20991231000012_guarded_ddl.sql": [],
  };

  it("has a verdict for every fixture", () => {
    assert.deepEqual(Object.keys(verdicts).sort(), local.map((m) => m.file).sort());
  });

  for (const [file, expected] of Object.entries(verdicts)) {
    it(`${file}: ${expected.length ? expected.join(", ") : "keeps every row"}`, () => {
      assert.deepEqual(
        removingStatements(fixture(file)).map((hit) => hit.what),
        expected,
      );
    });
  }

  it("reads COLUMN as optional, and leaves what ALTER TABLE drops without rows alone", () => {
    assert.equal(removingStatements("alter table t drop legacy;").length, 1);
    for (const sql of [
      "alter table t drop constraint c;",
      "alter table t alter column c drop default;",
      "alter table t alter column c drop not null;",
      "alter table t alter column c drop identity if exists;",
    ]) {
      assert.deepEqual(removingStatements(sql), [], sql);
    }
  });

  it("counts any drop with cascade, and no foreign key's `on delete cascade`", () => {
    assert.equal(removingStatements("drop function f() cascade;")[0]?.what, "drops something with what depends on it");
    assert.deepEqual(removingStatements("create table t (id uuid references c (id) on delete cascade);"), []);
    assert.deepEqual(removingStatements("drop policy p on t;"), []);
  });

  it("judges each statement in a do block, and counts dynamic SQL and calls", () => {
    assert.deepEqual(removingStatements("do $$ begin if true then create index i on t (c); end if; end $$;"), []);
    assert.equal(removingStatements("do $$ begin if true then delete from t; end if; end $$;").length, 1);
    assert.equal(removingStatements("do $$ begin execute 'create index i on t (c)'; end $$;").length, 1);
    assert.equal(removingStatements("do $$ begin perform public.f(); end $$;").length, 1);
    assert.equal(removingStatements("do $$ declare x int; begin foreach x in array a loop delete from t; end loop; end $$;").length, 1);
  });

  it("counts a statement it has no rule for", () => {
    assert.match(removingStatements("cluster public.chapters;")[0].what, /not one known to keep data/);
  });
});

describe("sqlStatements", () => {
  it("never splits a statement on a semicolon inside a literal, an E-string or a dollar-quoted body", () => {
    assert.deepEqual(sqlStatements("select 'a;b'; select E'c\\';d'; select $x1$ e; f $x1$; select 1"), [
      "select 'a;b'",
      "select E'c\\';d'",
      "select $x1$ e; f $x1$",
      "select 1",
    ]);
  });
});

describe("classifyPending", () => {
  it("lists what isn't applied, and says no backup for a set that removes nothing", () => {
    const pending = pendingMigrations(local, local.filter((m) => m.file !== "20991231000004_create_index.sql"));
    const verdict = classifyPending(pending, fixture);
    assert.deepEqual(verdict, { files: ["20991231000004_create_index.sql"], removesData: false, findings: [] });
    assert.match(describeVerdict(verdict, "staging").join("\n"), /no backup is taken first/);
  });

  it("names each file and statement that removes data", () => {
    const verdict = classifyPending(local, fixture);
    assert.equal(verdict.removesData, true);
    assert.ok(verdict.findings.some((f) => f.file === "20991231000001_drop_chapters.sql" && /drop table public\.chapters/.test(f.statement)));
    assert.match(describeVerdict(verdict, "production").join("\n"), /a fresh offsite backup is taken before the apply/);
  });

  it("counts a file it can't read as removing data", () => {
    const verdict = classifyPending([{ file: "20991231000009_gone.sql" }], () => {
      throw new Error("ENOENT");
    });
    assert.equal(verdict.removesData, true);
    assert.match(verdict.findings[0].what, /could not be read/);
  });

  it("says nothing is pending for an empty set", () => {
    assert.deepEqual(describeVerdict(classifyPending([], fixture), "staging"), [
      "Nothing is pending against staging: this deploy applies no migration.",
    ]);
  });
});

describe("runClassify", () => {
  it("reads the applied list and classifies the rest", async () => {
    const verdict = await runClassify({
      env: ENV,
      source,
      fetchImpl: applied(local.map((m) => m.version).filter((v) => v !== "20991231000003")),
      logger: quiet,
    });
    assert.deepEqual(verdict.files, ["20991231000003_delete_rows.sql"]);
    assert.equal(verdict.removesData, true);
  });

  it("fails, never reads as nothing pending, when the applied list can't be read", async () => {
    await assert.rejects(
      runClassify({ env: ENV, source, fetchImpl: async () => new Response("no", { status: 503 }), logger: quiet }),
      /Could not read staging's applied migrations: Supabase Management API returned HTTP 503/,
    );
  });

  it("fails when it finds no migrations at all", async () => {
    await assert.rejects(
      runClassify({ env: ENV, source: { local: [], readSql: fixture }, fetchImpl: applied([]), logger: quiet }),
      /No migrations found/,
    );
  });
});

describe("migrationsAtRef", () => {
  const SHA = "0ca478e9105105ff7013834615eee81499813d0e";

  it("reads the tree and the files from git's object store, never the working tree", () => {
    const calls = [];
    const exec = (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      if (args[0] === "ls-tree") return "supabase/migrations/README.md\nsupabase/migrations/20991231000004_create_index.sql\nsupabase/migrations/00000000000000_initial.sql\n";
      return "select 1;";
    };
    const { local: listed, readSql } = migrationsAtRef(SHA, { exec });
    assert.deepEqual(listed.map((m) => m.file), ["00000000000000_initial.sql", "20991231000004_create_index.sql"]);
    assert.equal(readSql("20991231000004_create_index.sql"), "select 1;");
    assert.deepEqual(calls, [
      `git ls-tree -r --name-only ${SHA} -- supabase/migrations`,
      `git cat-file blob ${SHA}:supabase/migrations/20991231000004_create_index.sql`,
    ]);
  });

  it("refuses anything but a full SHA", () => {
    assert.throws(() => migrationsAtRef("main", { exec: () => "" }), /full commit SHA/);
  });
});
