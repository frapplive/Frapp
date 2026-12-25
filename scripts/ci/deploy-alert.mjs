#!/usr/bin/env node
// Reports how Deploy production's `deploy` job ended, from the workflow's
// `deploy-outcome` job.
//
// A deploy is dispatched, by a person or after a merge, so its failure lands on
// no commit and no pull request, and GitHub emails at most whoever started it.
// `Deploy API` once failed 44 of 44 runs over 71 days with nobody noticing
// (#763). So this script:
//
//   * writes a step summary and an annotation that say plainly how it ended;
//   * on failure, creates, reopens or comments on ONE tracking issue. An issue
//     per failure would be spam, and spam is how alerting gets muted;
//   * on a later successful deploy, closes that issue, so an open one means the
//     deploy path is broken now. One step failing `HOLD.threshold` times in
//     `HOLD.windowDays` days keeps it open: a step that keeps failing is broken
//     even between its failures (Paul, 2026-12-03, #6734). Every merge deploys,
//     so without that a flaky step would close its own alert minutes later.
//
// Which runs reach it is the step's `if:` in the workflow: never a dry run or a
// cancelled one, nor a green `migrations-only` run, which shipped no code and so
// can't close the alert. A mistyped or red-CI SHA fails `validate`, which costs
// nothing and skips this job. The tag (`release`) isn't watched here:
// `production-release-pin.yml` raises its own P1 when the hosts are left untagged.
//
// Env: GITHUB_TOKEN (issues: write, and actions: read for this attempt's jobs),
// GITHUB_REPOSITORY, DEPLOY_NEEDS (`toJSON(needs)`), RUN_URL, RUN_ID and
// RUN_ATTEMPT (without them a failure records no failed step, and a deploy that
// never started raises), HEAD_BRANCH, HEAD_SHA.
//
// Writes `outcome=failed|deployed|not-started` to GITHUB_OUTPUT for the summary
// step. Exits 0 on every handled outcome: the deploy job is already red. Exits 1
// only on unexpected errors.

import { appendFileSync } from "node:fs";

import {
  ALERT_LOOKUP_LABEL,
  defineAlert,
  findAlertIssuesDetailed,
  markerLine,
  raiseAlert,
  resolveAlert,
} from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { DEPLOY_ALERTS, ROLLBACK_PLAYBOOK } from "./lib/ops-docs.mjs";

export const WORKFLOW_LABEL = "Deploy production";
export const WORKFLOW_FILE = ".github/workflows/deploy-production.yml";

/**
 * The deploy job's display name in the caller. The jobs API lists it as this,
 * then ` / deploy` once the call to `_deploy.yml` expands.
 */
export const DEPLOY_JOB_NAME = "Migrate, then ship Render + Vercel";

/** ⚠️ The title is the lookup key: renaming it orphans an open issue. */
export const ALERT = defineAlert({
  title: "Deploy production failed — production may be partly deployed",
  labels: ["area:ci", "P1"],
});

/** One step failing this often keeps the alert open after a recovery (#6734). */
export const HOLD = Object.freeze({ windowDays: 7, threshold: 2 });

const CLOSES_ON =
  "a later real `full` Deploy production run ships successfully, " +
  `and no step has failed twice in the last ${HOLD.windowDays} days`;

const BADGES = {
  // "Not confirmed", not "nothing was deployed": the API can go live and a
  // later step in the same job fail.
  failed: "❌ **FAILED — not confirmed deployed**",
  deployed: "✅ **DEPLOYED**",
  "not-started": "⏭️ **NOT STARTED — the deploy job ran no step; production is unchanged**",
};

/** One line for the annotation, the summary and the issue. `result` is the deploy job's. */
export function buildHeadline({ outcome, result, headBranch }) {
  const ref = headBranch ? `\`${headBranch}\`` : "this ref";
  if (outcome === "deployed") return `${WORKFLOW_LABEL} succeeded on ${ref}.`;
  if (outcome === "not-started") {
    return `${WORKFLOW_LABEL} on ${ref} never started its deploy job, so nothing ran and production is unchanged. It neither raises nor closes the alert.`;
  }
  return `${WORKFLOW_LABEL} FAILED on ${ref}: its deploy job ended \`${result}\`. Nothing is confirmed deployed by this run; its log says which step failed.`;
}

