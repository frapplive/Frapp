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
//   * GitHub refs/tags/vX.Y.Z peeled to a commit
// Matching origin/main is NOT required.
//
// The /health GET is timed out so a stall cannot hold the job until the
// runner kills it.
//
// Unreadable matching-refs or annotated-tag peel is FAIL, not a missing tag.
//
// It does not name GitHub environment: production. A scheduled job must never
// wait for a person, and would if that environment had required reviewers
// again, as it did in #1435.
//
// Own alert title. A recovered uptime or guardrail run must not close this.
//
// Semantics: the pure functions below. Unit tests:
// `scripts/ci/__tests__/production-release-pin.test.mjs`.

import {
  defineAlert,
  raiseAlert,
  resolveAlert,
} from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { HOSTS, servedCommit } from "./lib/release-rings.mjs";

export const SHA_PATTERN = /^[0-9a-f]{40}$/;
export const V_TAG_REF = /^refs\/tags\/v\d+\.\d+\.\d+$/;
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

export function tagNameFromRef(ref) {
  return typeof ref === "string" && ref.startsWith("refs/tags/") ? ref.slice("refs/tags/".length) : "";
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

export async function peelVTags({ token, repo, fetchImpl }) {
  const listed = await ghRequest({
    token,
    fetchImpl,
    path: `/repos/${repo}/git/matching-refs/tags/v`,
  });
  if (!listed.ok || !Array.isArray(listed.data)) {
    return {
      ok: false,
      reason: `GitHub tags unreadable (HTTP ${listed.status})`,
      tags: [],
    };
  }

  const tags = [];
  for (const row of listed.data) {
    const ref = row?.ref;
    if (typeof ref !== "string" || !V_TAG_REF.test(ref)) continue;
    const object = row.object;
    const name = tagNameFromRef(ref);
    if (!name || !object || typeof object.sha !== "string") continue;

    if (object.type === "commit") {
      if (isFullSha(object.sha)) tags.push({ name, sha: object.sha });
      continue;
    }
    if (object.type !== "tag") continue;

    const peeled = await ghRequest({
      token,
      fetchImpl,
      path: `/repos/${repo}/git/tags/${object.sha}`,
    });
    // An annotated tag we cannot read is not "this tag does not exist".
    // Skipping it would let evaluatePin report "no vX.Y.Z" when the live
    // tag is the one that failed (release.yml mints annotated tags).
    if (!peeled.ok) {
      return {
        ok: false,
        reason: `GitHub tag ${name} unreadable (HTTP ${peeled.status})`,
        tags: [],
      };
    }
    const commitSha = peeled.data?.object?.sha;
    if (isFullSha(commitSha)) {
      tags.push({ name, sha: commitSha });
    }
  }
  return { ok: true, tags };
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

  const hosts = await collectLiveShas({
    vercelApiKey,
    teamId: process.env.VERCEL_TEAM_ID,
    healthUrl: process.env.API_HEALTH_URL ?? DEFAULT_HEALTH_URL,
  });
  const verdict = evaluatePin({ hosts, tagsResult: await peelVTags({ token, repo }) });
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
