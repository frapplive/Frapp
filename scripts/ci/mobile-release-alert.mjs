#!/usr/bin/env node
// Emails the owner when an app release run fails: Deploy production's app
// release (its `mobile-plan`, `walk`, `mobile` and `ota` jobs), and the desktop apps'
// releases (`desktop-release.yml`, and Deploy production's `desktop` job,
// #6409). Deploy production's `lake` job, which changes the hourly job in
// BigQuery, has its alert here too (#8969).
//
// Why it exists (Paul, 2026-11-18, "I need to know about that sooner"): the
// phone app's iOS builds failed on the signing profile for three hours after a
// merge added an entitlement, and nobody heard. A `workflow_run` run that fails
// emails only its actor, here the merge queue bot, and an OTA update for a
// runtime no binary carries reaches no phone, so the app just stopped updating.
// Deploy production's `deploy-outcome` alert reads only `deploy` and `release`,
// so a failed store build or OTA after a good ship raised nothing either.
//
// It raises one `incident` alert per workflow (lib/alert-issue.mjs), which is
// assigned to the owner and so reaches him by email, the pager. The
// alert comments only when what fails changes (the failing jobs and, for the
// desktop apps, the wrapper), so a merge train behind one broken build is one
// email, not one per merge. It closes on the first run that proves the release
// path works again: an `auto` run in which every job that ran succeeded. A run
// for a named platform, or `none`, can skip a platform that still can't build,
// so it neither raises on a skip nor closes. An automatic Desktop release that
// lacked only a machine from GitHub does neither for a day (lib/lost-machine.mjs).
//
// Env inputs:
//   GITHUB_TOKEN       — required (issues: write, actions: read)
//   GITHUB_REPOSITORY  — required, owner/repo
//   ALERT_CONFIG       — required, `production-mobile`, `desktop-release`,
//                        `production-desktop` or `production-lake`
//   NEEDS              — required, `toJSON(needs)` from the workflow
//   BUILD              — the run's build choice (`auto`, `ios`, ...). The phone
//                        app: `inputs.mobile_build`; production's desktop
//                        app: `late` while a build is being signed
//   HELD               — production's phone app only: the platforms `mobile_build:
//                        update` left without a store build they need
//   RUNTIME            — Desktop release only: the wrapper's fingerprint
//   SHA                — the commit the run released
//   RUN_URL, RUN_ID, RUN_ATTEMPT — this run, to link it and to name the
//                        failed steps
//
// Exit codes: 0 on every handled outcome, because the failed job already reds
// the run; 1 only when the alert could not be read or written, so a lost
// alert shows.
//
// Unit tests: scripts/ci/__tests__/mobile-release-alert.test.mjs
// (`npm run test:ci-scripts`).

import { appendFileSync } from "node:fs";

import {
  FAILED_RESULTS,
  defineAlert,
  findAlertIssuesDetailed,
  markerLine,
  raiseAlert,
  resolveAlert,
  selectAlertConfig,
} from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { MACHINE_WAIT_HOURS, automaticReleases, neverStarted, withinWait } from "./lib/lost-machine.mjs";

const MOBILE_DOC = "frapp-internal/releases/store-build-needs.mdx";