export function buildRunSummary({ outcome, result, headBranch, headSha, runUrl }) {
  const lines = [
    `## ${WORKFLOW_LABEL} outcome`,
    "",
    BADGES[outcome],
    "",
    buildHeadline({ outcome, result, headBranch }),
    "",
    "| | |",
    "| --- | --- |",
    `| Ref | \`${headBranch || "unknown"}\` |`,
    `| Commit | \`${headSha || "unknown"}\` |`,
    `| Deploy job | ${result} |`,
  ];
  if (runUrl) lines.push("", `- Run: ${runUrl}`);
  return lines.join("\n");
}

// ── Repeat failures (#6734) ─────────────────────────────────────────────────
// Every raise records the steps that failed in a hidden marker line, so a
// later successful run can count, from the alert issue alone, how often each
// step failed recently. A step that failed `threshold` times inside
// `windowDays` holds the alert open (`findRepeatHold`). The marker is an HTML
// comment, so GitHub renders nothing for it.

export const FAILED_STEPS_MARKER = "<!-- deploy-alert:failed-steps ";
export const HELD_MARKER = "<!-- deploy-alert:held -->";

/** The visible "Failed steps" line, or "" when unknown. */
function failedStepsLine(failedSteps) {
  if (!failedSteps?.length) return "";
  return `- Failed ${failedSteps.length === 1 ? "step" : "steps"}: ${failedSteps.map((name) => `\`${name}\``).join(", ")}`;
}

/**
 * The hidden marker line, or "" when no failed step is known. A failure with
 * no failed step (a cancelled or timed-out job, a deploy job that never ran,
 * an unreadable jobs list) records nothing, so it never counts toward a hold:
 * only a named step failing again is a repeat.
 */
export function failedStepsMarker(failedSteps) {
  if (!failedSteps?.length) return "";
  // `-->` inside a name would end the comment early; no step is named that.
  return `${FAILED_STEPS_MARKER}${JSON.stringify(failedSteps).replaceAll("-->", "--\\u003e")} -->`;
}

/** The names a marker line records, or [] for a body without one. */
export function readFailedStepsMarker(body) {
  const line = markerLine(body, FAILED_STEPS_MARKER);
  if (!line) return [];
  try {
    const names = JSON.parse(line.slice(FAILED_STEPS_MARKER.length).replace(/\s*-->$/, ""));
    return Array.isArray(names) ? names.filter((name) => typeof name === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The names of the steps that failed in this attempt's failed jobs, or null
 * when they can't be read (`actions: read`). Read for THIS attempt, like
 * `deployNeverStarted`: a re-run keeps the run id.
 */
export async function readFailedSteps({ token, repo, runId, runAttempt, fetchImpl = fetch }) {
  if (!runId || !runAttempt) return null;
  const res = await ghRequest({
    token,
    fetchImpl,
    path: `/repos/${repo}/actions/runs/${runId}/attempts/${runAttempt}/jobs?per_page=100`,
  });
  if (!res.ok || !Array.isArray(res.data?.jobs)) return null;
  const names = res.data.jobs
    .filter((job) => job?.conclusion === "failure" && String(job?.run_attempt) === String(runAttempt))
    .flatMap((job) => (Array.isArray(job.steps) ? job.steps : []))
    .filter((step) => step?.conclusion === "failure" && typeof step?.name === "string")
    .map((step) => step.name);
  return names.length ? [...new Set(names)] : null;
}

/**
 * Adds how often each recorded step failed on `issue` since `since` to
 * `counts`: its own body when it was opened inside the window, and its
 * comments. Returns whether its newest comment is a hold, or null when the
 * comments can't be read.
 */
async function countRecentFailures({ token, repo, fetchImpl, issue, since, counts }) {
  const add = (body) => {
    for (const name of new Set(readFailedStepsMarker(body))) counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  if (issue.created_at && Date.parse(issue.created_at) >= since.getTime()) add(issue.body);
  let lastComment = null;
  // `since` filters on updated_at, so the created_at check below still runs.
  for (let page = 1; page <= 10; page += 1) {
    const res = await ghRequest({
      token,
      fetchImpl,
      path: `/repos/${repo}/issues/${issue.number}/comments?since=${since.toISOString()}&per_page=100&page=${page}`,
    });
    if (!res.ok || !Array.isArray(res.data)) return null;
    for (const comment of res.data) {
      lastComment = comment;
      if (Date.parse(comment.created_at) >= since.getTime()) add(comment.body);
    }
    if (res.data.length < 100) break;
  }
  return { lastCommentHeld: typeof lastComment?.body === "string" && lastComment.body.startsWith(HELD_MARKER) };
}

/**
 * Whether a successful run must leave the open alert open, because
 * one step failed `HOLD.threshold` or more times in the last `HOLD.windowDays` (#6734).
 *
 * Returns { lookup, hold }. `lookup` is the alert's `findAlertIssuesDetailed`
 * read, for `resolveAlert` to reuse. `hold` is null (no open alert, nothing repeated, or a history that couldn't be read: an unread
 * history closes as it always did rather than holding on a guess), or
 * { issue, repeats, lastCommentHeld, duplicates }. Failures are counted across
 * every open issue under the title, so a duplicate filed during a lookup blip
 * doesn't split a repeat in two; the newest open issue is the one held, and
 * `duplicates` are the rest, for the caller to close.
 */
export async function findRepeatHold({ token, repo, fetchImpl, now = new Date() }) {
  const lookup = await findAlertIssuesDetailed({ token, repo, fetchImpl, alert: ALERT });
  // Newest first (the lookup pins sort=created&direction=desc).
  const open = lookup.lookupOk ? lookup.issues.filter((issue) => issue.state === "open") : [];
  if (open.length === 0) return { lookup, hold: null };
  const since = new Date(now.getTime() - HOLD.windowDays * 24 * 60 * 60 * 1000);
  const counts = new Map();
  let lastCommentHeld = false;
  for (const [index, issue] of open.entries()) {
    const read = await countRecentFailures({ token, repo, fetchImpl, issue, since, counts });
    if (!read) return { lookup, hold: null };
    if (index === 0) lastCommentHeld = read.lastCommentHeld;
  }
  const repeats = [...counts]
    .filter(([, count]) => count >= HOLD.threshold)
    .map(([step, count]) => ({ step, count }));
  if (repeats.length === 0) return { lookup, hold: null };
  return { lookup, hold: { issue: open[0], repeats, lastCommentHeld, duplicates: open.slice(1) } };
}

/** Body for the comment that holds an alert open after a recovery (#6734). */
export function buildHeldCommentBody({ repeats, headSha, runUrl }) {
  const which = repeats.map(({ step, count }) => `\`${step}\` failed ${count} times`).join(", ");
  const lines = [
    HELD_MARKER,
    `**${WORKFLOW_LABEL} recovered, but this stays open.** In the last ${HOLD.windowDays} days, ${which}.`,
    "",
    "A step that keeps failing is a defect, not bad luck: the next merge deploys again and hides it.",
    "",
    `This issue closes itself on the first successful run after no step has failed ${HOLD.threshold} times in`,
    `${HOLD.windowDays} days. Fixing the step is what gets it there.`,
    "",
    `- Commit: \`${headSha || "unknown"}\``,
  ];
  if (runUrl) lines.push(`- Run: ${runUrl}`);
  lines.push("", "_Posted automatically by `scripts/ci/deploy-alert.mjs`._");
  return lines.join("\n");
}

