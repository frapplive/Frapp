import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ALERT_CONFIGS,
  DESKTOP_RELEASE_CONFIG,
  PRODUCTION_MOBILE_CONFIG,
  buildIssueBody,
  classify,
  exitCodeFor,
  main,
  marker,
  readFailedSteps,
  runAlert,
} from "../mobile-release-alert.mjs";

import { makeFetchMock, quiet } from "./helpers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const needsOf = (results) => Object.fromEntries(Object.entries(results).map(([job, result]) => [job, { result, outputs: {} }]));

const SIGN_FAILED = needsOf({ plan: "success", build: "success", sign: "failure", publish: "skipped" });
const ALL_GREEN = needsOf({ plan: "success", build: "skipped", sign: "skipped", publish: "skipped" });

const JOBS = {
  jobs: [
    { name: "Decide what to build", conclusion: "success", steps: [] },
    {
      name: "package and sign (production, mac)",
      conclusion: "failure",
      html_url: "https://github.com/o/r/actions/runs/1/job/2",
      steps: [
        { name: "Notarize", conclusion: "failure" },
        { name: "Upload", conclusion: "skipped" },
      ],
    },
  ],
};

function github({ issues = [], lookupStatus = 200 } = {}) {
  return makeFetchMock([
    { method: "GET", path: "/issues?state=all", status: lookupStatus, body: issues },
    { method: "GET", path: "/actions/runs/", body: JOBS },
    { method: "POST", path: "/comments", body: {} },
    { method: "POST", path: "/issues", body: { number: 77, assignees: [{ login: "pdcarlson" }] } },
    { method: "PATCH", path: "/issues/", body: { assignees: [{ login: "pdcarlson" }] } },
  ]);
}

const base = { token: "t", repo: "o/r", writeSummary: () => {}, logger: quiet, runId: "1", attempt: "1" };

test("classify: a skipped gate job is no run, whatever else happened", () => {
  const needs = needsOf({ plan: "skipped", build: "skipped", sign: "skipped", publish: "skipped" });
  assert.equal(classify(DESKTOP_RELEASE_CONFIG, needs, "auto").verdict, "no-run");
});

test("classify: any failed job fails the run, and names it", () => {
  const classified = classify(DESKTOP_RELEASE_CONFIG, SIGN_FAILED, "auto");
  assert.equal(classified.verdict, "failed");
  assert.deepEqual(classified.failed, ["sign"]);
});

test("classify: only an all-green auto run proves recovery", () => {
  assert.equal(classify(DESKTOP_RELEASE_CONFIG, ALL_GREEN, "auto").verdict, "recovered");
  // A run by hand names what it builds: an OS that still can't build was never tried.
  assert.equal(classify(DESKTOP_RELEASE_CONFIG, ALL_GREEN, "manual").verdict, "unproven");
  const green = needsOf({ "mobile-plan": "success", walk: "success", mobile: "success", ota: "success" });
  assert.equal(classify(PRODUCTION_MOBILE_CONFIG, green, "android").verdict, "unproven");
});

// The alert job runs only when the run itself wasn't cancelled, so either result means a job was lost:
// `cancelled` to its own timeout, `abandoned` to GitHub having no machine for it.
test("classify: a job that was lost fails the run", () => {
  for (const lost of ["cancelled", "abandoned"]) {
    const needs = needsOf({ plan: "success", build: "success", sign: lost, publish: "skipped" });
    const classified = classify(DESKTOP_RELEASE_CONFIG, needs, "auto");
    assert.equal(classified.verdict, "failed", lost);
    assert.deepEqual(classified.failed, ["sign"], lost);
  }
});