/** Deploy production's app release: `deploy-production.yml`'s `mobile-plan`, `walk`, `mobile` and `ota`. */
export const PRODUCTION_MOBILE_CONFIG = {
  name: "production-mobile",
  workflowLabel: "Deploy production",
  workflowFile: ".github/workflows/deploy-production.yml",
  // Skipped when `mobile_build` was `none`, or the owner didn't approve the run. It runs
  // beside the deploy, so it can pass when nothing shipped: the workflow starts this
  // alert only after a tagged ship. Deploy production's own alert covers a failed one.
  gateJob: "mobile-plan",
  jobs: {
    "mobile-plan": "decide the app release (OTA update or store build)",
    walk: "open the shipped app on an Android emulator, sign in and send a message and two photos, so this run gives no phone an update",
    mobile: "build the shipped commit for the stores and upload it",
    ota: "publish the shipped commit as an OTA update to the `beta` channel",
  },
  // Not a job: `HELD` raises it. Every later merge would stop short of those phones in silence.
  held: (platforms) =>
    `\`${platforms}\` phones: could not get this ship's update, or any later one, until a store build is out. To make it, dispatch Deploy production with \`mobile_build: auto\``,
  alert: defineAlert({
    title: "Deploy production's app release failed — phones may not have what production serves",
    labels: ["area:ci", "P1"],
  }),
  impact:
    "The web and the API shipped, but the app's release did not finish, so installed apps can be " +
    "behind what production serves until a later Deploy production releases the app.",
  howToFix:
    `Open the failed step's log from the run link. For a failed \`walk\`, the run's \`emulator-proof\` ` +
    `artifact has the screen it stopped on. If the app is broken, fix it and the next deploy walks the fix. ` +
    `If the machine failed, choose "Re-run failed jobs" on that run: it walks again, publishes the update ` +
    `if one was due, and deploys nothing. If the walk's own scripts are what broke, dispatch Deploy ` +
    `production once their fix has merged: that fix starts no deploy by itself. A store upload that failed can be retried with ` +
    `Retry a store upload; an iOS build that fails on a provisioning profile capability needs the ` +
    `owner's interactive \`npm run eas -- credentials --platform ios\` on the \`production\` profile ` +
    `(${MOBILE_DOC}).`,
  closesOn: "the next Deploy production with `mobile_build: auto` or `update` whose app release jobs all succeed and that leaves no phone waiting for a store build",
};

const DESKTOP_SETUP_DOC = "frapp-internal/releases/desktop-setup.mdx";
const DESKTOP_BY_HAND_DOC = "frapp-internal/releases/desktop-by-hand.mdx";

/** The desktop apps' releases: `desktop-release.yml`, automatic after each merge (#6409). */
export const DESKTOP_RELEASE_CONFIG = {
  name: "desktop-release",
  workflowLabel: "Desktop release",
  workflowFile: ".github/workflows/desktop-release.yml",
  // Skipped when CI on main didn't pass, or for a `point` run.
  gateJob: "plan",
  // RUNTIME is the wrapper's fingerprint here.
  runtimeLabel: "Wrapper",
  jobs: {
    plan: "decide whether the desktop wrapper changed",
    build: "compile the desktop shell",
    sign: "package and sign the desktop app (Mac: sign and notarize; Windows: Azure Artifact Signing)",
    publish: "publish the build made by hand to the beta channel",
  },
  alert: defineAlert({
    title: "Desktop releases are failing — computers with Frapp are not getting wrapper changes",
    labels: ["area:ci", "P1"],
  }),
  impact:
    "Installed desktop apps stay on the version they have: Deploy production has no signed build of " +
    "this wrapper to publish. The web app itself is unaffected.",
  // A machine GitHub didn't have is a wait, for a day.
  waitsForMachine: true,
  howToFix:
    `A job that never started had no machine from GitHub, and nothing has been signed for ${MACHINE_WAIT_HOURS} hours: choose ` +
    `"Re-run failed jobs" on the run, and if that finds none either, give that OS another machine in \`RUNNERS\` ` +
    `(\`scripts/ci/plan-desktop-release.mjs\`). Otherwise open ` +
    `the failed step's log from the run link and re-run the run: a re-run of one commit keeps its ` +
    `version, and a channel is always given the version's kept feed, so its checksums match the bucket's files. A Windows sign-in error is ` +
    `usually an expired \`AZURE_CLIENT_SECRET\`; a Mac signing error, the Developer ID certificate (${DESKTOP_SETUP_DOC} § 2. Signing secrets).`,
  closesOn: "the next automatic Desktop release run in which every job that ran succeeds",
};

