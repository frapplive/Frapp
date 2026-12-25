import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import {
  ALERT,
  DEPLOY_JOB_NAME,
  HELD_MARKER,
  REQUIRED_ENV,
  WORKFLOW_FILE,
  buildAlertCommentBody,
  deployNeverStarted,
  failedStepsMarker,
  main,
  readFailedSteps,
  readFailedStepsMarker,
  runDeployAlert,
} from "../deploy-alert.mjs";
import { ALERT_ASSIGNEE, ALERT_LOOKUP_LABEL } from "../lib/alert-issue.mjs";
import { stepsRunning } from "./helpers/workflow-yaml.mjs";

/** `toJSON(needs)` for deploy-production.yml's `deploy-outcome` job. */
const needs = (result) => ({
  validate: { result: "success", outputs: { sha: "4de96af" } },
  deploy: { result, outputs: {} },
  release: { result: result === "success" ? "success" : "skipped", outputs: {} },
});

/** An issue as the issues API lists it. */
const alertIssue = (number, title, state = "open") => ({ number, title, state });
const OPEN_ALERT = alertIssue(900, ALERT.title);

/**
 * Minimal GitHub API stub. Every issues lookup answers with `issues` (the
 * library filters them by exact title). `failGet` makes them answer 502; `failClose` refuses every
 * PATCH. Records every call for assertions.
 */
function makeFetchStub({ issues = [], failCreate = false, failGet = false, failClose = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const method = options.method ?? "GET";
    const path = url.replace("https://api.github.com", "");
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ method, path, body });

    if (method === "GET" && path.startsWith("/repos/o/r/issues?")) {
      if (failGet) return jsonResponse(502, { message: "bad gateway" });
      return jsonResponse(200, issues);
    }
    if (method === "POST" && path === "/repos/o/r/issues") {
      if (failCreate) return jsonResponse(422, { message: "boom" });
      return jsonResponse(201, { number: 901 });
    }
    if (method === "POST" && /\/issues\/\d+\/comments$/.test(path)) {
      return jsonResponse(201, { id: 1 });
    }
    if (method === "PATCH" && /\/issues\/\d+$/.test(path)) {
      const number = Number(path.split("/").pop());
      if (failClose) return jsonResponse(500, { message: "boom" });
      return jsonResponse(200, { number });
    }
    return jsonResponse(404, { message: "unexpected route" });
  };
  return { fetchImpl, calls };
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

const silentLogger = { log: () => {} };

function capturingLogger() {
  const lines = [];
  return { logger: { log: (line) => lines.push(line) }, lines };
}

/** The arguments every runDeployAlert call below shares. */
const RUN = {
  token: "t",
  repo: "o/r",
  runUrl: "https://example.test/run/1",
  headBranch: "main",
  headSha: "4de96af",
};

/** One run's result, with what it logged, wrote and asked GitHub for. */
async function report(result, { stub = {}, fetchImpl, ...overrides } = {}) {
  const github = makeFetchStub(stub);
  const { logger, lines } = capturingLogger();
  let summary = "";
  const answer = await runDeployAlert({
    ...RUN,
    needs: needs(result),
    fetchImpl: fetchImpl ?? github.fetchImpl,
    writeSummary: (text) => (summary = text),
    logger,
    ...overrides,
  });
  return { ...answer, calls: github.calls, lines, summary };
}
const commentOn = (calls, number) => calls.find((c) => c.path === `/repos/o/r/issues/${number}/comments`)?.body.body;

test("the alert's title and labels are pinned", () => {
  // The title is the lookup key: renaming it orphans whatever issue is open.
  assert.equal(ALERT.title, "Deploy production failed — production may be partly deployed");
  assert.deepEqual(ALERT.labels, [ALERT_LOOKUP_LABEL, "area:ci", "P1"]);
});

// ── A failed deploy ─────────────────────────────────────────────────────────