// A green desktop job that left a Mac waiting for its build must not close the alert about that Mac.
test("a late desktop build neither raises nor closes the production alert", () => {
  const needs = { validate: { result: "success" }, desktop: { result: "success", outputs: { late: "true" } } };
  assert.equal(classify(ALERT_CONFIGS["production-desktop"], needs, "late").verdict, "unproven");
  assert.equal(classify(ALERT_CONFIGS["production-desktop"], needs, "auto").verdict, "recovered");
  const workflow = readFileSync(join(ROOT, ".github/workflows/deploy-production.yml"), "utf8");
  assert.match(workflow, /^ {6}late: \$\{\{ steps\.publish\.outputs\.late \}\}$/m);
  assert.match(workflow, /^ {8}id: publish\n(?: {8,}.*\n)*? {8}run: node scripts\/ci\/desktop-production\.mjs$/m);
  assert.match(workflow, /BUILD: \$\{\{ needs\.desktop\.outputs\.late == 'true' && 'late' \|\| 'auto' \}\}/);
});

test("a job GitHub had no machine for says so in the alert", async () => {
  // Desktop release 50958719902 on 2026-12-22: the Mac never came, and no alert went out.
  const jobs = {
    jobs: [
      { name: "package and sign (production, windows)", conclusion: "success", steps: [{ name: "Upload", conclusion: "success" }] },
      { name: "package and sign (production, mac)", conclusion: "cancelled", html_url: "https://github.com/o/r/job/3", steps: [] },
      { name: "package and sign (staging, mac)", conclusion: "cancelled", steps: [{ name: "Notarize", conclusion: "cancelled" }] },
    ],
  };
  const failedSteps = await readFailedSteps({ ...base, fetchImpl: makeFetchMock([{ method: "GET", path: "/actions/runs/", body: jobs }]).fetchImpl });
  const classified = classify(DESKTOP_RELEASE_CONFIG, needsOf({ plan: "success", build: "success", sign: "abandoned", publish: "skipped" }), "auto");
  const body = buildIssueBody(DESKTOP_RELEASE_CONFIG, classified, { failedSteps });
  assert.match(body, /\[package and sign \(production, mac\)\]\(.*\): never started, because GitHub had no machine for it/);
  assert.match(body, /package and sign \(staging, mac\): "Notarize"/);
  assert.doesNotMatch(body, /windows/);
});

// Desktop release 52037701113 on 2026-12-27: the owner was emailed, and the next merge signed the Mac nine minutes later.
test("a job GitHub had no machine for emails nobody for a day", async () => {
  const lost = { name: "package and sign (mac)", conclusion: "cancelled", steps: [] };
  const signed = { name: "package and sign (linux)", conclusion: "success", steps: [{ name: "Upload", conclusion: "success" }] };
  const broke = { name: "package and sign (windows)", conclusion: "failure", steps: [{ name: "Sign", conclusion: "failure" }] };
  const asking = { id: 1, conclusion: null, created_at: "2026-12-27T01:24:29Z", html_url: "https://github.com/o/r/actions/runs/1" };
  const passed = { id: 7, conclusion: "success", created_at: "2026-12-26T23:48:18Z" };
  const older = [passed, { id: 6, conclusion: "failure", created_at: "2026-12-20T00:00:00Z" }];
  const twice = [asking, { id: 8, conclusion: "failure", created_at: "2026-12-27T00:10:00Z" }, ...older];
  const lostSign = needsOf({ plan: "success", build: "success", sign: "abandoned", publish: "skipped" });
  const ask = async ({ jobs = [signed, lost], runs = twice, now = "2026-12-27T01:40:59Z", build = "auto", status = 200, ...over } = {}) => {
    const gh = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [] },
      { method: "GET", path: "/workflows/desktop-release.yml/runs", status, body: { workflow_runs: runs } },
      { method: "GET", path: "/actions/runs/1/", body: { jobs } },
      { method: "POST", path: "/issues", body: { number: 77, assignees: [{ login: "pdcarlson" }] } },
    ]);
    const result = await runAlert({ ...base, config: DESKTOP_RELEASE_CONFIG, needs: lostSign, build, now: Date.parse(now), fetchImpl: gh.fetchImpl, ...over });
    return { ...result, wrote: gh.calls.some((c) => c.method !== "GET") };
  };
  const waiting = await ask();
  assert.equal(waiting.verdict, "waiting");
  assert.equal(waiting.alert.action, "none");
  assert.equal(waiting.wrote, false);
  assert.equal(exitCodeFor(waiting), 0);

  // From the first run since the last that signed everything: a day of short Macs is the owner's to know.
  assert.equal((await ask({ now: "2026-12-28T00:09:00Z" })).alert.action, "none");
  assert.equal((await ask({ now: "2026-12-28T00:11:00Z" })).alert.action, "created");
  // This run counts too, though GitHub doesn't call it failed yet: a re-run days later that finds no machine either.
  assert.equal((await ask({ runs: [asking, ...older] })).alert.action, "none");
  assert.equal((await ask({ runs: [asking, ...older], now: "2026-12-29T00:00:00Z" })).alert.action, "created");
  // Something broke as well, a person is waiting for a run by hand, or GitHub won't say how long it has been.
  assert.equal((await ask({ jobs: [broke, lost] })).alert.action, "created");
  assert.equal((await ask({ jobs: [] })).alert.action, "created");
  assert.equal((await ask({ build: "manual" })).alert.action, "created");
  assert.equal((await ask({ status: 404 })).alert.action, "created");
  assert.equal((await ask({ runs: older })).alert.action, "created");
  // Nothing retries a store build at the next merge.
  const lostStore = needsOf({ validate: "success", "mobile-plan": "success", walk: "success", mobile: "abandoned", ota: "skipped" });
  assert.equal((await ask({ config: PRODUCTION_MOBILE_CONFIG, needs: lostStore })).alert.action, "created");
});

