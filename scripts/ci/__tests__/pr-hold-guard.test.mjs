import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOLD_LABEL, findHolds, holdMessage, linkedIssues, main, pullNumberFor, queuePullNumber } from "../pr-hold-guard.mjs";
import { CI_CHECKS } from "../lib/required-checks.mjs";
import { WORKFLOW_DIR, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

// scripts/ci/pr-hold-guard.mjs (#7035): a pull request fails a required check
// while it, or an issue its body names, carries `parked`. Everything here is
// offline: GitHub is a map from path to answer.

const REPO = "frapplive/Frapp";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const QUEUE_REF = `refs/heads/gh-readonly-queue/main/pr-7198-${SHA}`;
// No `attempts`: how many times the guard asks is its own, and the read-failure test counts them.
const offline = { sleep: async () => {}, timeoutMs: 1000 };

const labelled = (...names) => names.map((name) => ({ name }));

/** A fake GitHub: `answers` maps a path to `{ status, body }`, or to a function of the call's number (1 is the first). */
function fakeApi(answers) {
  const calls = [];
  const fetchImpl = async (url) => {
    const path = url.replace("https://api.github.com", "");
    calls.push(path);
    const answer = answers[path];
    const { status = 200, body = {} } = (typeof answer === "function" ? answer(calls.filter((call) => call === path).length) : answer) ?? { status: 404, body: { message: "Not Found" } };
    if (status === 0) throw new Error("fetch failed");
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetchImpl };
}

/** Runs the guard as the job does, for pull request `pull`, and reads back its exit code and what it printed. */
async function run(answers, { eventName = "pull_request", pull = 50, ref = "refs/pull/50/merge", event } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pr-hold-guard-"));
  try {
    const eventPath = join(dir, "event.json");
    writeFileSync(eventPath, JSON.stringify(event ?? (eventName === "pull_request" ? { pull_request: { number: pull, labels: [], body: "stale" } } : { merge_group: { head_ref: ref } })));
    const api = fakeApi(answers);
    const lines = [];
    const code = await main({
      env: { GITHUB_EVENT_NAME: eventName, GITHUB_EVENT_PATH: eventPath, GITHUB_REF: ref, GITHUB_REPOSITORY: REPO, GITHUB_TOKEN: "t" },
      fetchImpl: api.fetchImpl,
      log: (line) => lines.push(line),
      retryOptions: offline,
    });
    return { code, out: lines.join("\n"), calls: api.calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pullPath = (n) => `/repos/${REPO}/pulls/${n}`;
const issuePath = (n) => `/repos/${REPO}/issues/${n}`;

describe("which pull request a run is for", () => {
  it("reads a queue run's pull request from its ref, with or without refs/heads/", () => {
    assert.equal(queuePullNumber(QUEUE_REF), 7198);
    assert.equal(queuePullNumber(`gh-readonly-queue/main/pr-12-${SHA}`), 12);
    // A base branch with a slash in it, and one that itself looks like a queue entry.
    assert.equal(queuePullNumber(`refs/heads/gh-readonly-queue/release/pr-1-fix/pr-34-${SHA}`), 34);
    for (const ref of ["refs/heads/main", "refs/pull/50/merge", "refs/heads/gh-readonly-queue/main/pr--abc", "", null, undefined]) assert.equal(queuePullNumber(ref), null, String(ref));
  });

  it("takes the number from the event on a pull request, and from the queue's ref in the queue", () => {
    assert.equal(pullNumberFor({ eventName: "pull_request", event: { pull_request: { number: 50 } }, ref: QUEUE_REF }), 50);
    assert.equal(pullNumberFor({ eventName: "merge_group", event: { merge_group: { head_ref: QUEUE_REF } }, ref: "refs/heads/other" }), 7198);
    assert.equal(pullNumberFor({ eventName: "merge_group", event: null, ref: QUEUE_REF }), 7198);
    assert.equal(pullNumberFor({ eventName: "pull_request", event: {}, ref: QUEUE_REF }), null);
    assert.equal(pullNumberFor({ eventName: "push", event: { pull_request: { number: 50 } }, ref: QUEUE_REF }), null);
  });
});

describe("the issues a body names", () => {
  it("finds Fixes, Closes, Resolves and Part of, in any case, each number once", () => {
    assert.deepEqual(linkedIssues("Fixes #1\ncloses #2. RESOLVED #3, Part of #4 and part  of #4\nFix: #5\nClosed #6"), [1, 2, 3, 4, 5, 6]);
  });

  it("reads this repository's qualified, URL, markdown-link and bold forms", () => {
    const body = [
      "Fixes frapplive/Frapp#11",
      "Closes https://github.com/frapplive/Frapp/issues/12",
      "Part of [#13](https://github.com/frapplive/Frapp/issues/13)",
      "**Fixes** #14 and **Part of:** #15",
      "resolves HTTPS://github.com/FrappLive/frapp/pull/16.",
      "Part of [frapplive/Frapp#17](https://example.com)",
    ].join("\n");
    assert.deepEqual(linkedIssues(body, REPO), [11, 12, 13, 14, 15, 16, 17]);
    // The same forms for another repository name nothing here, and neither does any qualified form when the repository is unknown.
    assert.deepEqual(linkedIssues("Fixes other/repo#4. Closes https://github.com/other/repo/issues/5", REPO), []);
    assert.deepEqual(linkedIssues("Fixes frapplive/Frapp#11"), []);
  });

  it("counts only the first number after a keyword, as GitHub links them", () => {
    assert.deepEqual(linkedIssues("Fixes #1, #2 and #3", REPO), [1]);
  });

  it("leaves out a bare mention, another keyword, another repository's issue and an empty body", () => {
    assert.deepEqual(linkedIssues("See #1. Refs #2. Stacked on #3. Fixes other/repo#4. Prefixes #5. Fixes#6. Fixes # 7", REPO), []);
    assert.deepEqual(linkedIssues(null), []);
    assert.deepEqual(linkedIssues(""), []);
  });
});

describe("the guard", () => {
  it("passes a pull request that names no issue, having read only the pull request", async () => {
    const r = await run({ [pullPath(50)]: { body: { labels: labelled("area:dx"), body: "A change. See #9." } } });
    assert.equal(r.code, 0);
    assert.deepEqual(r.calls, [pullPath(50)]);
    assert.match(r.out, /#50 and the issues it names carry no parked/);
  });

  it("fails on the pull request's own label, read live and not from the event", async () => {
    // The event payload says no labels; GitHub now says parked.
    const r = await run({ [pullPath(50)]: { body: { labels: labelled(HOLD_LABEL), body: null } } });
    assert.equal(r.code, 1);
    assert.match(r.out, /::error title=On hold::On hold: #50 carries parked, the owner's hold\. Only the owner releases it, by removing the label; then re-run this job\./);
  });

  it("fails when an issue named with Fixes or Part of carries the label, and names every one that does", async () => {
    const answers = {
      [pullPath(50)]: { body: { labels: [], body: "Part of [#7035](https://github.com/frapplive/Frapp/issues/7035)\n\nFixes #8, and see #9." } },
      [issuePath(7035)]: { body: { state: "open", labels: labelled("bug", HOLD_LABEL) } },
      [issuePath(8)]: { body: { state: "open", labels: [HOLD_LABEL] } },
    };
    const r = await run(answers);
    assert.equal(r.code, 1);
    assert.deepEqual(r.calls, [pullPath(50), issuePath(7035), issuePath(8)]);
    assert.match(r.out, /On hold: #7035 and #8 carry parked, the owner's hold\./);
    assert.equal(holdMessage([7035]), "On hold: #7035 carries parked, the owner's hold. Only the owner releases it, by removing the label; then re-run this job. Nothing in the code needs fixing.");
  });

  it("passes once the label is gone", async () => {
    const r = await run({
      [pullPath(50)]: { body: { labels: [], body: "Part of #7035" } },
      [issuePath(7035)]: { body: { state: "open", labels: labelled("bug") } },
    });
    assert.equal(r.code, 0);
  });

  it("holds nothing for a closed issue, or for a number that does not exist, and says so", async () => {
    const r = await run({
      [pullPath(50)]: { body: { labels: [], body: "Fixes #7 and closes #999999" } },
      [issuePath(7)]: { body: { state: "closed", labels: labelled(HOLD_LABEL) } },
    });
    assert.equal(r.code, 0);
    assert.match(r.out, /#7 is closed; it holds nothing\./);
    assert.match(r.out, /#999999 is named in the body and does not exist; it holds nothing\./);
  });

  it("checks the queue's pull request in a merge queue run", async () => {
    const answers = {
      [pullPath(7198)]: { body: { labels: [], body: "Fixes #7000" } },
      [issuePath(7000)]: { body: { state: "open", labels: labelled(HOLD_LABEL) } },
    };
    const r = await run(answers, { eventName: "merge_group", ref: QUEUE_REF });
    assert.equal(r.code, 1);
    assert.match(r.out, /On hold: #7000 carries parked/);
    // With no payload to read, the ref alone still names it.
    const bare = await run(answers, { eventName: "merge_group", ref: QUEUE_REF, event: {} });
    assert.equal(bare.code, 1);
  });

  it("fails closed when it cannot tell which pull request the run is for", async () => {
    const r = await run({}, { eventName: "merge_group", ref: "refs/heads/main" });
    assert.equal(r.code, 1);
    assert.match(r.out, /Could not tell which pull request/);
    assert.deepEqual(r.calls, []);
  });

  it("retries a read GitHub fails, three times in all, then fails the job", async () => {
    const down = await run({ [pullPath(50)]: { status: 503, body: { message: "Unavailable" } } });
    assert.equal(down.code, 1);
    assert.equal(down.calls.length, 3);
    assert.match(down.out, /Hold guard could not check::Could not read pull request #50 \(HTTP 503: Unavailable\)\. Re-run this job\./);

    const recovers = await run({ [pullPath(50)]: (call) => (call < 3 ? { status: 0 } : { body: { labels: [], body: "" } }) });
    assert.equal(recovers.code, 0);
    assert.equal(recovers.calls.length, 3);
  });

  it("fails closed on a refused issue read, and on a pull request GitHub cannot find", async () => {
    const refused = await run({
      [pullPath(50)]: { body: { labels: [], body: "Fixes #7" } },
      [issuePath(7)]: { status: 403, body: { message: "Resource not accessible by integration" } },
    });
    assert.equal(refused.code, 1);
    assert.match(refused.out, /Could not read issue #7 \(HTTP 403: Resource not accessible by integration\)/);
    const missing = await run({});
    assert.equal(missing.code, 1);
    assert.match(missing.out, /Could not read pull request #50 \(not found\)/);
  });

  it("exits with the guard's answer when run as the step runs it", () => {
    // No pull request can be told from this ref, so it fails before any read: nothing here reaches the network.
    const failing = spawnSync(process.execPath, [new URL("../pr-hold-guard.mjs", import.meta.url).pathname], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: "merge_group", GITHUB_REF: "refs/heads/main", GITHUB_REPOSITORY: REPO, GITHUB_TOKEN: "t" },
    });
    assert.equal(failing.status, 1, failing.stdout + failing.stderr);
    assert.match(failing.stdout, /::error title=Hold guard could not check::Could not tell which pull request/);
    const push = spawnSync(process.execPath, [new URL("../pr-hold-guard.mjs", import.meta.url).pathname], { encoding: "utf8", env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: "push" } });
    assert.equal(push.status, 0, push.stdout + push.stderr);
  });

  it("checks nothing on a push", async () => {
    const r = await run({}, { eventName: "push", ref: "refs/heads/main" });
    assert.equal(r.code, 0);
    assert.deepEqual(r.calls, []);
  });

  it("answers the holds without printing, for a caller that only wants to know", async () => {
    const get = async (path) => (path === pullPath(50) ? { ok: true, status: 200, data: { labels: labelled(HOLD_LABEL), body: "Fixes #50" } } : { ok: false, status: 500, data: null });
    assert.deepEqual(await findHolds({ get, repo: REPO, pull: 50 }), { held: [50], notes: [] });
  });
});

describe("ci.yml runs the guard where it can refuse the queue", () => {
  const ci = join(WORKFLOW_DIR, "ci.yml");
  const job = workflowJobs(ci).find((candidate) => candidate.jobId === "ci-scripts-tests");
  const steps = workflowSteps(ci).filter((step) => step.jobId === "ci-scripts-tests");
  const guard = steps.find((step) => /node scripts\/ci\/pr-hold-guard\.mjs/.test(step.body));

  it("in a required job, on a pull request and in the merge queue only", () => {
    assert.ok(CI_CHECKS.includes("ci-scripts-tests"));
    assert.ok(guard, "ci-scripts-tests has no step running pr-hold-guard.mjs");
    assert.equal(guard.if, "github.event_name == 'pull_request' || github.event_name == 'merge_group'");
    assert.equal(guard.env.get("GITHUB_TOKEN"), "${{ github.token }}");
    // The job is skipped only on a push the queue already tested, never on a pull request or a queue run.
    assert.equal(job.if, "${{ needs.changes.outputs.queue_tested != 'true' }}");
  });

  it("before the tests, so a hold is the first thing the job says", () => {
    const names = steps.map((step) => step.name);
    assert.ok(names.indexOf("Checkout") < names.indexOf(guard.name));
    assert.ok(names.indexOf(guard.name) < names.indexOf("Run deploy-gate script tests"));
  });

  it("with a token that can read the pull request and its issues, and write nothing", () => {
    assert.deepEqual([...job.keys.get("permissions")], [
      ["contents", "read"],
      ["pull-requests", "read"],
      ["issues", "read"],
    ]);
  });

  it("is a file the step can run with no install", () => {
    const source = readFileSync(new URL("../pr-hold-guard.mjs", import.meta.url), "utf8");
    const specifiers = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    assert.ok(specifiers.length > 0);
    for (const specifier of specifiers) assert.match(specifier, /^(node:|\.\/lib\/)/);
  });
});