/** The lines every failure report shares: what failed, where, and the hidden marker. */
function failureLines({ headBranch, headSha, runUrl, failedSteps }) {
  return [
    failedStepsLine(failedSteps),
    `- Ref: \`${headBranch || "unknown"}\``,
    `- Commit: \`${headSha || "unknown"}\``,
    runUrl ? `- Run: ${runUrl}` : "",
    failedStepsMarker(failedSteps),
  ].filter(Boolean);
}

/** Body for the alert issue when it is first created. */
export function buildAlertIssueBody({ headline, ...failure }) {
  return [
    `## ${WORKFLOW_LABEL} is failing`,
    "",
    headline,
    "",
    "This issue is **opened and closed automatically** by the `deploy-outcome` job in",
    `\`${WORKFLOW_FILE}\` (\`scripts/ci/deploy-alert.mjs\`). It closes itself when ${CLOSES_ON}.`,
    "",
    `Do not claim this issue as backlog work: it carries \`${ALERT_LOOKUP_LABEL}\` and tracks live state,`,
    "not a unit of work. Fix the underlying failure and it resolves on its own.",
    "",
    "### Latest failure",
    "",
    ...failureLines(failure),
    "",
    "### What to do",
    "",
    "A failed deploy can leave production half-shipped: a migrated database under the previous API, or",
    "a new API under the previous frontends. The run log names the step that failed, and what each step",
    `leaves behind is in \`${DEPLOY_ALERTS}\`. Recovery: \`${ROLLBACK_PLAYBOOK}\`.`,
  ].join("\n");
}

/** Body for the comment appended to an already-open (or reopened) alert. */
export function buildAlertCommentBody({ headline, reopened, ...failure }) {
  return [
    reopened ? `**${WORKFLOW_LABEL} is failing again** — reopening.` : `**${WORKFLOW_LABEL} failed again.**`,
    "",
    headline,
    "",
    ...failureLines(failure),
    "",
    `_Posted automatically by \`scripts/ci/deploy-alert.mjs\`. This issue closes itself when ${CLOSES_ON}._`,
  ].join("\n");
}

