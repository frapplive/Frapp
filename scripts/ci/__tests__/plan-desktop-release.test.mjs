import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { evaluate, evaluateValue, workflowJobs, workflowKeys, workflowSteps } from "./helpers/workflow-yaml.mjs";
import { RUNNERS, assertOnMain, commitCount, main, newestName, plan, signedName, versionFor } from "../plan-desktop-release.mjs";

const FP = "0123456789abcdef";
const LINUX = { os: "linux", runner: "ubuntu-latest" };
const MAC = { os: "mac", runner: "macos-26-intel" };
const WINDOWS = { os: "windows", runner: "windows-latest" };

/** An automatic plan over kept artifacts, `{ name: run id }`. */
const auto = (kept) => plan({ mode: "auto", fingerprint: FP, runOf: async (name) => kept[name] ?? null });
/** Every OS's newest signed build is of this wrapper, all from run 5. */
const CURRENT = Object.fromEntries(["mac", "windows", "linux"].flatMap((os) => [[signedName(os, FP), 5], [newestName(os), 5]]));

test("a wrapper whose signed build is the newest kept builds nothing", async () => {
  assert.deepEqual((await auto(CURRENT)).entries, []);
});

test("a wrapper with no kept build is signed on every OS", async () => {
  assert.deepEqual((await auto({})).entries, [MAC, WINDOWS, LINUX]);
  // Another wrapper's build doesn't count.
  assert.deepEqual((await auto({ [newestName("mac")]: 4 })).entries, [MAC, WINDOWS, LINUX]);
});

// Installs never move to a lower version, so the kept build of a wrapper that came back is no use.
test("a revert to an earlier wrapper is signed again, at a higher version", async () => {
  const result = await auto({ ...CURRENT, [newestName("mac")]: 6 });
  assert.deepEqual(result.entries, [MAC]);
  assert.match(result.reasons[0], /came back after another one was built/);
});

test("each OS is planned on its own: one whose signing failed is retried alone", async () => {
  const kept = { ...CURRENT };
  delete kept[signedName("windows", FP)];
  assert.deepEqual((await auto(kept)).entries, [WINDOWS]);
});

test("a run by hand builds what it names, every time, and reads nothing", async () => {
  const runOf = async () => assert.fail("a run by hand reads nothing");
  assert.deepEqual((await plan({ mode: "release", platforms: "windows", fingerprint: FP, runOf })).entries, [WINDOWS]);
  assert.deepEqual((await plan({ mode: "release", platforms: "linux", fingerprint: FP, runOf })).entries, [LINUX]);
  assert.deepEqual((await plan({ mode: "release", platforms: "all", fingerprint: FP, runOf })).entries, [MAC, WINDOWS, LINUX]);
});

// Signing needs `main`'s secrets, so packaging on the same machines is all a pull request can prove.
test("a pull request packages the app on the machines a release signs it on", () => {
  const workflow = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../.github/workflows/desktop-build.yml"), "utf8");
  assert.deepEqual([...workflow.matchAll(/^ +- os: (\S+)$/gm)].map(([, os]) => os).sort(), Object.values(RUNNERS).sort());
});

test("the version is package.json's major.minor and the commit count", () => {
  assert.equal(versionFor("0.1.1", 2972), "0.1.2972");
  assert.equal(versionFor("1.4.0", 1), "1.4.1");
  assert.throws(() => versionFor("0.1", 5), /not like 0\.1\.0/);
  assert.throws(() => versionFor("0.1.0", 65536), /patch/);
  assert.throws(() => versionFor("0.1.0", 0), /patch/);
});

const response = (status, body, link) => ({
  ok: status < 300,
  status,
  headers: { get: (name) => (name.toLowerCase() === "link" ? (link ?? null) : null) },
  json: async () => body,
});