/** Deploy production's desktop step: `deploy-production.yml`'s `desktop` job. */
export const PRODUCTION_DESKTOP_CONFIG = {
  name: "production-desktop",
  workflowLabel: "Deploy production",
  workflowFile: ".github/workflows/deploy-production.yml",
  // Skipped on a dry run or a migrations-only run.
  gateJob: "desktop",
  jobs: {
    desktop: "publish the shipped commit's desktop wrapper to Frapp's beta channel",
  },
  alert: defineAlert({
    title: "Deploy production's desktop release failed — Frapp on computers may be behind production",
    labels: ["area:ci", "P1"],
  }),
  impact:
    "The web and the API shipped, but Frapp's " +
    "desktop app did not get this commit's wrapper, so installed copies keep the one they have.",
  howToFix:
    `Open the failed step's log. "No signed Frapp build of wrapper ..." means no signed production build of ` +
    `it is kept and nothing running will make one. The next merge signs it, or sooner, re-run the failed ` +
    `jobs of the last Desktop release that failed; the next Deploy production then publishes it. If it can't wait, release ` +
    `it by hand (${DESKTOP_BY_HAND_DOC}).`,
  closesOn: "the next Deploy production whose desktop job succeeds",
};

/** Deploy production's data step: `deploy-production.yml`'s `lake` job (scripts/ci/lake-deploy.mjs). */
export const PRODUCTION_LAKE_CONFIG = {
  name: "production-lake",
  workflowLabel: "Deploy production",
  workflowFile: ".github/workflows/deploy-production.yml",
  // Skipped on a dry run or a migrations-only run.
  gateJob: "lake",
  releases: "the lake's SQL",
  jobs: {
    lake: "check the shipped commit's `lake/` on made-up records and put it in use in BigQuery",
  },
  alert: defineAlert({
    title: "Deploy production could not update the lake's SQL — the hourly job goes on with what it had",
    labels: ["area:ci", "P2"],
  }),
  impact: "The apps and the API shipped, and members notice nothing.",
  howToFix:
    "Open the failed step's log from the run link. `Assertion failed` says what should hold in `lake/check/` and doesn't: " +
    "fix the SQL and merge. If Google refused access, or can't find `lake_sql`, the owner runs `scripts/gcp/lake.sh`. " +
    "Anything else is Google's own error, and a line number in it counts in what `node scripts/ci/lake-deploy.mjs check` prints.",
  closesOn: "the next Deploy production whose lake job succeeds",
};

export const ALERT_CONFIGS = {
  [PRODUCTION_MOBILE_CONFIG.name]: PRODUCTION_MOBILE_CONFIG,
  [DESKTOP_RELEASE_CONFIG.name]: DESKTOP_RELEASE_CONFIG,
  [PRODUCTION_DESKTOP_CONFIG.name]: PRODUCTION_DESKTOP_CONFIG,
  [PRODUCTION_LAKE_CONFIG.name]: PRODUCTION_LAKE_CONFIG,
};

/** What the run was to release, in the alert's words. */
const released = (config) => config.releases ?? "the app";

const MARKER_PREFIX = "<!-- mobile-release-failing:";

/**
 * What this run proves: `no-run` (the gate job didn't run, so nothing was
 * released), `failed` (a job did not do its work: `FAILED_RESULTS`, or phones are `held`), `recovered`
 * (an `auto` or `update` run in which every job that ran succeeded) or `unproven` (green, but
 * a choice other than `auto` may have skipped a platform that still can't build,
 * or a desktop build was `late`: scripts/ci/desktop-production.mjs).
 */
export function classify(config, needs, build, held = "") {
  const results = Object.fromEntries(Object.keys(config.jobs).map((job) => [job, needs?.[job]?.result ?? "skipped"]));
  const failed = Object.keys(config.jobs).filter((job) => FAILED_RESULTS.has(results[job]));
  if (results[config.gateJob] === "skipped") return { verdict: "no-run", results, failed };
  if (config.held && held && held !== "none") failed.push(`held:${held}`);
  if (failed.length > 0) return { verdict: "failed", results, failed };
  const allDone = Object.values(results).every((result) => result === "success" || result === "skipped");
  if (allDone && (build === "auto" || build === "update")) return { verdict: "recovered", results, failed };
  return { verdict: "unproven", results, failed };
}

export function marker({ failed }, runtime = "") {
  return `${MARKER_PREFIX} ${[...failed].sort().join(",")}${runtime ? ` @${runtime}` : ""} -->`;
}

/**
 * The failed jobs of this attempt, each with its failed steps, read from the
 * Actions API. A called workflow's jobs appear here by their own names, which
 * `needs` can't show. A job GitHub never found a machine for reads `cancelled`
 * here, with no steps. Empty when the read fails: the alert still goes out.
 */
