// list-pending-migrations.mjs (#7639): what a deploy is about to apply. Its
// count decides the rehearsal and the backup before the apply, so a list it
// can't read must fail, never read as nothing pending.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parseMigrationFilename } from "../check-migration-drift.mjs";
import { listPending, migrationsAtRef } from "../list-pending-migrations.mjs";

const SHA = "0ca478e9105105ff7013834615eee81499813d0e";
const local = ["20991231000001_drop_chapters.sql", "20991231000002_create_index.sql", "20991231000003_delete_rows.sql"].map(parseMigrationFilename);
const ENV = { TARGET_ENVIRONMENT: "production", SUPABASE_ACCESS_TOKEN: "t", SUPABASE_PROJECT_REF: "ref123", MIGRATIONS_REF: SHA };

/** A Management API answer listing `versions` as applied. */
const applied = (versions) => async (url) => {
  assert.match(url, /\/v1\/projects\/ref123\/database\/migrations$/);
  return new Response(JSON.stringify(versions.map((version) => ({ version, name: "x" }))), { status: 200 });
};

function list(options) {
  const lines = [];
  const result = listPending({ env: ENV, readLocal: () => local, logger: { log: (line) => lines.push(line) }, ...options });
  return result.then((files) => ({ files, log: lines.join("\n") }));
}

describe("listPending", () => {
  it("lists what isn't applied, whatever its SQL does, and says a backup comes first", async () => {
    const { files, log } = await list({ fetchImpl: applied(["20991231000001", "20991231000003"]) });
    assert.deepEqual(files, ["20991231000002_create_index.sql"]);
    assert.match(log, /1 migration\(s\) pending against production, so a fresh offsite backup is taken before the apply/);
    assert.match(log, /\+ 20991231000002_create_index\.sql/);
  });

  it("says so when nothing is pending", async () => {
    const { files, log } = await list({ fetchImpl: applied(local.map((m) => m.version)) });
    assert.deepEqual(files, []);
    assert.equal(log, "Nothing is pending against production: this deploy applies no migration.");
  });

  it("fails, never reads as nothing pending, when the applied list can't be read", async () => {
    await assert.rejects(
      list({ fetchImpl: async () => new Response("no", { status: 503 }) }),
      /Could not read production's applied migrations: Supabase Management API returned HTTP 503/,
    );
  });

  it("fails when the commit holds no migrations at all", async () => {
    await assert.rejects(list({ readLocal: () => [], fetchImpl: applied([]) }), /No migrations found/);
  });
});

describe("migrationsAtRef", () => {
  it("reads the commit's tree from git's object store, never the working tree", () => {
    const calls = [];
    const exec = (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      return "supabase/migrations/README.md\nsupabase/migrations/20991231000004_create_index.sql\nsupabase/migrations/00000000000000_initial.sql\n";
    };
    assert.deepEqual(
      migrationsAtRef(SHA, { exec }).map((m) => m.file),
      ["00000000000000_initial.sql", "20991231000004_create_index.sql"],
    );
    assert.deepEqual(calls, [`git ls-tree -r --name-only ${SHA} -- supabase/migrations`]);
  });

  it("refuses anything but a full SHA", () => {
    assert.throws(() => migrationsAtRef("main", { exec: () => "" }), /full commit SHA/);
  });
});
