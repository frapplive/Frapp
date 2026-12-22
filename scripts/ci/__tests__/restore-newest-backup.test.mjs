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

  it("refuses to delete migrations outside an Actions runner", () => {
    const { status, stderr } = spawnSync("node", [SCRIPT, "match", "/nonexistent"], {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
    });
    assert.equal(status, 1);
    assert.match(stderr, /only on an Actions runner/);
  });

  it("never shows a row, even one whose text breaks into lines like the script's own", () => {
    const { shown, held } = safeLoadLines(
      "==> Restoring data\n    emptying 3 target tables before the load\n",
      [
        "::warning::no manifest.json",
        'psql:/tmp/x.sql:9: ERROR:  new row for relation "tasks" violates check constraint "tasks_title_check"',
        "DETAIL:  Failing row contains (1, Dues",
        "    call member@example.com",
        "==> member@example.com",
        "ERROR:  member@example.com",
        "Error: member@example.com, null).",
      ].join("\n"),
    );
    assert.deepEqual(shown, [
      "==> Restoring data",
      "    emptying 3 target tables before the load",
      "::warning::no manifest.json",
      'psql:/tmp/x.sql:9: ERROR: new row for relation "tasks" violates check constraint "tasks_title_check"',
    ]);
    assert.equal(held, 5);
  });

  it("shows an error's place but not a message that can quote a value", () => {
    for (const message of [
      'value "5551234567" is out of range for type integer',
      'invalid input syntax for type uuid: "member@example.com"',
      'invalid input syntax for type integer: "a\u2028member@example.com',
      'invalid input syntax for type integer: "member@example.com does not exist',
      "extra data after last expected column",
    ]) {
      assert.deepEqual(safeLoadLines("", `psql:/tmp/x.sql:12: ERROR:  ${message}\n    member@example.com`).shown, [
        "psql:/tmp/x.sql:12: ERROR: (message not shown)",
      ]);
    }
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
