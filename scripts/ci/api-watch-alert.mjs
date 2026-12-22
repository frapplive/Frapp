#!/usr/bin/env node

// Turn the staging API watch's verdict into its one alert issue (#7641).
//
// `api-watch.yml` watches every new staging API revision for ten minutes
// (api-watch.mjs) and moves traffic back by itself when it fails. Its `watch`
// job holds the deployer's sign-in and the Infisical secrets, and no write
// scope; this runs in the `watch-outcome` job, which holds `issues: write` and
// no secret, as deploy-staging.yml splits `deploy` from `deploy-outcome`.
//
// One alert, so an open one means "the last watched staging build failed and
// was not cleared since":
//   rolled-back, not-rolled-back, error, or a watch job that failed without a
//                      verdict          → raise (create, reopen or comment)
//   clean                               → close: a later build finished a clean
//                                         watch
//   superseded, moved-by-hand,
//   nothing-to-watch, or skipped        → neither: nothing was judged
//
// Production's watch is the last step of its deploy job (`_deploy.yml`), so a
// rollback there fails the deploy and raises *Deploy production failed*
// (deploy-alert.mjs) instead; its run summary says it rolled back.
//
// Env inputs: GITHUB_TOKEN (issues: write), GITHUB_REPOSITORY, VERDICT (the
// watch job's `verdict` output, possibly empty), WATCH_RESULT (the job's
// result), RUN_URL, DEPLOY_TITLE (optional: the Deploy staging run's title,
// `staging <sha>`, for the issue text).
//
// Unit tests: `scripts/ci/__tests__/api-watch-alert.test.mjs`.

import { defineAlert, raiseAlert, resolveAlert, withAgentNote } from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { stagingRunSha } from "./lib/staging-run-title.mjs";

// Title is the lookup key. Rename only in a change that also closes every
// open alert carrying the old wording.
export const ALERT = defineAlert({
  title: "Staging API watch failed — a new build was rolled back or needs a person",
  labels: ["area:ci", "P1"],
});

const RAISES = new Set(["rolled-back", "not-rolled-back", "error"]);
const QUIET = new Set(["superseded", "moved-by-hand", "nothing-to-watch"]);

const WHAT_IT_MEANS = {
  "rolled-back":
    "The new build failed its watch, and the watch moved all traffic back to the last revision that finished a clean watch (`known-good`). Staging serves that build now. Nothing was redeployed: the next merge deploys as usual and gets its own watch, so fix or revert the change before it ships again.",
  "not-rolled-back":
    "The new build failed its watch, and the watch could NOT move traffic back: the rollback was refused because the service changed under it, or there was no proven revision to go back to. **Staging may still be serving the failing build.** Read the run's summary, then move traffic by hand if needed: https://github.com/frapplive/Frapp/blob/main/docs/ops/deployment/cloud-run.md#watching-a-new-revision-and-rolling-back",
  error:
    "The watch itself broke (it could not read the Cloud Run service, or sign in), so the new build was not judged and nothing was rolled back.",
};

/** What this run does with the alert: `raise`, `close` or `none`. */
export function decide({ verdict, result }) {
  if (RAISES.has(verdict)) return "raise";
  if (verdict === "clean") return "close";
  if (QUIET.has(verdict)) return "none";
  // No verdict: a skipped job judged nothing; a failed or cancelled one broke
  // before it could say, which is the watch not working.
  return result === "skipped" || result === "success" ? "none" : "raise";
}

export function issueBody({ verdict, result, runUrl, sha, repo }) {
  const what = WHAT_IT_MEANS[verdict] ?? `The watch job ended \`${result}\` without a verdict, so the new build was not judged.`;
  return withAgentNote(
    [
      `The staging API watch ended \`${verdict || result}\`${sha ? ` for commit \`${sha}\`` : ""}.`,
      "",
      what,
      "",
      `Run, with what it watched, for how long and why: ${runUrl}`,
      "",
      "Why this exists: the backend deploys on every merge with no person in between, so each new API revision is watched for ten minutes after it takes traffic and moved back by itself when it fails (#7641). This issue closes itself when a later build finishes a clean watch.",
    ].join("\n"),
    repo,
  );
}

export async function runApiWatchAlert({ token, repo, verdict, result, runUrl, sha, fetchImpl = fetch, logger = console }) {
  const action = decide({ verdict, result });
  if (action === "none") {
    logger.log(`API watch: ${verdict || result}. Nothing judged, so the alert is left as it is.`);
    return { action };
  }
  if (action === "close") {
    const resolved = await resolveAlert({
      token,
      repo,
      fetchImpl,
      alert: ALERT,
      buildRecoveryBody: () => `A later staging build finished a clean watch${sha ? ` (commit \`${sha}\`)` : ""}: ${runUrl}`,
    });
    logger.log(`API watch: clean. Alert ${resolved.action}.`);
    return { action, alert: resolved };
  }
  const body = issueBody({ verdict, result, runUrl, sha, repo });
  const raised = await raiseAlert({
    token,
    repo,
    fetchImpl,
    alert: ALERT,
    buildIssueBody: () => body,
    buildCommentBody: ({ reopened }) => `${reopened ? "Reopened — " : ""}${body}`,
  });
  logger.log(`::error::API watch: ${verdict || result}. Alert ${raised.action}${raised.issueNumber ? ` (#${raised.issueNumber})` : ""}.`);
  return { action, alert: raised };
}

async function main() {
  const out = await runApiWatchAlert({
    token: requireEnv("GITHUB_TOKEN"),
    repo: requireEnv("GITHUB_REPOSITORY"),
    verdict: (process.env.VERDICT ?? "").trim(),
    result: (process.env.WATCH_RESULT ?? "").trim(),
    runUrl: requireEnv("RUN_URL"),
    sha: stagingRunSha({ display_title: process.env.DEPLOY_TITLE }) ?? "",
  });
  if (out.action === "raise" && out.alert?.action === "failed") {
    console.error("::error::The alert issue could not be written.");
    process.exit(1);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
