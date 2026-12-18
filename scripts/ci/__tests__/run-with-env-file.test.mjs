// run-with-env-file.sh: how a job holding one environment's secrets gives a
// single step a few of another's (#7334). What matters: the command sees only
// the names asked for, the file is gone before and after, and nothing prints
// a value except as a mask command.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "run-with-env-file.sh");
const STORE = ["SUPABASE_PROJECT_REF='abcdefghijklmnopqrst'", "SUPABASE_DB_PASSWORD='p@ss word'", "STRIPE_SECRET_KEY='not-for-this-step'", "EMPTY_ONE=''", ""].join("\n");

function run(names, command, { store = STORE, env = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "env-file-"));
  try {
    const file = join(dir, "store.env");
    if (store !== null) writeFileSync(file, store);
    const result = spawnSync("/bin/bash", [SCRIPT, file, names, "--", ...command], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, FILE_PATH: file, ...env },
    });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr, fileLeft: existsSync(file) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("run-with-env-file.sh", () => {
  it("gives the command the named values and nothing else from the file", () => {
    const { code, stdout, fileLeft, stderr } = run("SUPABASE_PROJECT_REF,SUPABASE_DB_PASSWORD", [
      "bash",
      "-c",
      'echo "ref=$SUPABASE_PROJECT_REF"; echo "pw-length=${#SUPABASE_DB_PASSWORD}"; echo "stripe=${STRIPE_SECRET_KEY:-unset}"; [ -e "$FILE_PATH" ] && echo "file=there" || echo "file=gone"',
    ]);
    assert.equal(code, 0, stderr);
    assert.match(stdout, /^ref=abcdefghijklmnopqrst$/m);
    assert.match(stdout, /^pw-length=9$/m);
    assert.match(stdout, /^stripe=unset$/m);
    assert.match(stdout, /^file=gone$/m, "the file is deleted before the command runs");
    assert.equal(fileLeft, false);
  });

  it("masks each value it passes on, and prints none any other way", () => {
    const { stdout, stderr } = run("SUPABASE_DB_PASSWORD", ["true"]);
    assert.equal(stdout, "::add-mask::p@ss word\n");
    assert.doesNotMatch(stderr, /p@ss/);
  });

  it("refuses, by name only, when a name has no value, and never runs the command", () => {
    const { code, stdout, stderr, fileLeft } = run("SUPABASE_PROJECT_REF,EMPTY_ONE,NOT_THERE", ["bash", "-c", "echo ran"]);
    assert.equal(code, 1);
    assert.match(stderr, /no value for: EMPTY_ONE NOT_THERE/);
    assert.doesNotMatch(stdout, /^ran$/m);
    assert.equal(fileLeft, false);
  });

  it("passes the command's own exit status on", () => {
    assert.equal(run("SUPABASE_PROJECT_REF", ["bash", "-c", "exit 7"]).code, 7);
  });

  it("refuses a missing file, a bad name and a call with no command", () => {
    assert.equal(run("SUPABASE_PROJECT_REF", ["true"], { store: null }).code, 1);
    const bad = run("SUPABASE_PROJECT_REF,rm -rf", ["true"]);
    assert.equal(bad.code, 2);
    assert.equal(bad.fileLeft, false);
    assert.equal(spawnSync("/bin/bash", [SCRIPT, "/tmp/x", "A"], { encoding: "utf8" }).status, 2);
    assert.equal(spawnSync("/bin/bash", [SCRIPT, "/tmp/x", "A", "--"], { encoding: "utf8" }).status, 2);
  });
});
