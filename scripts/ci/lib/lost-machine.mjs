// A desktop build GitHub had no machine for, told apart from one that broke (#9258).
//
// GitHub offers a job to its machines three times, five minutes apart, and drops
// it at 15 minutes: "The job was not acquired by Runner of type hosted even after
// multiple attempts". The run then reads `failure`, though nothing in it failed,
// and the next automatic Desktop release signs what is missing
// (plan-desktop-release.mjs). So for a day it is a wait, not a failure. Once a day
// has passed without a run that signed everything, the next run to find no machine
// is a failure, and somebody should look.

import { FAILED_RESULTS } from "./alert-issue.mjs";
import { ghRequest } from "./github.mjs";

const MACHINE_WAIT_HOURS = 24;

/** The Actions API calls a dropped job `cancelled`, with no steps (`needs` says `abandoned`). */
export const neverStarted = (job) => job.conclusion === "cancelled" && (job.steps ?? []).length === 0;

/** The newest 100 automatic Desktop release runs on `main`, newest first. A run by hand signs only what it was asked for. */
export async function automaticReleases({ repo, token, fetchImpl = fetch, retryOptions }) {
  const { ok, status, data } = await ghRequest({
    token,
    fetchImpl,
    path: `/repos/${repo}/actions/workflows/desktop-release.yml/runs?branch=main&event=workflow_run&per_page=100`,
    retry: true,
    retryOptions,
  });
  if (!ok || !Array.isArray(data?.workflow_runs)) throw new Error(`GitHub answered ${status} for Desktop release's runs`);
  return data.workflow_runs;
}

/**
 * Whether the failed runs since the last one that passed all began within the
 * wait. `runId` is the run asking: it has failed, and still reads unfinished.
 */
function withinWait(runs, { runId = "", now = Date.now() } = {}) {
  let since = null;
  for (const run of runs) {
    if (run.conclusion === "success") break;
    if (run.conclusion === "failure" || String(run.id) === String(runId)) since = run.created_at;
  }
  return since === null || now - Date.parse(since) < MACHINE_WAIT_HOURS * 3_600_000;
}

/**
 * The page of a run that failed only because GitHub had no machine for a job, while the wait isn't
 * over; null otherwise. The run is the one asking (`runId`), or the newest finished one.
 */
export async function waitingForMachine({ runs, runId, repo, token, fetchImpl = fetch, retryOptions, now }) {
  const run = runs.find((r) => (runId ? String(r.id) === String(runId) : r.conclusion === "success" || r.conclusion === "failure"));
  if (!run || run.conclusion === "success" || !withinWait(runs, { runId, now })) return null;
  const { ok, status, data } = await ghRequest({
    token,
    fetchImpl,
    path: `/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`,
    retry: true,
    retryOptions,
  });
  if (!ok || !Array.isArray(data?.jobs)) throw new Error(`GitHub answered ${status} for the jobs of ${run.html_url}`);
  const failed = data.jobs.filter((job) => FAILED_RESULTS.has(job.conclusion));
  return failed.length > 0 && failed.every(neverStarted) ? run.html_url : null;
}