test("the commit count is the last page of a one-per-page history", async () => {
  const link =
    '<https://api.github.com/repos/o/r/commits?sha=a&per_page=1&page=2>; rel="next", <https://api.github.com/repos/o/r/commits?sha=a&per_page=1&page=2972>; rel="last"';
  assert.equal(await commitCount({ sha: "a", repository: "o/r", token: "t", fetchImpl: async () => response(200, [{}], link) }), 2972);
  assert.equal(await commitCount({ sha: "a", repository: "o/r", token: "t", fetchImpl: async () => response(200, [{}]) }), 1);
  await assert.rejects(
    commitCount({ sha: "a", repository: "o/r", token: "t", fetchImpl: async () => response(404, {}), sleep: async () => {} }),
    /404/,
  );
});

test("only a commit of the main branch is signed", async () => {
  const TIP = "b".repeat(40);
  const at = (status) => async (url) => {
    if (url.endsWith("/git/ref/heads/main")) return response(200, { object: { sha: TIP } });
    // Never the bare name: a tag named `main` would answer for it.
    assert.ok(url.endsWith(`/compare/a...${TIP}`), url);
    return response(200, { status });
  };
  await assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("ahead") });
  await assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("identical") });
  await assert.rejects(assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("diverged") }), /not a commit of main/);
  await assert.rejects(assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("behind") }), /not a commit of main/);
});

// The outputs the workflow branches on: `build` false must mean no build job.
test("main writes the outputs the workflow reads", async () => {
  const run = async ({ env, keptBy, onMain = "ahead", exit = 0 }) => {
    const written = [];
    const fetchImpl = async (url) => {
      if (url.includes("/commits?")) return response(200, [{}], '<https://x?page=2972>; rel="last"');
      if (url.includes("/git/ref/heads/main")) return response(200, { object: { sha: "b".repeat(40) } });
      if (url.includes("/compare/")) return response(200, { status: onMain });
      const name = decodeURIComponent(/name=([^&]+)/.exec(url)[1]);
      const workflow_run = { id: keptBy(name), head_branch: "main", repository_id: 7, head_repository_id: 7 };
      return response(200, { artifacts: [{ name, expired: false, created_at: "2026-11-30", workflow_run }] });
    };
    const code = await main({
      env: { SHA: "a".repeat(40), GITHUB_REPOSITORY: "o/r", GITHUB_REPOSITORY_ID: "7", GITHUB_TOKEN: "t", GITHUB_OUTPUT: "out", ...env },
      fetchImpl,
      write: (file, text) => file === "out" && written.push(text),
      log: () => {},
      readFile: () => JSON.stringify({ version: "0.1.0" }),
      fingerprint: () => FP,
    });
    assert.equal(code, exit);
    if (exit !== 0) return written;
    return Object.fromEntries(written.join("").trim().split("\n").map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
  };
  const same = await run({ env: { MODE: "auto" }, keptBy: () => 1 });
  assert.equal(same.build, "false");
  assert.equal(same.version, "0.1.2972");
  assert.deepEqual(JSON.parse(same.entries), []);

  const reverted = await run({ env: { MODE: "auto" }, keptBy: (name) => (name.includes("newest") ? 2 : 1) });
  assert.equal(reverted.build, "true");
  assert.equal(JSON.parse(reverted.entries).length, 3);

  const byHand = await run({ env: { MODE: "release", PLATFORMS: "mac" }, keptBy: () => 1 });
  assert.deepEqual(JSON.parse(byHand.entries), [MAC]);

  // Both kinds of run refuse a commit that isn't on main, and write nothing for the next job.
  for (const MODE of ["auto", "release"]) {
    assert.deepEqual(await run({ env: { MODE, PLATFORMS: "all" }, keptBy: () => null, onMain: "diverged", exit: 1 }), [], MODE);
  }
});

const WORKFLOW_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "workflows", "desktop-release.yml");
const WORKFLOW = readFileSync(WORKFLOW_FILE, "utf8");