test("a failed deploy annotates an error, writes the summary and files the issue", async () => {
  const { outcome, alert, calls, lines, summary } = await report("failure");
  assert.equal(outcome, "failed");
  assert.deepEqual(alert, { action: "created", issueNumber: 901 });
  assert.match(summary, /FAILED — not confirmed deployed/);
  assert.match(summary, /\| Deploy job \| failure \|/);
  assert.match(summary, /4de96af/);
  assert.ok(lines.some((line) => line.startsWith("::error::Deploy production FAILED on `main`")));

  const { body } = calls.find((c) => c.method === "POST" && c.path === "/repos/o/r/issues");
  assert.equal(body.title, ALERT.title);
  assert.deepEqual(body.labels, ALERT.labels);
  assert.deepEqual(body.assignees, [ALERT_ASSIGNEE]);
  assert.ok(body.body.includes(WORKFLOW_FILE));
  // It tells the reader where recovery is, and not to claim it as backlog work.
  assert.match(body.body, /frapp-internal\/alerts\/deploy-alerts\.mdx/);
  assert.match(body.body, /frapp-internal\/database\/when-to-roll-back\.mdx/);
  assert.match(body.body, /Do not claim this issue/);
});

test("anything but success is a failure, a job that is missing or skipped included", async () => {
  for (const result of ["failure", "cancelled", "timed_out", "abandoned", "skipped", undefined]) {
    assert.equal((await report(result)).outcome, "failed", String(result));
  }
  assert.equal((await report("x", { needs: {} })).outcome, "failed", "no deploy job at all");
});

test("a second failure comments on the open issue, and a later one reopens a closed one", async () => {
  const second = await report("failure", { stub: { issues: [OPEN_ALERT] } });
  assert.deepEqual(second.alert, { action: "commented", issueNumber: 900 });
  assert.match(commentOn(second.calls, 900), /^\*\*Deploy production failed again\.\*\*/);
  assert.ok(!second.calls.some((c) => c.method === "PATCH" || c.path === "/repos/o/r/issues"));

  const again = await report("failure", { stub: { issues: [alertIssue(900, ALERT.title, "closed")] } });
  assert.deepEqual(again.alert, { action: "reopened", issueNumber: 900 });
  assert.match(commentOn(again.calls, 900), /^\*\*Deploy production is failing again\*\* — reopening\./);
});

test("an alert that can't be written says the failure is unnotified, and never throws", async () => {
  const refused = await report("failure", { stub: { failCreate: true } });
  const down = await report("failure", {
    fetchImpl: async () => {
      throw new Error("ECONNRESET");
    },
  });
  for (const { outcome, alert, lines, summary } of [refused, down]) {
    assert.equal(outcome, "failed");
    assert.equal(alert.action, "failed");
    assert.ok(lines.some((line) => /::error::.*currently unnotified/.test(line)));
    assert.match(summary, /FAILED/, "the summary survives the alert half being down");
  }
});

// ── A successful deploy ─────────────────────────────────────────────────────

test("a successful deploy closes every open copy of the alert, and nothing else", async () => {
  const issues = [OPEN_ALERT, alertIssue(902, ALERT.title), alertIssue(903, "Another alert"), alertIssue(904, ALERT.title, "closed")];
  const { outcome, alert, calls, summary } = await report("success", { stub: { issues } });
  assert.equal(outcome, "deployed");
  assert.deepEqual(alert, { action: "closed", closed: [900, 902] });
  assert.match(summary, /DEPLOYED/);
  assert.deepEqual(
    calls.filter((c) => c.method === "PATCH").map((c) => [c.path, c.body]),
    [900, 902].map((number) => [`/repos/o/r/issues/${number}`, { state: "closed", state_reason: "completed" }]),
  );
  assert.match(commentOn(calls, 900), /^\*\*Deploy production recovered\.\*\* Closing\./);
});

test("a successful deploy with nothing open writes nothing", async () => {
  const { alert, calls } = await report("success");
  assert.deepEqual(alert, { action: "none", closed: [] });
  assert.ok(calls.every((c) => c.method === "GET"));
});

test("an unread lookup is never reported as an open alert, and a failed close is", async () => {
  const unread = await report("success", { stub: { failGet: true } });
  assert.deepEqual(unread.alert, { action: "unread", closed: [] });
  assert.ok(unread.lines.some((line) => /::warning::.*could not be read/.test(line)));
  assert.ok(!unread.lines.some((line) => /still open/.test(line)));

  const stuck = await report("success", { stub: { issues: [OPEN_ALERT], failClose: true } });
  assert.equal(stuck.alert.action, "failed");
  assert.ok(stuck.lines.some((line) => /::warning::.*could not be closed/.test(line)));
});

