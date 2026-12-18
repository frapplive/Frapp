// app-review-seed-gate.mjs: whether Deploy production seeds the App Review
// chapter (#8243). Only a run that makes an iPhone store build does; a run
// that can't tell fails rather than guess.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { decide, main } from "../app-review-seed-gate.mjs";

const PLAN = "Decide the app release (OTA update or store build)";
const MOBILE = "Build the live SHA for the stores (does not roll back a live ship)";
const IOS = `${MOBILE} / Build iOS on GitHub's runner, then upload it to TestFlight`;
const ANDROID = `${MOBILE} / Build Android on GitHub's runner, then upload it to Play internal`;

/** A fake clock and a reader that serves one jobs list per poll, then repeats the last. */
function setup(frames) {
  let now = 0;
  let i = 0;
  const clock = { now: () => now, sleep: async (ms) => { now += ms; } };
  const readJobs = async () => frames[Math.min(i++, frames.length - 1)];
  return { clock, readJobs };
}

const job = (name, status, conclusion = null) => ({ name, status, conclusion });
const run = (frames) => {
  const { clock, readJobs } = setup(frames);
  return decide({ readJobs, planJob: PLAN, mobileJob: MOBILE, iosJob: IOS, clock, logger: { log() {} } });
};

test("seeds once the store build has an iPhone job, even before it finishes", async () => {
  const result = await run([
    [job(PLAN, "in_progress")],
    [job(PLAN, "completed", "success")],
    [job(PLAN, "completed", "success"), job(IOS, "queued"), job(ANDROID, "queued")],
  ]);
  assert.equal(result.seed, true);
});

test("leaves the chapter alone when the iPhone job is skipped (an Android-only build)", async () => {
  const result = await run([[job(PLAN, "completed", "success"), job(IOS, "completed", "skipped"), job(ANDROID, "queued")]]);
  assert.equal(result.seed, false);
});

test("leaves it alone when the run makes no store build (OTA only)", async () => {
  const result = await run([[job(PLAN, "completed", "success"), job(MOBILE, "completed", "skipped")]]);
  assert.equal(result.seed, false);
});

test("leaves it alone when the plan was skipped or failed: nothing shipped", async () => {
  assert.equal((await run([[job(PLAN, "completed", "skipped")]])).seed, false);
  assert.equal((await run([[job(PLAN, "completed", "failure")]])).seed, false);
});

test("can't tell when the build's jobs never appear, and says so", async () => {
  const result = await run([[job(PLAN, "completed", "success")]]);
  assert.equal(result.seed, null);
  assert.match(result.message, /appeared within 10 minutes/);
});

test("can't tell when the plan never finishes", async () => {
  const result = await run([null, [job(PLAN, "in_progress")]]);
  assert.equal(result.seed, null);
  assert.match(result.message, /hadn't finished after 200 minutes/);
});

test("main writes the answer to GITHUB_OUTPUT, and fails only when it can't tell", async () => {
  const dir = mkdtempSync(join(tmpdir(), "seed-gate-"));
  try {
    const out = join(dir, "out");
    const env = {
      GITHUB_TOKEN: "t",
      GITHUB_REPOSITORY: "o/r",
      RUN_ID: "1",
      RUN_ATTEMPT: "2",
      PLAN_JOB: PLAN,
      MOBILE_JOB: MOBILE,
      IOS_JOB: IOS,
      GITHUB_OUTPUT: out,
    };
    const paths = [];
    const answer = (jobs) => async (url) => {
      paths.push(String(url));
      return new Response(JSON.stringify({ jobs }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const clock = { now: (() => { let n = 0; return () => (n += 60_000); })(), sleep: async () => {} };
    const lines = [];
    const code = await main({ env, fetchImpl: answer([job(PLAN, "completed", "success"), job(IOS, "in_progress")]), log: (l) => lines.push(l), clock });
    assert.equal(code, 0);
    assert.equal(readFileSync(out, "utf8"), "seed=true\n");
    assert.match(paths[0], /\/repos\/o\/r\/actions\/runs\/1\/attempts\/2\/jobs/);

    const failed = await main({ env, fetchImpl: answer([job(PLAN, "completed", "success")]), log: (l) => lines.push(l), clock });
    assert.equal(failed, 1);
    assert.match(lines.at(-1), /^::error::Couldn't tell .* "App Review seed" workflow/);
    assert.equal(readFileSync(out, "utf8"), "seed=true\n", "no answer is written when it can't tell");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