// The plan and Deploy production find a kept build by these names; a workflow that uploads it under
// another one would leave every production deploy with nothing to publish, and CI green.
test("the workflow keeps the signed files, then the newest mark, under the names that are looked up", () => {
  const names = [...WORKFLOW.matchAll(/^ {10}name: (desktop-production-\S+(?: \S+)*)$/gm)].map((match) =>
    match[1].replace("${{ matrix.os }}", "mac").replace("${{ needs.plan.outputs.fingerprint }}", FP),
  );
  assert.deepEqual(names, [signedName("mac", FP), newestName("mac")]);
  assert.match(WORKFLOW, /--pattern 'desktop-production-signed-\*'/);
});

const CI_RUN = { conclusion: "success", event: "push", head_branch: "main", head_repository: { full_name: "o/r" }, head_sha: "c1" };
// GitHub reads a missing path as empty.
const NO_RUN = { conclusion: "", event: "", head_branch: "", head_repository: { full_name: "" }, head_sha: "" };
const automatic = (run = {}) => ({
  github: { event_name: "workflow_run", repository: "o/r", ref: "refs/heads/main", sha: "tip", run_id: 9, event: { workflow_run: { ...CI_RUN, ...run } } },
  inputs: { action: "", commit: "" },
});
const byHand = (inputs = {}) => ({
  github: { event_name: "workflow_dispatch", repository: "o/r", ref: "refs/heads/main", sha: "tip", run_id: 9, event: { workflow_run: NO_RUN } },
  inputs: { action: "release", commit: "", ...inputs },
});

test("an automatic run follows CI passing on this repository's own push to main, and publishes nothing", () => {
  const jobs = workflowJobs(WORKFLOW_FILE);
  const plans = (context) => evaluate(jobs.find((j) => j.jobId === "plan").if, context);
  assert.match(WORKFLOW, /workflows: \["CI"\]/);
  assert.equal(plans(automatic()), true);
  for (const run of [
    { conclusion: "failure" },
    { conclusion: "cancelled" },
    { event: "pull_request" },
    { event: "merge_group" },
    { head_branch: "someone/branch" },
    { head_repository: { full_name: "fork/r" } },
  ]) {
    assert.equal(plans(automatic(run)), false, JSON.stringify(run));
  }
  assert.equal(plans(byHand()), true);
  assert.equal(plans(byHand({ action: "point" })), false);
  for (const id of ["publish", "approve"]) {
    assert.match(jobs.find((j) => j.jobId === id).if, /github\.event_name == 'workflow_dispatch'/, id);
  }
});

test("an automatic run plans the commit CI passed on, as an automatic run", () => {
  const steps = workflowSteps(WORKFLOW_FILE).filter((s) => s.jobId === "plan");
  const env = (name, key, context) => evaluateValue(steps.find((s) => s.name === name).env.get(key), context);
  // `github.sha` on a workflow_run is main's tip, whose CI may not have passed.
  assert.equal(env("Name the commit", "SHA", automatic()), "c1");
  assert.equal(env("Name the commit", "SHA", byHand({ commit: "c2" })), "c2");
  assert.equal(env("Name the commit", "SHA", byHand({ commit: "" })), "tip");
  assert.equal(env("Plan", "MODE", automatic()), "auto");
  assert.equal(env("Plan", "MODE", byHand()), "release");
});

// GitHub cancels a group's waiting run when a newer one arrives.
test("a merge never cancels a run by hand, and one that signs nothing cancels no run", () => {
  const own = "format('desktop-release-skip-{0}', github.run_id)";
  const expression = workflowKeys(WORKFLOW_FILE).get("concurrency").get("group");
  assert.ok(expression.includes(own), expression);
  const group = (context) => evaluateValue(expression.replace(own, "'its own'"), context);
  assert.equal(group(automatic()), "desktop-release");
  assert.equal(group(byHand()), "desktop-release-by-hand");
  assert.equal(group(byHand({ action: "point" })), "desktop-release-by-hand");
  assert.equal(group(automatic({ conclusion: "failure" })), "its own");
});
