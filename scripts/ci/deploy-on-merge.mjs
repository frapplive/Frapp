#!/usr/bin/env node

// Deploys production after a merge (#7341): picks the newest green `main` commit and
// dispatches Deploy production for it, the workflow a person dispatches by hand. One
// path to production, so every check, alert and tag there covers both.
//
// `.github/workflows/deploy-on-merge.yml` runs this when CI or Deploy production
// finishes on `main`, and hourly in case one of those events was lost. It runs only
// while the repository variable PRODUCTION_AUTO_DEPLOY is `on`: that is the pause switch.
//
// One deploy at a time, newest merge wins: while a Deploy production run is waiting or
// running this does nothing, and that run's end starts it again. A commit gets one
// automatic try. After a failed or cancelled deploy the next merge is the next try, or a
// person dispatches; retrying the same commit would loop on whatever broke it.
//
// Which commit is `resolve-deploy-sha.mjs`'s answer, the one an empty `sha` gets, floor
// included. It ships only when something production runs changed since the release
// (`shipsSomething`): a docs or test merge deploys nothing.
//
// A pick that can't be made while merges wait (no readable release tag, or production
// rolled back behind a newer release) raises one alert, closed by the next run that can.
//
// Phones get `mobile_build: update`: an over-the-air update where the installed app can
// take it, and never a store build, which stays a person's choice.
//
// Env: GITHUB_TOKEN (contents: read, checks: read, actions: write, issues: write),
// GITHUB_REPOSITORY, RUN_URL, GITHUB_STEP_SUMMARY. Needs full history and the `v*` tags.
//
// Unit tests: scripts/ci/__tests__/deploy-on-merge.test.mjs.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { defineAlert, findAlertIssuesDetailed, raiseAlert, resolveAlert } from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghCaller } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { API_IMAGE_PATHS, FRONTEND_BUILD_PATHS } from "./plan-staging-deploy.mjs";
import { resolveDeploySha } from "./resolve-deploy-sha.mjs";

export const DEPLOY_WORKFLOW = "deploy-production.yml";

/** What Deploy production ships besides the API and the two sites: the database, the Edge Functions and the apps. */
const OTHER_SHIPPED_PATHS = /^(supabase\/|apps\/mobile\/(?!store\/)|apps\/desktop\/)/;

export const ALERT = defineAlert({
  title: "Merges are not deploying to production — the next commit can't be picked",
  labels: ["area:ci", "P1"],
});

/** The resolver's refusals that hold every later merge back, rather than say there is nothing to do yet. */
const BLOCKED = new Set(["no-floor", "rolled-back"]);

const git = (args) => execFileSync("git", args, { encoding: "utf8", stdio: "pipe", maxBuffer: 64 * 1024 * 1024 });

/** Whether anything Deploy production ships changed between two commits. */
export function shipsSomething({ from, to, run = git }) {
  return run(["diff", "--name-only", "--no-renames", from, to])
    .split("\n")
    .some((path) => API_IMAGE_PATHS.test(path) || FRONTEND_BUILD_PATHS.test(path) || OTHER_SHIPPED_PATHS.test(path));
}

/** The title Deploy production's `run-name` gives a full deploy of a named commit. */
export const deployTitle = (sha) => `full ${sha}`;

/**
 * What to do now: `{ action: "deploy" | "wait" | "idle" | "blocked", reason, sha? }`.
 * `runs` is Deploy production's newest runs. `resolve` and `ships` are injectable.
 */
export async function decide({ runs, resolve, ships = shipsSomething }) {
  const active = runs.find((run) => run.status !== "completed");
  if (active) return { action: "wait", reason: `Deploy production is already ${active.status}: ${active.html_url}` };

  const pick = await resolve();
  if (!pick.ok) return { action: BLOCKED.has(pick.code) ? "blocked" : "idle", reason: pick.reason };
  if (!ships({ from: pick.floor.sha, to: pick.sha })) {
    return { action: "idle", reason: `Nothing production runs changed between ${pick.floor.tag} and ${pick.sha}.` };
  }
  const tried = runs.find((run) => run.display_title === deployTitle(pick.sha));
  if (tried) {
    return { action: "idle", reason: `${pick.sha} already had its try (${tried.conclusion}): ${tried.html_url}` };
  }
  return { action: "deploy", sha: pick.sha, reason: `${pick.sha} (${pick.subject}) is the newest green commit above ${pick.floor.tag}.` };
}

/** Dispatches the deploy, then waits until GitHub lists it, so the next run of this script sees it. */
export async function dispatch({ gh, repo, sha, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), attempts = 12 }) {
  await gh("POST", `/repos/${repo}/actions/workflows/${DEPLOY_WORKFLOW}/dispatches`, {
    ref: "main",
    inputs: { sha, confirm: "DEPLOY TO PRODUCTION", mobile_build: "update" },
  });
  for (let i = 0; i < attempts; i += 1) {
    await sleep(5_000);
    const run = (await listRuns({ gh, repo })).find((r) => r.display_title === deployTitle(sha));
    if (run) return run.html_url;
  }
  throw new Error(`Dispatched Deploy production for ${sha}, but GitHub listed no such run within a minute.`);
}

async function listRuns({ gh, repo }) {
  const data = await gh("GET", `/repos/${repo}/actions/workflows/${DEPLOY_WORKFLOW}/runs?per_page=50`);
  if (!Array.isArray(data?.workflow_runs)) throw new Error("GitHub's list of Deploy production runs has no workflow_runs.");
  return data.workflow_runs;
}

export async function main({ env = process.env, fetchImpl = fetch, resolve = resolveDeploySha, ships, sleep, log = console.log } = {}) {
  const token = requireEnv("GITHUB_TOKEN", { env });
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const gh = ghCaller({ token, fetchImpl });

  const decision = await decide({ runs: await listRuns({ gh, repo }), resolve: () => resolve({ repo, token }), ships });
  let line = `${decision.action}: ${decision.reason}`;
  if (decision.action === "deploy") line += ` Started ${await dispatch({ gh, repo, sha: decision.sha, sleep })}`;
  log(line);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### Deploy on merge\n\n${line}\n`);

  // `wait` made no pick, so it proves nothing about the alert.
  if (decision.action === "wait") return 0;
  const alert = { token, repo, fetchImpl, alert: ALERT };
  const run = env.RUN_URL ? `\n\nRun: ${env.RUN_URL}` : "";
  const result =
    decision.action === "blocked"
      ? await raiseBlocked({ ...alert, reason: decision.reason, run })
      : await resolveAlert({ ...alert, buildRecoveryBody: () => `**Recovered.** The next commit can be picked again.${run}` });
  return result.action === "failed" ? 1 : 0;
}

async function raiseBlocked({ reason, run, ...alert }) {
  // Runs repeat hourly and on every merge: an alert that is already open says it.
  const lookup = await findAlertIssuesDetailed(alert);
  if (lookup.lookupOk && lookup.issues.some((issue) => issue.state === "open")) return { action: "unchanged" };
  return raiseAlert({
    ...alert,
    lookup,
    buildIssueBody: () =>
      `Merges to \`main\` reach production by themselves, and this one can't: ${reason}\n\n` +
      `**What to do.** Dispatch Deploy production with the commit to ship pasted into \`sha\`. Its release tag ` +
      `clears this, and the next merge deploys by itself again. After a rollback, merge the revert or the fix first.${run}`,
    buildCommentBody: () => `**Reopened.** ${reason}${run}`,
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