/** Body for the comment posted when a deploy succeeds and the alert resolves. */
export function buildRecoveryCommentBody({ headBranch, headSha, runUrl }) {
  const lines = [
    `**${WORKFLOW_LABEL} recovered.** Closing.`,
    "",
    `- Ref: \`${headBranch || "unknown"}\``,
    `- Commit: \`${headSha || "unknown"}\``,
  ];
  if (runUrl) lines.push(`- Run: ${runUrl}`);
  lines.push("", "_Closed automatically by `scripts/ci/deploy-alert.mjs` after a successful deploy._");
  return lines.join("\n");
}

/**
 * Whether this attempt's deploy job never ran a step (#2805): true, false, or
 * null when that can't be read.
 *
 * A job GitHub never started ends before any step, with a result a real
 * failure also has. The jobs API tells them apart: a job that ran nothing
 * lists no steps. (Derived from a skipped job's shape, run 34916333773: no
 * `steps`, no `runner_id`. Any other pre-step end is quiet if it lists no
 * steps too, and raises if it doesn't.) It is read for THIS attempt
 * (`/actions/runs/{id}/attempts/{n}/jobs`, `actions: read`), because a re-run
 * keeps the run id and an earlier attempt's never-started job must not quiet a
 * later attempt's real failure. An output the called job's first step writes
 * would say the same, but a reusable workflow's outputs may not reach the
 * caller when its job fails, and a lost output would drop a real alert.
 * Unreadable, or no job by that name, reads as started: the alert is raised.
 */
export async function deployNeverStarted({ token, repo, runId, runAttempt, fetchImpl = fetch }) {
  if (!runId || !runAttempt) return null;
  const res = await ghRequest({
    token,
    fetchImpl,
    path: `/repos/${repo}/actions/runs/${runId}/attempts/${runAttempt}/jobs?per_page=100`,
  });
  if (!res.ok || !Array.isArray(res.data?.jobs)) return null;
  const jobs = res.data.jobs.filter((job) => job?.name === DEPLOY_JOB_NAME || String(job?.name ?? "").startsWith(`${DEPLOY_JOB_NAME} / `));
  // A job carried over from an earlier attempt (when only a later job was
  // re-run) says nothing about this one, so it isn't a verdict either.
  if (jobs.length === 0 || jobs.some((job) => String(job.run_attempt) !== String(runAttempt))) return null;
  return jobs.every((job) => !Array.isArray(job.steps) || job.steps.length === 0);
}

/** Says once that the alert stays open, and closes any duplicate of it. */
async function keepOpen({ token, repo, fetchImpl, hold, headSha, runUrl }) {
  const write = (method, path, body) => ghRequest({ token, fetchImpl, method, path: `/repos/${repo}/issues/${path}`, body });
  // Said once per hold: later green runs stay quiet until a new failure lands
  // between them, so a held alert doesn't gain a comment per merge.
  if (!hold.lastCommentHeld) {
    await write("POST", `${hold.issue.number}/comments`, { body: buildHeldCommentBody({ repeats: hold.repeats, headSha, runUrl }) });
  }
  // A duplicate filed during a lookup blip still closes, as `resolveAlert`
  // would close it: one held issue carries the alert.
  for (const { number } of hold.duplicates) {
    await write("POST", `${number}/comments`, {
      body: `Duplicate of #${hold.issue.number}, which stays open: a step keeps failing. Closing this copy.\n\n_Closed automatically by \`scripts/ci/deploy-alert.mjs\`._`,
    });
    await write("PATCH", String(number), { state: "closed", state_reason: "duplicate" });
  }
}

function defaultWriteSummary(summary) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) appendFileSync(path, `${summary}\n`);
}

/**
 * Reports one finished run: `{ outcome, alert }`. Everything network-bound goes
 * through `fetchImpl` and the summary through `writeSummary`, so tests run offline.
 */
