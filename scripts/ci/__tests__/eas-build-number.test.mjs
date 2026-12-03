// The one reader of the build number `eas build --local` sets (#6628). The
// build steps that call it are pinned in deploy-production-mobile.test.mjs.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildNumber, buildNumbers } from "../eas-build-number.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "eas-build-number.mjs");

const IOS = "✔ Incremented buildNumber from 24 to 25.";
const ANDROID = "✔ Incremented versionCode from 24 to 25.";
const FIRST = "✔ Initialized buildNumber with 1.";
const COLOURED = "✔ Incremented buildNumber from \u001b[1m24\u001b[22m to \u001b[1m25\u001b[22m.";

describe("buildNumber", () => {
  it("reads an incremented build number on either platform", () => {
    assert.equal(buildNumber(`Resolved "production" environment\n${IOS}\nBuild successful`), "25");
    assert.equal(buildNumber(ANDROID), "25");
  });

  it("reads a first build number, which eas-cli reports as initialized", () => {
    assert.equal(buildNumber(FIRST), "1");
    assert.equal(buildNumber("✔ Initialized versionCode with 7."), "7");
  });

  it("reads through eas-cli's colour codes", () => {
    assert.equal(buildNumber(COLOURED), "25");
  });

  it("returns null for no build number, or for two it can't choose between", () => {
    assert.equal(buildNumber("Build successful"), null);
    assert.equal(buildNumber(""), null);
    assert.equal(buildNumber(`${ANDROID}\n✔ Incremented versionCode from 25 to 26.`), null);
    assert.deepEqual(buildNumbers(`${ANDROID}\n✔ Incremented versionCode from 25 to 26.`), ["25", "26"]);
  });

  it("ignores a line that only looks like one", () => {
    assert.equal(buildNumber("Incremented buildNumber from 24 to"), null);
    assert.equal(buildNumber("Incremented version from 24 to 25"), null);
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