test("classify: production reads mobile-plan, walk, mobile and ota", () => {
  const failed = needsOf({ validate: "success", "mobile-plan": "success", walk: "success", mobile: "failure", ota: "skipped" });
  assert.deepEqual(classify(PRODUCTION_MOBILE_CONFIG, failed, "auto").failed, ["mobile"]);
  const none = needsOf({ validate: "success", "mobile-plan": "skipped", mobile: "skipped", ota: "skipped" });
  assert.equal(classify(PRODUCTION_MOBILE_CONFIG, none, "none").verdict, "no-run");
});

test("an update the walk stopped emails the owner with what to do, and the next walked update closes it (#8687)", () => {
  const stopped = classify(PRODUCTION_MOBILE_CONFIG, needsOf({ "mobile-plan": "success", walk: "failure", mobile: "skipped", ota: "skipped" }), "update");
  assert.deepEqual([stopped.verdict, stopped.failed], ["failed", ["walk"]]);
  const body = buildIssueBody(PRODUCTION_MOBILE_CONFIG, stopped);
  assert.match(body, /`walk`: could not open the shipped app on an Android emulator, sign in and send a message and two photos, so this run gives no phone an update\./);
  assert.match(body, /Re-run failed jobs/);
  const green = needsOf({ "mobile-plan": "success", walk: "success", mobile: "skipped", ota: "success" });
  assert.equal(classify(PRODUCTION_MOBILE_CONFIG, green, "update").verdict, "recovered");
});

test("a failed run files an alert naming the failed job, step, commit and wrapper", async () => {
  const gh = github();
  const result = await runAlert({
    ...base,
    config: DESKTOP_RELEASE_CONFIG,
    needs: SIGN_FAILED,
    build: "auto",
    runtime: "8e51498d9db9",
    sha: "198f2c9",
    runUrl: "https://github.com/o/r/actions/runs/1",
    fetchImpl: gh.fetchImpl,
  });
  assert.equal(result.alert.action, "created");
  const created = gh.calls.find((c) => c.method === "POST" && c.url.endsWith("/issues"));
  const body = JSON.parse(created.body);
  assert.equal(body.title, DESKTOP_RELEASE_CONFIG.alert.title);
  assert.deepEqual(body.assignees, ["pdcarlson"]);
  assert.match(body.body, /`sign`: could not package and sign the desktop app/);
  assert.match(body.body, /"Notarize"/);
  assert.match(body.body, /Wrapper: `8e51498d9db9`/);
  assert.match(body.body, /<!-- mobile-release-failing: sign @8e51498d9db9 -->/);
  assert.equal(exitCodeFor(result), 0);
});

