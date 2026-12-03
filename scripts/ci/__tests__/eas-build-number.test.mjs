// The one reader of the build number `eas build --local` sets (#6628). The
// build steps that call it are pinned in deploy-production-mobile.test.mjs.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildNumbers } from "../eas-build-number.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "eas-build-number.mjs");

const IOS = "✔ Incremented buildNumber from 24 to 25.";
const ANDROID = "✔ Incremented versionCode from 24 to 25.";
const FIRST = "✔ Initialized buildNumber with 1.";
const COLOURED = "✔ Incremented buildNumber from \u001b[1m24\u001b[22m to \u001b[1m25\u001b[22m.";

describe("buildNumbers", () => {
  it("reads an incremented build number on either platform", () => {
    assert.deepEqual(buildNumbers(`Resolved "production" environment\n${IOS}\nBuild successful`), ["25"]);
    assert.deepEqual(buildNumbers(ANDROID), ["25"]);
  });

  it("reads a first build number, which eas-cli reports as initialized", () => {
    assert.deepEqual(buildNumbers(FIRST), ["1"]);
    assert.deepEqual(buildNumbers("✔ Initialized versionCode with 7."), ["7"]);
  });

  it("reads through eas-cli's colour codes", () => {
    assert.deepEqual(buildNumbers(COLOURED), ["25"]);
  });

  it("returns none, or every one when there are several", () => {
    assert.deepEqual(buildNumbers("Build successful"), []);
    assert.deepEqual(buildNumbers(""), []);
    assert.deepEqual(buildNumbers(`${ANDROID}\n✔ Incremented versionCode from 25 to 26.`), ["25", "26"]);
  });

  it("ignores a line that only looks like one", () => {
    assert.deepEqual(buildNumbers("Incremented buildNumber from 24 to"), []);
    assert.deepEqual(buildNumbers("Incremented version from 24 to 25"), []);
  });
});

describe("the command line", () => {
  function run(log, args) {
    const dir = mkdtempSync(join(tmpdir(), "eas-build-number-"));
    const file = join(dir, "eas-build.log");
    writeFileSync(file, log);
    const result = spawnSync(process.execPath, [SCRIPT, ...(args ?? [file])], { encoding: "utf8" });
    rmSync(dir, { recursive: true, force: true });
    return result;
  }

  it("prints the one build number and exits 0", () => {
    const { status, stdout, stderr } = run(`${COLOURED}\n`);
    assert.equal(status, 0, stderr);
    assert.equal(stdout, "25\n");
  });

  it("exits 1 and says what it found when there isn't exactly one", () => {
    const none = run("Build successful\n");
    assert.equal(none.status, 1);
    assert.equal(none.stdout, "");
    assert.match(none.stderr, /found none/);
    const two = run(`${ANDROID}\n✔ Incremented versionCode from 25 to 26.\n`);
    assert.equal(two.status, 1);
    assert.equal(two.stdout, "");
    assert.match(two.stderr, /found 25, 26/);
  });

  it("exits non-zero without a log, or with a log that isn't there", () => {
    assert.equal(run("", []).status, 2);
    assert.notEqual(run("", ["/nonexistent/eas-build.log"]).status, 0);
  });
});