export async function readFailedSteps({ token, repo, runId, attempt, fetchImpl = fetch }) {
  if (!runId) return [];
  const path = `/repos/${repo}/actions/runs/${runId}/attempts/${attempt || 1}/jobs?per_page=100`;
  const { ok, data } = await ghRequest({ token, fetchImpl, path, retry: true });
  if (!ok || !Array.isArray(data?.jobs)) return [];
  return data.jobs
    .filter((job) => FAILED_RESULTS.has(job.conclusion))
    .map((job) => ({
      name: job.name,
      url: job.html_url ?? "",
      steps: (job.steps ?? []).filter((step) => FAILED_RESULTS.has(step.conclusion)).map((step) => step.name),
      neverStarted: neverStarted(job),
    }));
}

function describeFailure(config, classified, failedSteps) {
  const lines = classified.failed.map((job) =>
    job.startsWith("held:") ? `- ${config.held(job.slice("held:".length))}.` : `- \`${job}\`: could not ${config.jobs[job]}.`,
  );
  if (failedSteps.length > 0) {
    lines.push("", "Failed steps:");
    for (const job of failedSteps) {
      const where = job.url ? `[${job.name}](${job.url})` : job.name;
      const what = job.neverStarted ? "never started, because GitHub had no machine for it" : job.steps.map((s) => `"${s}"`).join(", ");
      lines.push(`- ${where}${what ? `: ${what}` : ""}`);
    }
  }
  return lines;
}

function context({ sha, runtime, runUrl, runtimeLabel = "Runtime" }) {
  return [
    sha ? `Commit: \`${sha}\`` : "",
    runtime ? `${runtimeLabel}: \`${runtime}\`` : "",
    runUrl ? `Run: ${runUrl}` : "",
  ].filter(Boolean);
}

export function buildIssueBody(config, classified, { failedSteps = [], sha = "", runtime = "", runUrl = "" } = {}) {
  return [
    `A **${config.workflowLabel}** run failed to release ${released(config)} (\`${config.workflowFile}\`).`,
    "",
    ...describeFailure(config, classified, failedSteps),
    "",
    `**What it means.** ${config.impact}`,
    "",
    `**What to do.** ${config.howToFix}`,
    "",
    `This alert comments only when what fails changes, and closes on ${config.closesOn}.`,
    "",
    ...context({ sha, runtime, runUrl, runtimeLabel: config.runtimeLabel }),
    "",
    marker(classified, runtime),
  ].join("\n");
}

export function buildCommentBody(config, classified, { failedSteps = [], sha = "", runtime = "", runUrl = "", reopened = false } = {}) {
  return [
    reopened ? `**Reopened.** ${config.workflowLabel} failed to release ${released(config)} again.` : "What fails changed. Now:",
    "",
    ...describeFailure(config, classified, failedSteps),
    "",
    ...context({ sha, runtime, runUrl, runtimeLabel: config.runtimeLabel }),
  ].join("\n");
}

export function buildRecoveryBody(config, { sha = "", runtime = "", runUrl = "" } = {}) {
  return [`**Recovered.** A ${config.workflowLabel} run released ${released(config)} with every job green.`, "", ...context({ sha, runtime, runUrl, runtimeLabel: config.runtimeLabel })].join("\n");
}

function defaultWriteSummary(markdown) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) appendFileSync(path, `${markdown}\n`);
}

/** Whether an automatic run failed only for want of a machine, and the wait isn't over. Unknown reads as no: the alert goes out. */
async function waitsForMachine({ config, build, failedSteps, token, repo, runId, fetchImpl, now, logger }) {
  if (!config.waitsForMachine || build !== "auto") return false;
  if (failedSteps.length === 0 || !failedSteps.every((job) => job.neverStarted)) return false;
  try {
    return withinWait(await automaticReleases({ repo, token, fetchImpl }), { runId, now });
  } catch (error) {
    logger.log?.(`::warning::Can't tell how long the machine has been missing: ${error.message}.`);
    return false;
  }
}