test("the same failure on the next merge stays quiet: one email per change", async () => {
  const classified = classify(DESKTOP_RELEASE_CONFIG, SIGN_FAILED, "auto");
  const open = { number: 77, state: "open", title: DESKTOP_RELEASE_CONFIG.alert.title, body: `x\n${marker(classified, "rt1")}` };
  const gh = github({ issues: [open] });
  const result = await runAlert({ ...base, config: DESKTOP_RELEASE_CONFIG, needs: SIGN_FAILED, build: "auto", runtime: "rt1", fetchImpl: gh.fetchImpl });
  assert.deepEqual(result.alert, { action: "unchanged", issueNumber: 77 });
  assert.equal(gh.calls.some((c) => c.method !== "GET"), false);
});

test("a different failure comments on the open alert", async () => {
  const classified = classify(DESKTOP_RELEASE_CONFIG, SIGN_FAILED, "auto");
  const open = { number: 77, state: "open", title: DESKTOP_RELEASE_CONFIG.alert.title, body: `x\n${marker(classified, "rt1")}` };
  const gh = github({ issues: [open] });
  const result = await runAlert({ ...base, config: DESKTOP_RELEASE_CONFIG, needs: SIGN_FAILED, build: "auto", runtime: "rt2", fetchImpl: gh.fetchImpl });
  assert.equal(result.alert.action, "commented");
});

test("an unreadable lookup still raises: silence is the failure this exists for", async () => {
  const gh = github({ lookupStatus: 500 });
  const result = await runAlert({ ...base, config: DESKTOP_RELEASE_CONFIG, needs: SIGN_FAILED, build: "auto", fetchImpl: gh.fetchImpl });
  assert.equal(result.alert.action, "created");
});

test("an all-green auto run closes the open alert", async () => {
  const open = { number: 77, state: "open", title: DESKTOP_RELEASE_CONFIG.alert.title, body: "x" };
  const gh = github({ issues: [open] });
  const result = await runAlert({ ...base, config: DESKTOP_RELEASE_CONFIG, needs: ALL_GREEN, build: "auto", fetchImpl: gh.fetchImpl });
  assert.equal(result.verdict, "recovered");
  assert.equal(result.alert.action, "closed");
});

test("no run and unproven runs touch no issue", async () => {
  for (const build of ["none", "manual"]) {
    const gh = github();
    const result = await runAlert({ ...base, config: DESKTOP_RELEASE_CONFIG, needs: ALL_GREEN, build, fetchImpl: gh.fetchImpl });
    assert.equal(result.alert.action, "none");
    assert.equal(gh.calls.length, 0);
  }
});

test("readFailedSteps returns [] when the jobs can't be read", async () => {
  const gh = makeFetchMock([{ method: "GET", path: "/actions/runs/", status: 403, body: {} }]);
  assert.deepEqual(await readFailedSteps({ token: "t", repo: "o/r", runId: "1", attempt: "1", fetchImpl: gh.fetchImpl, }), []);
});

test("buildIssueBody points at the doc that has the fix", () => {
  const failed = needsOf({ "mobile-plan": "success", walk: "success", mobile: "failure", ota: "skipped" });
  const body = buildIssueBody(PRODUCTION_MOBILE_CONFIG, classify(PRODUCTION_MOBILE_CONFIG, failed, "auto"));
  assert.match(body, /eas -- credentials --platform ios/);
  assert.match(body, /frapp-internal\/releases\/store-build-needs\.mdx/);
});

