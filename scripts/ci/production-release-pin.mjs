#!/usr/bin/env node

// Scheduled pin: everything production serves is a release.
//
// The API and the beta ring's web app move at every merge, and stable's web app
// and the landing site at Promote (#7341), so the four are usually on different
// commits. Two things still have to hold, and neither the guardrails nor the
// uptime check would notice either breaking:
//   * each serves the commit of a vX.Y.Z tag, the record of what shipped;
//   * stable's web app and the landing site serve the same one, because
//     Promote and Roll back move them together.
//
// This script reads:
//   * the API's commit: the `commit` that api.frapp.live's /health reports.
//     The API runs on Cloud Run (#5228), which has no deploy list to read a
//     commit from, so /health is the source and an absent field is a failure.
//   * the commit of the Vercel deployment each web address answers from. By
//     address, because the newest production build is one nobody was given yet.
//   * the commit each vX.Y.Z tag on GitHub names
// Matching origin/main is NOT required.
//
// While a deploy, a Promote or a Roll back is running, a failing answer proves nothing, so this
// looks again until the run ends (#9243).
//
// The /health GET is timed out so a stall cannot hold the job until the
// runner kills it.
//
// Unreadable tags are FAIL, not a missing tag.
//
// It does not name GitHub environment: production. A scheduled job must never
// wait for a person, and would if that environment had required reviewers
// again, as it did in #1435.
//
// Own alert title. A recovered uptime or guardrail run must not close this.
//
// Semantics: the pure functions below. Unit tests:
// `scripts/ci/__tests__/production-release-pin.test.mjs`.

import { execFileSync } from "node:child_process";
import {
  defineAlert,
  raiseAlert,
  resolveAlert,
} from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghCaller, listRuns } from "./lib/github.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock } from "./lib/polling.mjs";
import { HOSTS, servedCommit } from "./lib/release-rings.mjs";

export const SHA_PATTERN = /^[0-9a-f]{40}$/;
const TAG_LINE = /^([0-9a-f]{40})\trefs\/tags\/(v\d+\.\d+\.\d+)(\^\{\})?$/;
/** What moves the commits this reads. */
const MOVING_WORKFLOWS = ["deploy-production.yml", "promote.yml", "roll-back.yml"];
const MOVE_POLL_MS = 60_000;
/** A deploy tags about eleven minutes after its API answers. The rest is for a job that waits for a machine. */
export const MOVE_TIMEOUT_MS = 20 * 60_000;
export const DEFAULT_HEALTH_URL = "https://api.frapp.live/health";
/** Fail fast so a hung `/health` cannot eat the job. */
export const HEALTH_FETCH_TIMEOUT_MS = 10_000;

export const ALERT = defineAlert({
  title: "Production serves a commit that is not a release",
  labels: ["area:ci", "P1"],
});

export function isFullSha(value) {
  return typeof value === "string" && SHA_PATTERN.test(value);
}

/**
 * The /health `commit` field, read as present or absent. `apiShaFromHealth`
 * turns an absent one into a failure.
 */
export function readHealthCommitField(bodyText) {
  let body;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return { present: false };
  }
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return { present: false };
  }
  const commit = body.commit;
  if (commit == null || commit === "") {
    return { present: false };
  }
  if (!isFullSha(commit)) {
    return {
      present: true,
      ok: false,
      reason: `/health commit '${commit}' is not a 40-hex SHA`,
    };
  }
  return { present: true, ok: true, sha: commit };
}

export function tagsMatchingSha(tags, sha) {
  return (Array.isArray(tags) ? tags : [])
    .filter((tag) => tag?.sha === sha && typeof tag.name === "string")
    .map((tag) => tag.name)
    .sort();
}

