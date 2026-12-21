import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { compareLedgers } from "../../lib/dump-ledger.mjs";

/**
 * The one judgement of "has the target applied the dump's migrations", which
 * `db-restore.sh --data-only` refuses on (#7334).
 */

const SCRIPT = join(import.meta.dirname, "..", "..", "lib", "dump-ledger.mjs");

function run(dump, target) {
  const dir = mkdtempSync(join(tmpdir(), "dump-ledger-"));
  try {
    writeFileSync(join(dir, "dump"), dump);
    writeFileSync(join(dir, "target"), target);
    return spawnSync(process.execPath, [SCRIPT, "--dump", join(dir, "dump"), "--target", join(dir, "target")], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the same versions on both sides match, whatever the order, repeats or blank lines", () => {
  assert.deepEqual(compareLedgers(["2", "1", "1", ""], ["1", " 2 "]), {
    same: true,
    dumpEmpty: false,
    matched: 2,
    onlyDump: [],
    onlyTarget: [],
  });
});

test("a version on one side only is a difference, each side named", () => {
  const result = compareLedgers(["1", "2", "3"], ["2", "9"]);
  assert.equal(result.same, false);
  assert.equal(result.matched, 1);
  assert.deepEqual(result.onlyDump, ["1", "3"]);
  assert.deepEqual(result.onlyTarget, ["9"]);
});

test("a dump that names no migration never matches, even an empty target", () => {
  assert.equal(compareLedgers([], []).same, false);
  assert.equal(compareLedgers([""], ["1"]).dumpEmpty, true);
});

test("the command prints the count on a match", () => {
  const result = run("1\n2\n", "2\n1\n");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "    ledger matches: 2 migrations on both sides\n");
});

test("the command refuses a difference and prints only versions", () => {
  const result = run("20261211033614\n20261217120000\n1\n", "1\n");
  assert.equal(result.status, 1);
  const lines = result.stderr.trimEnd().split("\n");
  assert.equal(lines[0], "Error: the target's applied migrations differ from the ones the dump was taken under.");
  assert.equal(lines[1], "  only in dump:   20261211033614 20261217120000 ");
  assert.equal(lines[2], "  only in target: ");
  assert.equal(lines[3], "Run 'supabase db push' at the commit that produced the dump, then retry. Loading rows into a schema they were not dumped from is not a restore.");
  assert.equal(lines.length, 4);
});

test("the command refuses a dump with no versions, and a call without both files", () => {
  const empty = run("", "1\n");
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /carries no supabase_migrations\.schema_migrations rows/);
  assert.equal(spawnSync(process.execPath, [SCRIPT, "--dump", "x"], { encoding: "utf8" }).status, 2);
  const unreadable = spawnSync(process.execPath, [SCRIPT, "--dump", "/nonexistent/x", "--target", "/nonexistent/y"], { encoding: "utf8" });
  assert.equal(unreadable.status, 2);
  assert.match(unreadable.stderr, /could not be read/);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 2);
});
