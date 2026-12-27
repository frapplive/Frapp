// A desktop build GitHub had no machine for, told apart from one that broke (#9258).
//
// GitHub offers a job to its machines three times, five minutes apart, and drops
// it at 15 minutes: "The job was not acquired by Runner of type hosted even after
// multiple attempts". The run then reads `failure`, though nothing in it failed,
// and the next automatic Desktop release signs what is missing
// (plan-desktop-release.mjs). So for a day it is a wait, not a failure. After a
// day without a run that signed everything, somebody should look.

import { FAILED_RESULTS } from "./alert-issue.mjs";
import { ghRequest } from "./github.mjs";

export const MACHINE_WAIT_HOURS = 24;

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
export function withinWait(runs, { runId = "", now = Date.now() } = {}) {
  let since = null;
  for (const run of runs) {
    if (run.conclusion === "success") break;
    if (run.conclusion === "failure" || String(run.id) === String(runId)) since = run.created_at;
  }
  return since === null || now - Date.parse(since) < MACHINE_WAIT_HOURS * 3_600_000;
}

/** The page of the newest finished run, when all it lacked was a machine and the wait isn't over; null otherwise. */
export async function waitingForMachine({ runs, repo, token, fetchImpl = fetch, retryOptions, now }) {
  const newest = runs.find((run) => run.conclusion === "success" || run.conclusion === "failure");
  if (newest?.conclusion !== "failure" || !withinWait(runs, { now })) return null;
  const { ok, status, data } = await ghRequest({
    token,
    fetchImpl,
    path: `/repos/${repo}/actions/runs/${newest.id}/jobs?per_page=100`,
    retry: true,
    retryOptions,
  });
  if (!ok || !Array.isArray(data?.jobs)) throw new Error(`GitHub answered ${status} for the jobs of ${newest.html_url}`);
  const failed = data.jobs.filter((job) => FAILED_RESULTS.has(job.conclusion));
  return failed.length > 0 && failed.every(neverStarted) ? newest.html_url : null;
}