export async function runDeployAlert({
  token,
  repo,
  needs,
  runUrl = "",
  runId = "",
  runAttempt = "",
  headBranch = "",
  headSha = "",
  fetchImpl = fetch,
  writeSummary = defaultWriteSummary,
  logger = console,
  now = () => new Date(),
}) {
  // Anything but `success` is a failure. `skipped`, or no such job, means the
  // workflow's conditions drifted, and a run that deploys nothing must be loud,
  // so it is never read as a job GitHub didn't start.
  const result = needs?.deploy?.result ?? "skipped";
  let outcome = result === "success" ? "deployed" : "failed";
  if (outcome === "failed" && result !== "skipped") {
    const neverStarted = await deployNeverStarted({ token, repo, runId, runAttempt, fetchImpl });
    if (neverStarted === true) outcome = "not-started";
    if (neverStarted === null) {
      logger.log?.("::warning::[deploy-alert] could not read whether this attempt's deploy job started; treating the failure as a failed deploy");
    }
  }

  const headline = buildHeadline({ outcome, result, headBranch });
  writeSummary(buildRunSummary({ outcome, result, headBranch, headSha, runUrl }));
  // `::error::` only annotates the run page; it doesn't fail the job.
  logger.log?.(`${outcome === "failed" ? "::error::" : "::notice::"}${headline}`);
  if (outcome === "not-started") return { outcome, alert: { action: "none" } };

  if (outcome === "failed") {
    const failedSteps = await readFailedSteps({ token, repo, runId, runAttempt, fetchImpl });
    const failure = { headline, headBranch, headSha, runUrl, failedSteps };
    const alert = await raiseAlert({
      token,
      repo,
      fetchImpl,
      alert: ALERT,
      buildIssueBody: () => buildAlertIssueBody(failure),
      buildCommentBody: ({ reopened }) => buildAlertCommentBody({ ...failure, reopened }),
    });
    // Annotated, not a plain log line: production is broken and nobody was told.
    logger.log?.(
      alert.action === "failed"
        ? "::error::[deploy-alert] the deploy FAILED and the alert issue could not be written — this failure is currently unnotified"
        : `[deploy-alert] alert issue #${alert.issueNumber} ${alert.action}`,
    );
    return { outcome, alert };
  }

  const { lookup, hold } = await findRepeatHold({ token, repo, fetchImpl, now: now() });
  if (hold) {
    await keepOpen({ token, repo, fetchImpl, hold, headSha, runUrl });
    logger.log?.(
      `::warning::[deploy-alert] the deploy succeeded, but alert issue #${hold.issue.number} stays open: ${hold.repeats
        .map(({ step, count }) => `${step} failed ${count} times`)
        .join(", ")} in the last ${HOLD.windowDays} days`,
    );
    return { outcome, alert: { action: "held", issueNumber: hold.issue.number } };
  }
  const alert = await resolveAlert({
    token,
    repo,
    fetchImpl,
    alert: ALERT,
    lookup,
    buildRecoveryBody: () => buildRecoveryCommentBody({ headBranch, headSha, runUrl }),
  });
  if (alert.closed?.length) logger.log?.(`[deploy-alert] closed alert issue(s): ${alert.closed.join(", ")}`);
  if (alert.action === "failed") {
    // Left unsaid, the alert would claim the deploy path is broken while it is
    // healthy, and every later green run would post another "recovered" on it.
    logger.log?.(
      "::warning::[deploy-alert] the deploy recovered but the alert issue could not be closed — it is still open and will re-post on the next run",
    );
  } else if (alert.action === "unread") {
    // Not "still open": the lookup failed, so this run can't know. The next
    // successful deploy looks again.
    logger.log?.("::warning::[deploy-alert] the deploy succeeded but the alert issues could not be read, so none was closed");
  }
  return { outcome, alert };
}

// ── CLI entry ───────────────────────────────────────────────────────────────

/**
 * Every variable `main()` requires from the step that runs it, for the call-site
 * guard in deploy-alert.test.mjs (#2276). The runner sets `GITHUB_REPOSITORY`.
 */
export const REQUIRED_ENV = Object.freeze(["GITHUB_TOKEN", "DEPLOY_NEEDS"]);

export async function main({ fetchImpl = fetch, writeSummary = defaultWriteSummary, logger = console } = {}) {
  const env = Object.fromEntries(REQUIRED_ENV.map((name) => [name, requireEnv(name)]));
  const { outcome } = await runDeployAlert({
    token: env.GITHUB_TOKEN,
    repo: requireEnv("GITHUB_REPOSITORY"),
    needs: JSON.parse(env.DEPLOY_NEEDS),
    runUrl: process.env.RUN_URL,
    runId: process.env.RUN_ID,
    runAttempt: process.env.RUN_ATTEMPT,
    headBranch: process.env.HEAD_BRANCH,
    headSha: process.env.HEAD_SHA,
    fetchImpl,
    writeSummary,
    logger,
  });
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `outcome=${outcome}\n`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`Unhandled error: ${error.stack ?? error.message}`);
    process.exit(1);
  });
}