/** Raise, leave or close the alert for one run. Returns `{ verdict, alert }`. */
export async function runAlert({
  token,
  repo,
  config,
  needs,
  build = "",
  held = "",
  runtime = "",
  sha = "",
  runUrl = "",
  runId = "",
  attempt = "",
  now,
  fetchImpl = fetch,
  writeSummary = defaultWriteSummary,
  logger = console,
}) {
  const classified = classify(config, needs, build, held);
  let { verdict } = classified;
  let alert = { action: "none", issueNumber: null };
  const failedSteps = verdict === "failed" ? await readFailedSteps({ token, repo, runId, attempt, fetchImpl }) : [];
  if (await waitsForMachine({ config, build, failedSteps, token, repo, runId, fetchImpl, now, logger })) {
    verdict = "waiting";
    logger.log?.(`::warning::GitHub had no machine for ${failedSteps.map((job) => job.name).join(", ")}. The next merge signs what is missing.`);
  }

  if (verdict === "recovered") {
    alert = await resolveAlert({
      token,
      repo,
      fetchImpl,
      alert: config.alert,
      buildRecoveryBody: () => buildRecoveryBody(config, { sha, runtime, runUrl }),
    });
  } else if (verdict === "failed") {
    logger.log?.(`::error::${config.workflowLabel}: ${classified.failed.join(", ")} failed; alerting the owner.`);
    const lookup = await findAlertIssuesDetailed({ token, repo, fetchImpl, alert: config.alert });
    const open = lookup.lookupOk ? lookup.issues.find((issue) => issue.state === "open") : null;
    if (!lookup.lookupOk) {
      // Raising blind could file a duplicate, but silence is the failure this
      // script exists to prevent, and the lib's resolve closes every duplicate.
      logger.log?.("::warning::Could not read the alert issues; raising without the marker check.");
    }
    if (open && markerLine(open.body, MARKER_PREFIX) === marker(classified, runtime)) {
      // One email per change in what fails, not one per merge.
      alert = { action: "unchanged", issueNumber: open.number };
    } else {
      const details = { failedSteps, sha, runtime, runUrl };
      alert = await raiseAlert({
        token,
        repo,
        fetchImpl,
        alert: config.alert,
        lookup,
        buildIssueBody: () => buildIssueBody(config, classified, details),
        buildCommentBody: ({ reopened }) => buildCommentBody(config, classified, { ...details, reopened }),
        // The body holds the marker, so it has to track what fails now.
        refreshBodyOnRaise: true,
      });
    }
  }

  logger.log?.(`[mobile-release-alert:${config.name}] verdict ${verdict}; alert ${alert.action}${alert.issueNumber ? ` #${alert.issueNumber}` : ""}`);
  writeSummary(
    [
      `## ${config.workflowLabel}: release alert`,
      "",
      `Verdict: **${verdict}**. Alert: ${alert.action}${alert.issueNumber ? ` (#${alert.issueNumber})` : ""}.`,
      ...Object.entries(classified.results).map(([job, result]) => `- \`${job}\`: ${result}`),
    ].join("\n"),
  );
  return { verdict, alert };
}

/** 1 only when the alert's state is unknown or a write failed. */
export function exitCodeFor({ alert }) {
  return alert.action === "failed" || alert.action === "unread" ? 1 : 0;
}

export async function main({ env = process.env, alert = runAlert } = {}) {
  const config = selectAlertConfig(ALERT_CONFIGS, env.ALERT_CONFIG, "ALERT_CONFIG");
  const token = requireEnv("GITHUB_TOKEN", { env });
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const needs = JSON.parse(requireEnv("NEEDS", { env }));
  return exitCodeFor(
    await alert({
      token,
      repo,
      config,
      needs,
      build: env.BUILD ?? "",
      held: env.HELD ?? "",
      runtime: env.RUNTIME ?? "",
      sha: env.SHA ?? "",
      runUrl: env.RUN_URL ?? "",
      runId: env.RUN_ID ?? "",
      attempt: env.RUN_ATTEMPT ?? "",
    }),
  );
}

if (isInvokedDirectly(import.meta.url)) {
  main()
    .then((code) => {
      if (code !== 0) process.exitCode = code;
    })
    .catch((error) => {
      console.error(`Unhandled error: ${error.stack ?? error.message}`);
      process.exitCode = 1;
    });
}
