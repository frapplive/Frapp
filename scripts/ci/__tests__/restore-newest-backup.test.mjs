// restore-newest-backup.mjs: which dump it takes, which migrations the stack
// gets, what may reach a public log, and what counts as restored. The job
// itself (db-backup.yml `restore-production`) runs the real thing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  compareCounts,
  matchMigrations,
  newestLabel,
  readCounts,
  safeLoadLines,
} from "../restore-newest-backup.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "restore-newest-backup.mjs");

describe("restore-newest-backup.mjs", () => {
  it("takes the newest dump and skips a prefix that isn't one", () => {
    const listing = [
      "                           PRE 2026-12-22T06-30-11Z/",
      "                           PRE 2026-12-21T23-01-09Z/",
      "                           PRE zz-notes/",
      "2026-12-22 06:31:00       12 stray.txt",
    ].join("\n");
    assert.equal(newestLabel(listing), "2026-12-22T06-30-11Z");
    assert.equal(newestLabel("                           PRE zz-notes/\n"), undefined);
  });

  it("leaves out newer migrations and names the ones the checkout lacks", () => {
    assert.deepEqual(
      matchMigrations(["20260101000000_a.sql", "20260102000000_b.sql"], ["20260101000000", "20260103000000"]),
      { newer: ["20260102000000_b.sql"], missing: ["20260103000000"] },
    );
  });

  it("refuses to delete migrations outside an Actions runner", () => {
    const { status, stderr } = spawnSync("node", [SCRIPT, "match", "/nonexistent"], {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
    });
    assert.equal(status, 1);
    assert.match(stderr, /only on an Actions runner/);
  });

  it("never shows a row", () => {
    const { shown, held } = safeLoadLines(
      [
        "==> Verifying checksums against manifest.json",
        "    roles: ok",
        'psql:/tmp/x.sql:9: ERROR:  duplicate key value violates unique constraint "users_pkey"',
        "DETAIL:  Key (email)=(member@example.com) already exists.",
        'psql:/tmp/x.sql:12: ERROR:  invalid input syntax for type uuid: "member@example.com"',
        "CONTEXT:  COPY users, line 1, column id: \"member@example.com\"",
        "member@example.com\tMember",
      ].join("\n"),
    );
    assert.equal(held, 3);
    assert.equal(shown.length, 4);
    assert.match(shown[2], /users_pkey/);
    assert.doesNotMatch(shown.join("\n"), /member@/);
  });

  it("compares every table with the dump, and leaves the ledger out", () => {
    const dumped = new Map([
      ["public.users", { rows: 3 }],
      ["public.empty", { rows: 0 }],
      ["auth.not_in_target", { rows: 0 }],
      ["supabase_migrations.schema_migrations", { rows: 9 }],
    ]);
    const restored = readCounts("public.users=3\npublic.empty=0\npublic.seeded=4\n");
    assert.deepEqual(compareCounts(dumped, restored), { problems: [], tables: 1, rows: 3 });
    restored.set("public.users", 2);
    assert.deepEqual(compareCounts(dumped, restored).problems, [
      "public.users: the dump has 3 row(s), the restored database 2",
    ]);
    dumped.set("public.gone", { rows: 1 });
    assert.equal(compareCounts(dumped, restored).problems.length, 2);
  });
});
