#!/usr/bin/env node

// Deploys production after a merge (#7341): picks the newest green `main` commit and
// dispatches Deploy production for it, the workflow a person dispatches by hand. One
// path to production, so every check, alert and tag there covers both.
//
// `.github/workflows/deploy-on-merge.yml` runs this when CI finishes on `main`, when
// Deploy production's last job dispatches it, and hourly in case one of those was lost.
// It runs only while the repository variable PRODUCTION_AUTO_DEPLOY is `on`: that is the
// pause switch.
//
// One deploy at a time, newest merge wins: while a Deploy production run is waiting or
// running this does nothing, and that run's last job starts it again. A commit gets one
// automatic try. After a failed or cancelled deploy the next merge is the next try, or a
// person dispatches; retrying the same commit would loop on whatever broke it. Nothing
// older than a tried commit is ever picked either: a deploy whose version tag failed is
// live above the release floor, and an older pick would roll it back.
//
// Which commit is `resolve-deploy-sha.mjs`'s answer, the one an empty `sha` gets, floor
// included. It ships only when something production runs changed since the release
// (`shipsSomething`): a docs or test merge deploys nothing.
//
// What holds merges back with no other alert (no readable release tag, production rolled
// back behind a newer release, a try that ended before its deploy job, a run left waiting
// for hours) raises one alert,
// closed by the next run that isn't held back.
//
// Phones get `mobile_build: update`: an over-the-air update where the installed app can
// take it, and never a store build, which stays a person's choice. While a new store
// build's record is still an open pull request they get `none`: the plan would read that
// build as missing. The next merge updates them.
//
// Env: GITHUB_TOKEN (contents: read, checks: read, pull-requests: read, actions: write, issues: write),
// GITHUB_REPOSITORY, GITHUB_RUN_ID, RUN_URL, GITHUB_STEP_SUMMARY. Needs full history and the `v*` tags.
//
// Unit tests: scripts/ci/__tests__/deploy-on-merge.test.mjs.

import { appendFileSync } from "node:fs";

import { defineAlert, FAILED_RESULTS, findAlertIssuesDetailed, raiseAlert, resolveAlert } from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghCaller } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { isAncestor } from "./lib/release-rings.mjs";
import { API_IMAGE_PATHS, FRONTEND_BUILD_PATHS, gitChangedPaths } from "./plan-staging-deploy.mjs";
import { BRANCH_PREFIX as RECORD_BRANCH_PREFIX } from "./record-shipped-builds.mjs";
import { neverShipped } from "./release-notes-freshness.mjs";
import { resolveDeploySha } from "./resolve-deploy-sha.mjs";

export const DEPLOY_WORKFLOW = "deploy-production.yml";

/** The names of Deploy production's jobs ahead of `deploy`, as the jobs API lists them. */
const EARLY_JOBS = ["Validate the SHA", "Wait for the owner if a person started this"];

/** Deploy production's last job, the one that dispatches Deploy on merge. Once it has started, the run is ending. */
export const LAST_JOB = "Start the next merge's deploy";

/** How long to wait for an ending run to read as finished: GitHub has taken five minutes. */
const ENDING_POLL_MS = 10_000;
const ENDING_POLLS = 48;

/** A run unfinished for this long is waiting for someone (an approval nobody gave), not deploying: one takes about 90 minutes. */
const STALLED_AFTER_MS = 4 * 60 * 60_000;

/** What Deploy production ships besides the API and the two sites: the database, the apps, the lake's SQL and Cloud Run's settings. */
const OTHER_SHIPPED_PATHS =
  /^(supabase\/(migrations|functions)\/|apps\/mobile\/(?!store\/)|apps\/desktop\/|lake\/|\.github\/environments\.json$|scripts\/ci\/deploy-cloud-run\.mjs$)/;

export const ALERT = defineAlert({
  title: "Merges are not deploying to production by themselves",
  labels: ["area:ci", "P1"],
});

/** The resolver's refusals that hold every later merge back, rather than say there is nothing to do yet. */
const BLOCKED = new Set(["no-floor", "rolled-back"]);

/** Whether anything Deploy production ships changed between two commits. */
export function shipsSomething({ from, to, changedPaths = gitChangedPaths }) {
  return changedPaths(from, to).some(
    (path) => !neverShipped(path) && [API_IMAGE_PATHS, FRONTEND_BUILD_PATHS, OTHER_SHIPPED_PATHS].some((shipped) => shipped.test(path)),
  );
}