/** `hosts` is `{ api, beta, stable, landing }`, each `{ ok, sha }` or `{ ok: false, reason }`. */
export function evaluatePin({ hosts, tagsResult }) {
  const unread = Object.values(hosts).find((host) => !host.ok);
  if (unread) return { ok: false, reason: unread.reason };
  if (hosts.stable.sha !== hosts.landing.sha) {
    return { ok: false, reason: `${HOSTS.stable} serves ${hosts.stable.sha} and ${HOSTS.landing} serves ${hosts.landing.sha}; they move together` };
  }
  if (!tagsResult?.ok) {
    return { ok: false, reason: tagsResult?.reason ?? "GitHub tags unreadable" };
  }
  const named = [];
  for (const [name, { sha }] of Object.entries(hosts)) {
    const tags = tagsMatchingSha(tagsResult.tags, sha);
    if (tags.length === 0) return { ok: false, reason: `${name} serves ${sha}, which has no vX.Y.Z tag` };
    named.push(`${name} ${tags.join(", ")}`);
  }
  return { ok: true, reason: named.join("; ") };
}

/**
 * Every release tag and the commit it names, in one request however many there are.
 * `git ls-remote` lists an annotated tag twice, and the line ending in ^{} has the commit.
 */
export function releaseTags({ git }) {
  let listed;
  try {
    listed = git(["ls-remote", "origin", "refs/tags/v*"]);
  } catch (error) {
    return { ok: false, reason: `GitHub tags unreadable: ${error instanceof Error ? error.message : String(error)}`, tags: [] };
  }
  const commits = new Map();
  for (const line of listed.split("\n")) {
    const [, sha, name, peeled] = TAG_LINE.exec(line) ?? [];
    if (name && (peeled || !commits.has(name))) commits.set(name, sha);
  }
  return { ok: true, tags: [...commits].map(([name, sha]) => ({ name, sha })) };
}

/**
 * The address of a run that is moving production now, or null. A deploy tags the API's new commit
 * only after watching it for ten minutes, and Promote moves the web app before the landing site, so
 * in between production breaks the rule above on purpose. A run waiting for the owner's approval
 * has moved nothing, and may wait for days.
 */
export async function moveUnderWay({ gh, repo }) {
  for (const workflow of MOVING_WORKFLOWS) {
    const runs = await listRuns({ gh, repo, workflow });
    const run = runs.find(({ status }) => status !== "completed" && status !== "waiting");
    if (run) return run.html_url;
  }
  return null;
}

/**
 * The verdict once nothing is moving production, or after `MOVE_TIMEOUT_MS`. `moving` answers
 * `moveUnderWay`, `read` a verdict.
 */
export async function settledVerdict({ moving, read, clock = createClock(), log = console.log }) {
  for (const deadline = clock.now() + MOVE_TIMEOUT_MS; ; await clock.sleep(MOVE_POLL_MS)) {
    // Asked before reading: a run that ends in between has its tag in what is read next.
    const run = await moving();
    const verdict = await read();
    if (verdict.ok || run === null || clock.now() >= deadline) return verdict;
    log(`${verdict.reason}. ${run} is still going, so this looks again in a minute.`);
  }
}

/** /health's reading as the API's own commit: required. */
export function apiShaFromHealth(health) {
  if (!health?.present) return { ok: false, reason: "/health reports no commit, so the API's commit is unknown" };
  if (!health.ok) return { ok: false, reason: health.reason };
  return { ok: true, sha: health.sha };
}