// ── The step that runs it ───────────────────────────────────────────────────

test("one step runs the script, and supplies what main() requires", () => {
  const sites = stepsRunning("scripts/ci/deploy-alert.mjs");
  assert.deepEqual(sites.map((site) => site.workflowFile), ["deploy-production.yml"]);
  // `requireEnv` treats an empty value as missing.
  for (const name of REQUIRED_ENV) assert.ok(sites[0].env.get(name), `the step runs without ${name}`);
});

test("main() requires nothing from its environment that REQUIRED_ENV doesn't list", () => {
  const source = readFileSync(fileURLToPath(new URL("../deploy-alert.mjs", import.meta.url)), "utf8");
  const reads = [...source.matchAll(/\brequireEnv\(([^)]*)\)/g)].map((m) => m[1]);
  assert.deepEqual(reads.sort(), ['"GITHUB_REPOSITORY"', "name"]);
});

// ── A deploy job that never started (#2805) ─────────────────────────────────
// The environment's branch rule and a pending run replaced in the queue fail or
// cancel `deploy` with nothing run. That changed nothing, so it must not open a
// P1; everything else that fails still must. This attempt's jobs decide, not an
// output of the called job (a failed call may not carry it back).

const JOBS_PATH = "/repos/o/r/actions/runs/77/attempts/2/jobs?per_page=100";
const ranSteps = [{ name: "Set up job", status: "completed", conclusion: "success" }];
/** The deploy job as attempt 2 lists it. */
const deployJob = (fields = {}) => ({ name: `${DEPLOY_JOB_NAME} / deploy`, run_attempt: 2, ...fields });

/** makeFetchStub, plus attempt 2's jobs. `jobs === null` answers 403. */
function withJobs(jobs, base = makeFetchStub({ issues: [] })) {
  const fetchImpl = async (url, options = {}) => {
    if (url.endsWith(JOBS_PATH)) {
      base.calls.push({ method: "GET", path: JOBS_PATH, body: null });
      return jobs === null ? jsonResponse(403, { message: "Resource not accessible" }) : jsonResponse(200, { jobs });
    }
    return base.fetchImpl(url, options);
  };
  return { fetchImpl, calls: base.calls };
}

test("deployNeverStarted reads this attempt's deploy job, and says when it can't", async () => {
  const read = (jobs, overrides = {}) =>
    deployNeverStarted({
      token: "t",
      repo: "o/r",
      runId: "77",
      runAttempt: "2",
      fetchImpl: withJobs(jobs).fetchImpl,
      ...overrides,
    });
  const validate = { name: "Validate the SHA", run_attempt: 1, steps: ranSteps };
  // The expanded call's name, with no steps: it ran nothing.
  assert.equal(await read([validate, deployJob({ conclusion: "failure" })]), true);
  assert.equal(await read([validate, deployJob({ steps: [] })]), true);
  assert.equal(await read([validate, deployJob({ name: DEPLOY_JOB_NAME, conclusion: "cancelled" })]), true, "the unexpanded name too");
  assert.equal(await read([validate, deployJob({ steps: ranSteps })]), false);
  // Every job by that name must be step-less: one that ran is enough to raise.
  assert.equal(await read([deployJob({ name: DEPLOY_JOB_NAME }), deployJob({ steps: ranSteps })]), false);
  // Carried over from attempt 1 (only a later job re-run): not this attempt's verdict.
  assert.equal(await read([deployJob({ run_attempt: 1 })]), null);
  assert.equal(await read([validate]), null, "no deploy job is not a verdict");
  assert.equal(await read(null), null, "an unreadable list is not a verdict");
  assert.equal(await read([], { runAttempt: "" }), null, "no attempt, no read");
  assert.equal(await read([], { runId: "" }), null, "no run id, no read");
});

const attempt2 = { runId: "77", runAttempt: "2" };