/** The title Deploy production's `run-name` gives a full deploy of a named commit. */
export const deployTitle = (sha) => `full ${sha}`;

/**
 * The commit a finished full deploy tried, or null when it tells nothing. One started with an
 * empty `sha` picked a commit its title doesn't name, at or below `main` as it then was, so
 * that stands in for it. When it succeeded, the release tag says more.
 */
export function triedCommit(run) {
  const named = /^full ([0-9a-f]{40})$/.exec(run.display_title ?? "");
  if (named) return named[1];
  return run.display_title?.startsWith("full ") && run.conclusion !== "success" ? run.head_sha : null;
}

/** Whether `sha` is an ancestor of `than`. A commit git doesn't have was never on `main`, so nothing is older than it. */
function isOlder(sha, than) {
  try {
    return isAncestor({ sha, of: than });
  } catch {
    return false;
  }
}

/**
 * What to do now: `{ action: "deploy" | "wait" | "idle" | "blocked", reason, sha?, nextMergeTries? }`.
 * `runs` is Deploy production's newest runs. `diedEarly(run)` is whether a failed run ended
 * before its deploy job. `ships` and `isAncestor` read git.
 */
export async function decide({ runs, resolve, diedEarly, ships = shipsSomething, isAncestor = isOlder, now = Date.now() }) {
  const active = runs.find((run) => run.status !== "completed");
  if (active && now - Date.parse(active.created_at) > STALLED_AFTER_MS) {
    return { action: "blocked", reason: `a Deploy production run has been ${active.status} since ${active.created_at}. Approve or cancel it: ${active.html_url}` };
  }
  if (active) return { action: "wait", reason: `Deploy production is already ${active.status}: ${active.html_url}` };

  const pick = await resolve();
  if (!pick.ok) return { action: BLOCKED.has(pick.code) ? "blocked" : "idle", reason: pick.reason };
  if (!ships({ from: pick.floor.sha, to: pick.sha })) {
    return { action: "idle", reason: `Nothing production runs changed between ${pick.floor.tag} and ${pick.sha}.` };
  }
  const tried = runs.find((run) => {
    const sha = triedCommit(run);
    return sha && (sha === pick.sha || isAncestor(pick.sha, sha));
  });
  if (tried) {
    // A deploy job that failed has its own alert, and a cancelled or declined run was a person's choice.
    if (tried.conclusion === "failure" && (await diedEarly(tried))) {
      return { action: "blocked", nextMergeTries: true, reason: `the last try failed before its deploy job started: ${tried.html_url}` };
    }
    return { action: "idle", reason: `${pick.sha}, or a newer commit, already had its try (${tried.conclusion}): ${tried.html_url}` };
  }
  return { action: "deploy", sha: pick.sha, reason: `${pick.sha} (${pick.subject}) is the newest green commit above ${pick.floor.tag}.` };
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Dispatches the deploy, then waits until GitHub lists it, so the next run of this script sees it. */
export async function dispatch({ gh, repo, sha, mobileBuild, runId, sleep = pause, attempts = 12 }) {
  await gh("POST", `/repos/${repo}/actions/workflows/${DEPLOY_WORKFLOW}/dispatches`, {
    ref: "main",
    inputs: { sha, mobile_build: mobileBuild, merge_run: runId },
  });
  for (let i = 0; i < attempts; i += 1) {
    await sleep(5_000);
    const run = (await listRuns({ gh, repo })).find((r) => r.display_title === deployTitle(sha));
    if (run) return run.html_url;
  }
  throw new Error(`Dispatched Deploy production for ${sha}, but GitHub listed no such run within a minute.`);
}

/**
 * Whether a run failed before its deploy job, which *Deploy production failed* never reports.
 * In a run a person started, a failed `approve` is a declined approval: their choice.
 */
async function failedEarly({ gh, repo, run }) {
  const names = run.triggering_actor?.login === "github-actions[bot]" ? EARLY_JOBS : EARLY_JOBS.slice(0, 1);
  const data = await gh("GET", `/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
  return (data?.jobs ?? []).some((job) => names.includes(job.name) && FAILED_RESULTS.has(job.conclusion));
}

async function phoneMode({ gh, repo }) {
  const pulls = await gh("GET", `/repos/${repo}/pulls?state=open&per_page=100`);
  return pulls.some(({ head }) => head.repo?.full_name === repo && head.ref.startsWith(RECORD_BRANCH_PREFIX)) ? "none" : "update";
}

export async function listRuns({ gh, repo }) {
  const data = await gh("GET", `/repos/${repo}/actions/workflows/${DEPLOY_WORKFLOW}/runs?per_page=50`);
  if (!Array.isArray(data?.workflow_runs)) throw new Error("GitHub's list of Deploy production runs has no workflow_runs.");
  return data.workflow_runs;
}

/**
 * Deploy production's runs, once none of them is ending. The run whose last job dispatched
 * this one still reads as unfinished, and `decide` would wait for a deploy that is over.
 */
export async function settledRuns({ gh, repo, sleep = pause }) {
  for (let poll = 0; ; poll += 1) {
    const runs = await listRuns({ gh, repo });
    const active = runs.find((run) => run.status !== "completed");
    if (!active || poll === ENDING_POLLS) return runs;
    const jobs = (await gh("GET", `/repos/${repo}/actions/runs/${active.id}/jobs?per_page=100`))?.jobs ?? [];
    if (!jobs.some((job) => job.name === LAST_JOB && ["in_progress", "completed"].includes(job.status))) return runs;
    await sleep(ENDING_POLL_MS);
  }
}

export async function main({ env = process.env, fetchImpl = fetch, resolve = resolveDeploySha, ships, isAncestor, sleep, log = console.log } = {}) {
  const token = requireEnv("GITHUB_TOKEN", { env });
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const gh = ghCaller({ token, fetchImpl });

  const decision = await decide({
    runs: await settledRuns({ gh, repo, sleep }),
    resolve: () => resolve({ repo, token }),
    diedEarly: (run) => failedEarly({ gh, repo, run }),
    ships,
    isAncestor,
  });
  let line = `${decision.action}: ${decision.reason}`;
  if (decision.action === "deploy") {
    line += ` Started ${await dispatch({ gh, repo, sha: decision.sha, mobileBuild: await phoneMode({ gh, repo }), runId: requireEnv("GITHUB_RUN_ID", { env }), sleep })}`;
  }
  log(line);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### Deploy on merge\n\n${line}\n`);

  // `wait` made no pick, so it proves nothing about the alert.
  if (decision.action === "wait") return 0;
  const alert = { token, repo, fetchImpl, alert: ALERT };
  const run = env.RUN_URL ? `\n\nRun: ${env.RUN_URL}` : "";
  const result =
    decision.action === "blocked"
      ? await raiseBlocked({ ...alert, ...decision, run })
      : await resolveAlert({ ...alert, buildRecoveryBody: () => `**Recovered.** Merges deploy by themselves again.${run}` });
  return result.action === "failed" ? 1 : 0;
}

async function raiseBlocked({ reason, nextMergeTries = false, run, ...alert }) {
  // Runs repeat hourly and on every merge: an open alert that already gives this reason says it.
  const lookup = await findAlertIssuesDetailed(alert);
  if (lookup.lookupOk && lookup.issues.some((issue) => issue.state === "open" && issue.body?.includes(reason))) return { action: "unchanged" };
  return raiseAlert({
    ...alert,
    lookup,
    // What to do depends on the reason, so an alert raised before for another one is rewritten.
    refreshBodyOnRaise: true,
    buildIssueBody: () =>
      `Merges to \`main\` reach production by themselves, and this one can't: ${reason}\n\n` +
      (nextMergeTries
        ? `**What to do.** The next merge tries again, with this one in it. To ship sooner, dispatch Deploy production ` +
          `with the commit pasted into \`sha\`.${run}`
        : `**What to do.** Dispatch Deploy production with the commit to ship pasted into \`sha\`. Its release tag ` +
          `clears this, and the next merge deploys by itself again. After a rollback, merge the revert or the fix first.${run}`),
    buildCommentBody: ({ reopened }) => `**${reopened ? "Reopened" : "Still blocked, for another reason"}.** ${reason}${run}`,
  });
}

if (isInvokedDirectly(import.meta.url)) {
  main()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(`::error::${error.stack ?? error.message}`);
      process.exit(1);
    });
}
