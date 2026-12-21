// The phone picture check never waits on a Maestro that crashed without
// exiting (2026-12-21: two walks held a Mac each for 90 minutes).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { runThatEnds } from "../../phone-pictures/run-that-ends.mjs";

const node = (script, options) => {
  let printed = "";
  const write = (chunk) => (printed += chunk);
  return runThatEnds(process.execPath, ["-e", script], { limitMs: 20_000, graceMs: 100, write, ...options }).then(
    (result) => ({ ...result, printed }),
  );
};
/** What the failed runs printed, and a process that stays up after it. */
const CRASH = `process.stderr.write('Tap on "Have a password"...Exception in thread "main" UnknownFailure(code: 500)\\n');`;
const STAYS_UP = "setInterval(() => {}, 1000);";

test("a command that ends by itself keeps its exit code and its output", async () => {
  assert.deepEqual(await node(`console.log("walked")`), { code: 0, ended: null, printed: "walked\n" });
  assert.equal((await node("process.exit(3)")).code, 3);
});

test("a crash that doesn't exit is ended as a failure, its stack still printed", async () => {
  const { code, ended, printed } = await node(`${CRASH} console.log("\\tat maestro"); ${STAYS_UP}`);
  assert.equal(code, 1);
  assert.match(ended, /crashed/);
  assert.match(printed, /at maestro/);
});

test("a crash line that arrives in two pieces is still a crash", async () => {
  const { ended } = await node(
    `process.stdout.write('Exception in thr'); setTimeout(() => process.stdout.write('ead "main" X\\n'), 200); ${STAYS_UP}`,
  );
  assert.match(ended, /crashed/);
});

test("a crash that exits by itself is left to", async () => {
  const { code, ended } = await node(`${CRASH} process.exitCode = 7;`, { graceMs: 10_000 });
  assert.equal(code, 7);
  assert.equal(ended, null);
});

test("a command past its limit is ended, with what it started", async () => {
  const started = Date.now();
  // The child holds the output open: were it left running, this would never settle.
  const { code, ended } = await node(
    `require("node:child_process").spawn(process.execPath, ["-e", "${STAYS_UP}"], { stdio: "inherit" }); ${STAYS_UP}`,
    { limitMs: 700 },
  );
  assert.equal(code, 1);
  assert.match(ended, /still running after 1 s/);
  assert.ok(Date.now() - started < 10_000);
});

test("run as the walk runs it: the command's output and exit code, or 1 and why it was ended", () => {
  const script = fileURLToPath(new URL("../../phone-pictures/run-that-ends.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  const passed = run("20", process.execPath, "-e", `console.log("walked"); process.exitCode = 4`);
  assert.equal(passed.status, 4);
  assert.equal(passed.stdout, "walked\n");
  const stuck = run("1", process.execPath, "-e", STAYS_UP);
  assert.equal(stuck.status, 1);
  assert.match(stuck.stdout, /^Stopped .*: still running after 1 s\.$/m);
  assert.equal(run("soon", process.execPath).status, 2);
});

test("the walk runs every Maestro command through it", () => {
  const walk = readFileSync(new URL("../../phone-pictures/walk-on-mac.sh", import.meta.url), "utf8");
  const calls = walk.split("\n").filter((line) => /(^|\s)maestro --device/.test(line) && !line.trimStart().startsWith("#"));
  assert.ok(calls.length >= 2);
  for (const call of calls) assert.match(call, /run-that-ends\.mjs/);
});