test("a deploy job that never started neither raises nor closes the alert", async () => {
  const stub = withJobs([deployJob({ conclusion: "failure" })]);
  const { outcome, alert, summary } = await report("failure", { ...attempt2, fetchImpl: stub.fetchImpl });
  assert.equal(outcome, "not-started");
  assert.deepEqual(alert, { action: "none" });
  assert.deepEqual(stub.calls.map((c) => c.path), [JOBS_PATH], "no issue read or written");
  assert.match(summary, /NOT STARTED — the deploy job ran no step/);
  assert.doesNotMatch(summary, /FAILED/);
});

test("a failed deploy still raises when its job ran, or when that can't be read", async () => {
  for (const jobs of [[deployJob({ steps: ranSteps })], [], null]) {
    const { outcome, alert } = await report("failure", { ...attempt2, fetchImpl: withJobs(jobs).fetchImpl });
    assert.equal(outcome, "failed", JSON.stringify(jobs));
    assert.equal(alert.action, "created", JSON.stringify(jobs));
  }
});

test("a skipped deploy job raises: it lists no steps, but GitHub didn't fail to start it", async () => {
  const { outcome, alert } = await report("skipped", { ...attempt2, fetchImpl: withJobs([deployJob({ conclusion: "skipped" })]).fetchImpl });
  assert.equal(outcome, "failed");
  assert.equal(alert.action, "created");
});

