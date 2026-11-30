#!/usr/bin/env node
// Deploy production's desktop step (#6409): gives Frapp's desktop app the
// wrapper of the commit production just shipped, with no click beyond the
// deploy's own approval.
//
// The signed builds come from Desktop release's automatic runs, which sign a
// production build of every new wrapper alongside Frapp Staging's and keep it
// as an artifact (plan-desktop-release.mjs). This step only publishes one:
//
//   1. waits for this run's deploy job, and does nothing unless it succeeded,
//      so the desktop app never moves ahead of a production that didn't ship;
//   2. per OS, reads which wrapper production's `latest` channel offers (the
//      `wrapper.json` kept with that version) and stops if it is this one;
//   3. otherwise takes the kept signed build of this wrapper and publishes it
//      to beta and latest (desktop-publish.mjs `release`, which leaves an OS
//      alone when production already offers a higher version, as after a
//      rollback to an older commit).
//
// The job names the `production` environment, which is what lets it write
// production's bucket, and needs only `validate`, as the deploy job does: the
// two wait at the reviewer gate together, and one review approves an
// environment for every job of the run waiting on it.
//
// No signed build of the wrapper (its artifact expired after 90 days, or no
// staging run built it) fails the step for that OS, which emails the owner;
// the runbook's manual release covers it.
//
// Env: TREE (a checkout of the shipped commit, read only), DESKTOP_BUCKET,
// CLOUD_RUN_PROVIDER, CLOUD_RUN_DEPLOYER, GITHUB_TOKEN (`actions: read`),
// GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID, RUN_ID, RUN_ATTEMPT, DEPLOY_JOB
// (the deploy job's name).
//
// Unit tests: scripts/ci/__tests__/desktop-production.test.mjs.

import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { fingerprint as fingerprintOf } from "./desktop-fingerprint.mjs";
import { PREFIX, gcloudFor, readObject, readRecord, feedVersion, release } from "./desktop-publish.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock, pollUntilTerminal } from "./lib/polling.mjs";
import { OSES, signedName, trustedArtifact } from "./plan-desktop-release.mjs";

export const FEED = { mac: "latest-mac.yml", windows: "latest.yml" };

/**
 * Waits until every job named `jobName` (or, as a called workflow's jobs are
 * named, `jobName / ...`) in this run attempt has finished. Resolves
 * `{ status: "success" | "failure", message }`.
 */
export async function waitForJob({
  token,
  repo,
  runId,
  attempt,
  jobName,
  fetchImpl = fetch,
  clock = createClock(),
  pollIntervalMs = 30_000,
  overallTimeoutMs = 130 * 60_000,
  logger = console,
}) {
  return pollUntilTerminal({
    clock,
    pollIntervalMs,
    overallTimeoutMs,
    logger,
    fetchOne: async () => {
      const { ok, data } = await ghRequest({
        token,
        fetchImpl,
        path: `/repos/${repo}/actions/runs/${runId}/attempts/${attempt || 1}/jobs?per_page=100`,
        retry: true,
      });
      if (!ok || !Array.isArray(data?.jobs)) return null;
      return data.jobs.filter((job) => job?.name === jobName || String(job?.name ?? "").startsWith(`${jobName} / `));
    },
    classify: (jobs) => {
      if (!jobs || jobs.length === 0 || jobs.some((job) => job.status !== "completed")) return null;
      const bad = jobs.find((job) => job.conclusion !== "success");
      return bad
        ? { status: "failure", message: `"${bad.name}" ended ${bad.conclusion}, so production didn't ship this commit.` }
        : { status: "success", message: "The deploy succeeded." };
    },
    onTimeout: () => ({ status: "failure", message: `"${jobName}" hadn't finished after ${overallTimeoutMs / 60_000} minutes.` }),
  });
}

/** Which OSes production's latest channel doesn't yet give this wrapper, with what it offers. */
export async function outdated({ gcloud, bucket, fingerprint }) {
  const out = [];
  for (const os of OSES) {
    const feed = await readObject(gcloud, bucket, `${PREFIX}/${FEED[os]}`);
    const version = feed === null ? null : feedVersion(feed);
    const kept = version === null ? null : await readObject(gcloud, bucket, `${PREFIX}/feeds/${version}/wrapper.json`);
    const current = kept === null ? null : readRecord(kept).fingerprint;
    if (current !== fingerprint) out.push({ os, version });
  }
  return out;
}

const run = promisify(execFile);

/** Downloads an artifact of another run into `dir` with `gh`, which the runner has. */
async function download({ artifact, repo, dir, token, exec = run }) {
  await exec("gh", ["run", "download", String(artifact.workflow_run.id), "--repo", repo, "--name", artifact.name, "--dir", dir], {
    env: { ...process.env, GH_TOKEN: token },
    maxBuffer: 16 * 1024 * 1024,
  });
}

export async function ship({
  env,
  fetchImpl = fetch,
  log = console.log,
  wait = waitForJob,
  signIn = deployerAccessToken,
  makeGcloud = gcloudFor,
  fetchArtifact = download,
  publish = release,
  find = trustedArtifact,
  fingerprint = fingerprintOf,
  temp = () => mkdtempSync(path.join(tmpdir(), "desktop-production-")),
}) {
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const token = requireEnv("GITHUB_TOKEN", { env });
  const wrapper = fingerprint({ root: env.TREE ?? "." });

  const deploy = await wait({
    token,
    repo,
    runId: requireEnv("RUN_ID", { env }),
    attempt: env.RUN_ATTEMPT,
    jobName: requireEnv("DEPLOY_JOB", { env }),
    fetchImpl,
  });
  if (deploy.status !== "success") {
    log(`::error::Frapp's desktop app was not released: ${deploy.message}`);
    return 1;
  }

  const bucket = requireEnv("DESKTOP_BUCKET", { env });
  const gcloud = makeGcloud({
    token: await signIn({ provider: requireEnv("CLOUD_RUN_PROVIDER", { env }), serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER", { env }) }),
  });
  const todo = await outdated({ gcloud, bucket, fingerprint: wrapper });
  if (todo.length === 0) {
    log(`Frapp's desktop app already has wrapper ${wrapper} on every OS; nothing to release.`);
    return 0;
  }

  let failed = false;
  const root = temp();
  for (const { os, version } of todo) {
    const artifact = await find({
      name: signedName(os, wrapper),
      repository: repo,
      repositoryId: requireEnv("GITHUB_REPOSITORY_ID", { env }),
      token,
      fetchImpl,
    });
    if (!artifact) {
      failed = true;
      log(
        `::error::No signed Frapp build of wrapper ${wrapper} for ${os} is kept (${signedName(os, wrapper)}), so ${os} stays on ${version ?? "nothing"}. ` +
          "Run Desktop release by hand for production (docs/ops/deployment/desktop-releases.md).",
      );
      continue;
    }
    const dir = path.join(root, os);
    mkdirSync(dir, { recursive: true });
    await fetchArtifact({ artifact, repo, dir, token });
    const result = await publish({ bucket, dir, platforms: os, channels: ["beta", "latest"], gcloud, log });
    if (result.released.length > 0) log(`Frapp ${result.version} is out to everyone on ${os}.`);
  }
  return failed ? 1 : 0;
}

if (isInvokedDirectly(import.meta.url)) {
  ship({ env: process.env })
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`::error::${error.message}`);
      process.exitCode = 1;
    });
}