export async function collectLiveShas({ vercelApiKey, teamId, healthUrl, fetchImpl = fetch }) {
  const web = async (host) => {
    try {
      return { ok: true, sha: await servedCommit({ host, apiKey: vercelApiKey, teamId, fetchImpl }) };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  };
  const [beta, stable, landing] = await Promise.all([web(HOSTS.beta), web(HOSTS.stable), web(HOSTS.landing)]);

  let health = { present: false };
  if (healthUrl) {
    try {
      const response = await fetchWithRetry(
        healthUrl,
        { method: "GET" },
        { fetchImpl, attempts: 1, timeoutMs: HEALTH_FETCH_TIMEOUT_MS },
      );
      const bodyText = await response.text();
      health = response.ok
        ? readHealthCommitField(bodyText)
        : { present: true, ok: false, reason: `/health returned HTTP ${response.status}` };
    } catch (error) {
      health = {
        present: true,
        ok: false,
        reason: `Could not read /health: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  return { api: apiShaFromHealth(health), beta, stable, landing };
}

function buildAlertIssueBody({ verdict, runUrl }) {
  return [
    "Production serves something that is not a release.",
    "",
    `**${verdict.reason}**`,
    "",
    "The API, beta's web app, stable's web app and the landing site each have to serve the commit of a `vX.Y.Z` tag, and the last two the same one.",
    "",
    "The web app and landing site disagreeing means a Promote or Roll back moved only one: run it again with, in `to`, the release `app.frapp.live` serves, because the web app moves first. A commit with no tag means a deploy whose tag step failed, or a build put there by hand. An agent session doesn't dispatch any of the three.",
    "",
    runUrl ? `Run: ${runUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function runWatchdog({
  verdict,
  token,
  repo,
  runUrl = "",
  fetchImpl,
}) {
  if (!verdict.ok) {
    const raised = await raiseAlert({
      token,
      repo,
      fetchImpl,
      alert: ALERT,
      buildIssueBody: () => buildAlertIssueBody({ verdict, runUrl }),
      buildCommentBody: ({ reopened }) =>
        `${reopened ? "Reopened — " : ""}still so: ${verdict.reason}${runUrl ? `\n\nRun: ${runUrl}` : ""}`,
      refreshBodyOnRaise: true,
    });
    return { outcome: "fail", alert: raised };
  }

  const resolved = await resolveAlert({
    token,
    repo,
    fetchImpl,
    alert: ALERT,
    buildRecoveryBody: () =>
      `Everything production serves is a release again: ${verdict.reason}${runUrl ? `\n\nRun: ${runUrl}` : ""}`,
  });
  // A clean run that cannot read or close its alert is red. One failed read is
  // usually transient, but a lasting one means the job's token lost issues
  // access, and then the next real failure cannot raise its alert either; this
  // daily run is the only early signal of that. A close that left the alert
  // open is red too: a green run would hide a P1 open on a healthy system.
  if (resolved.action === "unread") {
    return { outcome: "fail", resolved: false, lookupOk: false };
  }
  return {
    outcome: resolved.action === "failed" ? "fail" : "pass",
    resolved: resolved.action === "closed",
    lookupOk: true,
  };
}

async function main() {
  const vercelApiKey = requireEnv("VERCEL_API_KEY");
  const token = requireEnv("GITHUB_TOKEN");
  const repo = requireEnv("GITHUB_REPOSITORY");

  const git = (args) => execFileSync("git", args, { encoding: "utf8", timeout: 20_000 });
  const verdict = await settledVerdict({
    // Unread, it is no reason to hold back an alert.
    moving: () => moveUnderWay({ gh: ghCaller({ token }), repo }).catch((error) => {
      console.log(`::warning::Couldn't check for a running deploy: ${error.message}`);
      return null;
    }),
    read: async () => evaluatePin({
      hosts: await collectLiveShas({
        vercelApiKey,
        teamId: process.env.VERCEL_TEAM_ID,
        healthUrl: process.env.API_HEALTH_URL ?? DEFAULT_HEALTH_URL,
      }),
      tagsResult: releaseTags({ git }),
    }),
  });
  if (verdict.ok) {
    console.log(`✅ ${verdict.reason}`);
  } else {
    console.error(`::error::${verdict.reason}`);
  }

  const runUrl = process.env.RUN_URL ?? "";
  const watchdog = await runWatchdog({ verdict, token, repo, runUrl });
  if (!verdict.ok && watchdog.alert?.action === "failed") {
    console.error("::error::a host is not on a release and the alert issue could not be written");
  }
  if (verdict.ok && watchdog.lookupOk === false) {
    console.error("::error::Could not read the alert issues, so no alert was closed this run");
  } else if (verdict.ok && watchdog.outcome === "fail") {
    console.error("::error::every host is on a release but the alert issue could not be closed");
  }
  process.exit(watchdog.outcome === "pass" ? 0 : 1);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`Unhandled error: ${error.stack ?? error.message}`);
    process.exit(1);
  });
}