// The CLI wiring: RUN_ATTEMPT reaches the check, and the outcome reaches the
// later summary step through GITHUB_OUTPUT.
test("main reads RUN_ATTEMPT and writes the outcome for the summary step", async () => {
  const dir = mkdtempSync(join(tmpdir(), "deploy-alert-"));
  const saved = { ...process.env };
  const runMain = async (env) => {
    const output = join(dir, `out-${Object.keys(env).length}-${env.RUN_ATTEMPT ?? "none"}`);
    writeFileSync(output, "");
    for (const key of ["RUN_ATTEMPT", "RUN_ID"]) delete process.env[key];
    Object.assign(process.env, {
      GITHUB_TOKEN: "t",
      GITHUB_REPOSITORY: "o/r",
      DEPLOY_NEEDS: JSON.stringify(needs("failure")),
      RUN_URL: "https://example.test/run/77",
      HEAD_BRANCH: "main",
      HEAD_SHA: "4de96af",
      GITHUB_OUTPUT: output,
      ...env,
    });
    await main({ fetchImpl: withJobs([deployJob()]).fetchImpl, writeSummary: () => {}, logger: silentLogger });
    return readFileSync(output, "utf8");
  };
  try {
    assert.equal(await runMain({ RUN_ID: "77", RUN_ATTEMPT: "2" }), "outcome=not-started\n");
    assert.equal(await runMain({ RUN_ID: "77" }), "outcome=failed\n", "without RUN_ATTEMPT it can't tell, so it raises");
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── Repeat failures hold the alert open (#6734) ─────────────────────────────

const NOW = new Date("2026-12-03T22:00:00Z");
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 3600 * 1000).toISOString();
const BASE_PULL = "Build the API image";

/** makeFetchStub, plus issue 900's comments (`comments === null` answers 502). */
function withComments(comments, base = makeFetchStub({ issues: [{ ...OPEN_ALERT, created_at: hoursAgo(400), body: "old" }] })) {
  const fetchImpl = async (url, options = {}) => {
    const path = url.replace("https://api.github.com", "");
    if ((options.method ?? "GET") === "GET" && path.startsWith("/repos/o/r/issues/900/comments?")) {
      base.calls.push({ method: "GET", path, body: null });
      return comments === null ? jsonResponse(502, { message: "bad gateway" }) : jsonResponse(200, comments);
    }
    return base.fetchImpl(url, options);
  };
  return { fetchImpl, calls: base.calls };
}

const failureComment = (steps, hours) => ({ created_at: hoursAgo(hours), body: `**failed**\n${failedStepsMarker(steps)}` });
const succeed = (fetchImpl, logger = silentLogger) =>
  runDeployAlert({
    ...RUN,
    needs: needs("success"),
    fetchImpl,
    writeSummary: () => {},
    logger,
    now: () => NOW,
  });
const closedNumbers = (calls) =>
  calls.filter((c) => c.method === "PATCH" && c.body?.state === "closed").map((c) => Number(c.path.split("/").pop()));

test("the failed-steps marker round-trips, and a failure with no failed step records none", () => {
  assert.deepEqual(readFailedStepsMarker(`x\n${failedStepsMarker([BASE_PULL])}\ny`), [BASE_PULL]);
  assert.equal(failedStepsMarker(null), "");
  assert.equal(failedStepsMarker([]), "");
  assert.deepEqual(readFailedStepsMarker(failedStepsMarker(["a --> b"])), ["a --> b"]);
  assert.deepEqual(readFailedStepsMarker("no marker"), []);
  const comment = buildAlertCommentBody({
    headline: "h",
    headBranch: "main",
    headSha: "abc",
    runUrl: "u",
    reopened: true,
    failedSteps: [BASE_PULL],
  });
  assert.match(comment, /- Failed step: `Build the API image`/);
  assert.deepEqual(readFailedStepsMarker(comment), [BASE_PULL]);
});

test("readFailedSteps names the failed steps of this attempt's failed jobs", async () => {
  const jobs = [
    { name: `${DEPLOY_JOB_NAME} / deploy`, run_attempt: 2, conclusion: "failure", steps: [
      { name: "Set up job", conclusion: "success" },
      { name: BASE_PULL, conclusion: "failure" },
    ] },
    { name: `${DEPLOY_JOB_NAME} / deploy`, run_attempt: 1, conclusion: "failure", steps: [{ name: "Old", conclusion: "failure" }] },
    { name: "other", run_attempt: 2, conclusion: "success", steps: [{ name: "Fine", conclusion: "failure" }] },
  ];
  const read = (j) => readFailedSteps({ token: "t", repo: "o/r", runId: "77", runAttempt: "2", fetchImpl: withJobs(j).fetchImpl });
  assert.deepEqual(await read(jobs), [BASE_PULL]);
  assert.equal(await read(null), null);
  assert.equal(await readFailedSteps({ token: "t", repo: "o/r", runId: "", runAttempt: "2", fetchImpl: withJobs(jobs).fetchImpl }), null);
});

test("a step that failed twice in 7 days holds the alert open after a recovery", async () => {
  const { fetchImpl, calls } = withComments([failureComment([BASE_PULL], 50), failureComment([BASE_PULL], 2)]);
  const { logger, lines } = capturingLogger();
  const result = await succeed(fetchImpl, logger);

  assert.equal(result.alert.action, "held");
  assert.equal(result.alert.issueNumber, 900);
  assert.deepEqual(closedNumbers(calls), []);
  const posted = calls.filter((c) => c.method === "POST" && c.path === "/repos/o/r/issues/900/comments");
  assert.equal(posted.length, 1);
  assert.ok(posted[0].body.body.startsWith(HELD_MARKER));
  assert.match(posted[0].body.body, /`Build the API image` failed 2 times/);
  assert.match(lines.find((line) => /::warning::/.test(line)), /#900 stays open/);
});

test("a held alert gains no second comment from the next green run", async () => {
  const { fetchImpl, calls } = withComments([
    failureComment([BASE_PULL], 50),
    failureComment([BASE_PULL], 2),
    { created_at: hoursAgo(1), body: `${HELD_MARKER}\nheld` },
  ]);
  const result = await succeed(fetchImpl);
  assert.equal(result.alert.action, "held");
  assert.equal(calls.filter((c) => c.method === "POST").length, 0);
  assert.deepEqual(closedNumbers(calls), []);
});

test("one failure, different steps, or repeats older than the window close the alert as before", async () => {
  for (const comments of [
    [failureComment([BASE_PULL], 2)],
    [failureComment([BASE_PULL], 30), failureComment(["Upload web + landing to Vercel"], 2)],
    [failureComment([BASE_PULL], 200), failureComment([BASE_PULL], 2)],
  ]) {
    const { fetchImpl, calls } = withComments(comments);
    const result = await succeed(fetchImpl);
    assert.equal(result.alert.action, "closed");
    assert.deepEqual(closedNumbers(calls), [900]);
  }
});

test("the issue body counts when the alert was opened inside the window", async () => {
  const base = makeFetchStub({
    issues: [{ ...OPEN_ALERT, created_at: hoursAgo(30), body: `first\n${failedStepsMarker([BASE_PULL])}` }],
  });
  const { fetchImpl, calls } = withComments([failureComment([BASE_PULL], 2)], base);
  assert.equal((await succeed(fetchImpl)).alert.action, "held");
  assert.deepEqual(closedNumbers(calls), []);
});

test("an unreadable history closes the alert rather than holding it on a guess", async () => {
  const { fetchImpl, calls } = withComments(null);
  assert.equal((await succeed(fetchImpl)).alert.action, "closed");
  assert.deepEqual(closedNumbers(calls), [900]);
});

test("a raise records the failed step it read in the comment and in a new issue's body", async () => {
  const jobs = [{ name: `${DEPLOY_JOB_NAME} / deploy`, run_attempt: 2, conclusion: "failure", steps: [{ name: BASE_PULL, conclusion: "failure" }] }];
  for (const issues of [[OPEN_ALERT], []]) {
    const { fetchImpl, calls } = withJobs(jobs, makeFetchStub({ issues }));
    await runDeployAlert({
      ...RUN,
      runId: "77",
      runAttempt: "2",
      needs: needs("failure"),
      fetchImpl,
      writeSummary: () => {},
      logger: silentLogger,
    });
    const written = calls.find((c) => c.method === "POST").body.body;
    assert.deepEqual(readFailedStepsMarker(written), [BASE_PULL], issues.length ? "comment" : "new issue body");
    assert.match(written, /- Failed step: `Build the API image`/);
  }
});

test("a cancelled deploy records no failed step, so it never counts toward a hold", async () => {
  const cancelled = [{ name: `${DEPLOY_JOB_NAME} / deploy`, run_attempt: 2, conclusion: "cancelled", steps: ranSteps }];
  assert.equal(
    await readFailedSteps({ token: "t", repo: "o/r", runId: "77", runAttempt: "2", fetchImpl: withJobs(cancelled).fetchImpl }),
    null,
  );
  const { fetchImpl, calls } = withJobs(cancelled, makeFetchStub({ issues: [OPEN_ALERT] }));
  await runDeployAlert({
    ...RUN,
    runId: "77",
    runAttempt: "2",
    needs: needs("cancelled"),
    fetchImpl,
    writeSummary: () => {},
    logger: silentLogger,
  });
  const written = calls.find((c) => c.method === "POST").body.body;
  assert.deepEqual(readFailedStepsMarker(written), []);
  assert.doesNotMatch(written, /deploy-alert:failed-steps/);
});

test("a marker in a body opened before the window doesn't count", async () => {
  const base = makeFetchStub({
    issues: [{ ...OPEN_ALERT, created_at: hoursAgo(400), body: `first\n${failedStepsMarker([BASE_PULL])}` }],
  });
  const { fetchImpl, calls } = withComments([failureComment([BASE_PULL], 2)], base);
  assert.equal((await succeed(fetchImpl)).alert.action, "closed");
  assert.deepEqual(closedNumbers(calls), [900]);
});

test("a held alert closes its duplicates, counting failures across both", async () => {
  const dup = { ...alertIssue(950, ALERT.title), created_at: hoursAgo(300), body: "dup" };
  const base = makeFetchStub({ issues: [{ ...OPEN_ALERT, created_at: hoursAgo(400), body: "old" }, dup] });
  const fetchImpl = async (url, options = {}) => {
    const path = url.replace("https://api.github.com", "");
    if ((options.method ?? "GET") === "GET" && /\/issues\/(900|950)\/comments\?/.test(path)) {
      base.calls.push({ method: "GET", path, body: null });
      return jsonResponse(200, [failureComment([BASE_PULL], path.includes("/900/") ? 2 : 50)]);
    }
    return base.fetchImpl(url, options);
  };
  const result = await succeed(fetchImpl);
  assert.equal(result.alert.action, "held");
  assert.equal(result.alert.issueNumber, 900);
  assert.deepEqual(closedNumbers(base.calls), [950]);
});