test("main refuses an unknown or missing ALERT_CONFIG", async () => {
  await assert.rejects(main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", NEEDS: "{}" } }), /ALERT_CONFIG/);
  await assert.rejects(main({ env: { ALERT_CONFIG: "nope", GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", NEEDS: "{}" } }), /ALERT_CONFIG/);
});

test("each workflow's alert job names its config and needs every job the config reads", () => {
  const files = {
    "production-mobile": { file: ".github/workflows/deploy-production.yml", job: "mobile-outcome" },
  };
  for (const [name, { file, job }] of Object.entries(files)) {
    const config = ALERT_CONFIGS[name];
    assert.equal(config.workflowFile, file);
    const source = readFileSync(join(ROOT, file), "utf8");
    const start = source.indexOf(`\n  ${job}:\n`);
    assert.ok(start >= 0, `${file} has a ${job} job`);
    const next = source.slice(start + 1).search(/\n {2}[a-z][a-z-]*:\n/);
    const block = next >= 0 ? source.slice(start, start + 1 + next) : source.slice(start);
    assert.match(block, new RegExp(`ALERT_CONFIG: ${name}\\b`));
    assert.match(block, /node scripts\/ci\/mobile-release-alert\.mjs/);
    assert.match(block, /issues: write/);
    const needs = block.match(/needs: \[([^\]]+)\]/)[1].split(",").map((s) => s.trim());
    for (const read of Object.keys(config.jobs)) assert.ok(needs.includes(read), `${job} needs ${read}`);
  }
});

// These alerts read the jobs their workflow's alert job needs:
// a job the config names that the workflow lacks would always read skipped.
test("the desktop and lake alert configs name the jobs their workflows' alert jobs wait on", async () => {
  const { ALERT_CONFIGS } = await import("../mobile-release-alert.mjs");
  const needsOf = (file, job) => {
    const text = readFileSync(join(ROOT, ".github/workflows", file), "utf8");
    const block = text.slice(text.indexOf(`\n  ${job}:\n`));
    return /^ {4}needs: \[([^\]]+)\]$/m.exec(block)[1].split(",").map((name) => name.trim());
  };
  const release = ALERT_CONFIGS["desktop-release"];
  assert.deepEqual(Object.keys(release.jobs), needsOf("desktop-release.yml", "alert"));
  assert.match(readFileSync(join(ROOT, ".github/workflows/desktop-release.yml"), "utf8"), /ALERT_CONFIG: desktop-release$/m);
  const text = readFileSync(join(ROOT, ".github/workflows/deploy-production.yml"), "utf8");
  for (const job of ["desktop", "lake"]) {
    const production = ALERT_CONFIGS[`production-${job}`];
    assert.deepEqual(Object.keys(production.jobs), needsOf("deploy-production.yml", `${job}-outcome`).filter((need) => need !== "validate"));
    const block = text.slice(text.indexOf(`\n  ${job}-outcome:\n`)).split(/\n {2}[\w-]+:\n/)[1];
    assert.match(block, new RegExp(`ALERT_CONFIG: production-${job}$`, "m"));
    assert.match(block, /issues: write/);
  }
});

test("a lake that wasn't updated says so, and not that the app failed", () => {
  const config = ALERT_CONFIGS["production-lake"];
  const failed = classify(config, needsOf({ validate: "success", lake: "failure" }), "auto");
  assert.equal(failed.verdict, "failed");
  assert.match(buildIssueBody(config, failed), /^A \*\*Deploy production\*\* run failed to release the lake's SQL \(/);
  assert.match(buildIssueBody(PRODUCTION_MOBILE_CONFIG, failed), /run failed to release the app \(/);
  assert.equal(classify(config, needsOf({ validate: "success", lake: "success" }), "auto").verdict, "recovered");
});

test("phones waiting for a store build raise the production alert, and a run that leaves none closes it", () => {
  const green = { "mobile-plan": { result: "success" }, mobile: { result: "skipped" }, ota: { result: "success" } };
  const held = classify(PRODUCTION_MOBILE_CONFIG, green, "update", "ios");
  assert.deepEqual([held.verdict, held.failed], ["failed", ["held:ios"]]);
  assert.match(buildIssueBody(PRODUCTION_MOBILE_CONFIG, held), /`ios` phones: could not get this ship's update/);
  for (const none of ["none", ""]) assert.equal(classify(PRODUCTION_MOBILE_CONFIG, green, "update", none).verdict, "recovered");
});
