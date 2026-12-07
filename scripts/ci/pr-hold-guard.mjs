#!/usr/bin/env node
// The first step of ci.yml's `ci-scripts-tests` job, on a pull request and in
// the merge queue (#7035). It fails when the pull request, or an issue its body
// names with `Fixes`, `Closes`, `Resolves` or `Part of #N`, carries `parked`,
// the owner's hold (docs/ci-cd/routines.md § Label roster). `Refs #N` is not
// read, so a pull request that only refers to a held issue (an incident's fix)
// is held by labelling the pull request itself.
//
// Why a check and not a rule agents read: #7029 was queued and merged 30
// minutes after its issue was put on hold, because the hold existed only in a
// chat. `ci-scripts-tests` is a required check that also runs in the queue, so
// a held pull request that is queued fails there and GitHub takes it out.
//
// What it does not do. ci.yml does not run on a label change, so a pull
// request held after its last run stays green until the job runs again (a
// push, a re-run, or the queue). And a queue entry whose run passed this step
// before the hold was set is not taken out by it.
//
// Labels and the body are read live, never from the event payload: a re-run
// replays the payload it first ran with, and the hold may be newer than that.
//
// It fails closed. A read GitHub does not answer in three attempts fails
// the job, and a re-run clears it. A named number GitHub says does not exist
// (404 or 410) holds nothing and is skipped, since a typo in a body is not a
// hold. A closed issue holds nothing either: `parked` left on finished work is
// not a hold on new work that names it.
//
// Env inputs:
//   GITHUB_TOKEN       required; contents, pull-requests and issues read
//   GITHUB_REPOSITORY  owner/name
//   GITHUB_EVENT_NAME  pull_request or merge_group; anything else checks nothing
//   GITHUB_EVENT_PATH  the event payload, for a pull request's number
//   GITHUB_REF         on a queue run, refs/heads/gh-readonly-queue/<base>/pr-<n>-<sha>
import { readFileSync } from "node:fs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/** The label that is the owner's hold. */
export const HOLD_LABEL = "parked";

/** The pull request a merge queue ref was built for, or null when the ref is not a queue ref. */
export function queuePullNumber(ref) {
  const match = /^(?:refs\/heads\/)?gh-readonly-queue\/.+\/pr-(\d+)-[0-9a-f]+$/i.exec(String(ref ?? ""));
  return match ? Number(match[1]) : null;
}

/** The pull request this run is for, or null when the event names none. */
export function pullNumberFor({ eventName, event, ref }) {
  if (eventName === "pull_request") {
    const number = event?.pull_request?.number;
    return Number.isInteger(number) && number > 0 ? number : null;
  }
  if (eventName === "merge_group") return queuePullNumber(event?.merge_group?.head_ref) ?? queuePullNumber(ref);
  return null;
}

/**
 * The issue numbers a body names with Fixes, Closes, Resolves or Part of, in order, each once.
 *
 * Read in every form this repo's bodies write one: `#N`, `owner/repo#N`, the
 * issue's or pull request's URL, any of them as a markdown link's text
 * (`[#N](...)`), and after a bold keyword (`**Fixes** #N`). A qualified form
 * counts only when it names `repo`; another repository's issue is not ours to
 * read. Only the first number after a keyword counts (`Fixes #1, #2` names #1),
 * as GitHub itself links them, and `Refs #N` names nothing: it is how a body
 * mentions an issue it does not work on.
 */
export function linkedIssues(body, repo = "") {
  const found = new Set();
  const pattern =
    /\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?|part\s+of)\b[*_]*:?[*_]*\s+\[?(?:https?:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)|([\w.-]+\/[\w.-]+)?#(\d+))\b/gi;
  for (const match of String(body ?? "").matchAll(pattern)) {
    const named = match[1] ?? match[3];
    if (named && named.toLowerCase() !== String(repo).toLowerCase()) continue;
    found.add(Number(match[2] ?? match[4]));
  }
  return [...found];
}

const hasHold = (labels) => (Array.isArray(labels) ? labels : []).some((label) => (typeof label === "string" ? label : label?.name) === HOLD_LABEL);

/**
 * Reads the pull request and the issues it names, and answers which of them hold it.
 * `get(path)` answers `{ ok, status, data }` as `ghRequest` does.
 * @returns {Promise<{ held: number[], notes: string[] }>}
 */
export async function findHolds({ get, repo, pull }) {
  const read = async (path, what) => {
    const res = await get(path);
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      throw new Error(`Could not read ${what} (HTTP ${res.status ?? "none"}: ${typeof res.data === "string" ? res.data : (res.data?.message ?? "no message")}). Re-run this job.`);
    }
    return res.ok ? res.data : null;
  };
  const pr = await read(`/repos/${repo}/pulls/${pull}`, `pull request #${pull}`);
  // The run exists because of this pull request, so one GitHub cannot find is a failed read, not a pass.
  if (!pr) throw new Error(`Could not read pull request #${pull} (not found). Re-run this job.`);
  const held = hasHold(pr.labels) ? [pull] : [];
  const notes = [];
  for (const number of linkedIssues(pr.body, repo)) {
    if (number === pull) continue;
    const issue = await read(`/repos/${repo}/issues/${number}`, `issue #${number}`);
    if (!issue) notes.push(`#${number} is named in the body and does not exist; it holds nothing.`);
    else if (issue.state === "closed") notes.push(`#${number} is closed; it holds nothing.`);
    else if (hasHold(issue.labels)) held.push(number);
  }
  return { held, notes };
}

/**
 * The line a held pull request fails with. It names who releases the hold: an
 * agent sent to fix a red check reads this log, and the label is not its to remove.
 */
export function holdMessage(held) {
  const names = held.map((number) => `#${number}`).join(" and ");
  return `On hold: ${names} ${held.length === 1 ? "carries" : "carry"} ${HOLD_LABEL}, the owner's hold. Only the owner releases it, by removing the label; then re-run this job. Nothing in the code needs fixing.`;
}

/** Runs the guard. Answers the process exit code: 0 passes, 1 is a hold or a failed read. */
export async function main({ env = process.env, fetchImpl = fetch, log = console.log, retryOptions = {} } = {}) {
  const eventName = env.GITHUB_EVENT_NAME;
  if (eventName !== "pull_request" && eventName !== "merge_group") {
    log(`Hold guard: nothing to check on a ${eventName ?? "local"} run.`);
    return 0;
  }
  let event = null;
  try {
    event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  } catch {
    // A queue run can still name its pull request by its ref.
  }
  const pull = pullNumberFor({ eventName, event, ref: env.GITHUB_REF });
  const repo = env.GITHUB_REPOSITORY;
  const token = env.GITHUB_TOKEN;
  try {
    if (!pull) throw new Error(`Could not tell which pull request this ${eventName} run is for (ref ${env.GITHUB_REF ?? "unset"}).`);
    if (!repo || !token) throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN must both be set.");
    const get = (path) => ghRequest({ token, fetchImpl, path, retry: true, retryOptions });
    const { held, notes } = await findHolds({ get, repo, pull });
    for (const note of notes) log(`Hold guard: ${note}`);
    if (held.length > 0) {
      log(`::error title=On hold::${holdMessage(held)}`);
      return 1;
    }
    log(`Hold guard: pull request #${pull} and the issues it names carry no ${HOLD_LABEL}.`);
    return 0;
  } catch (error) {
    log(`::error title=Hold guard could not check::${error.message}`);
    return 1;
  }
}

if (isInvokedDirectly(import.meta.url)) {
  process.exitCode = await main();
}
