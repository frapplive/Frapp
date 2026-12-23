#!/usr/bin/env node
// Deploy production's desktop step (#6409): gives Frapp's desktop app the
// wrapper of the commit production just shipped, on its beta channel. Everyone
// else gets it at Promote (`desktop-publish.mjs promote`, #7341).
//
// The signed builds come from Desktop release's automatic runs, which sign a
// production build of every new wrapper alongside Frapp Staging's and keep it
// as an artifact (plan-desktop-release.mjs). This step only publishes one, and only
// after the deploy job succeeded, so the desktop app never moves ahead of a production
// that didn't ship:
//
//   1. per OS, reads which wrapper production's `beta` channel offers (the
//      `wrapper.json` kept with that version) and stops if it is this one;
//   2. leaves the OS alone, with a notice, when this wrapper was pulled back
//      by hand (desktop-publish.mjs `hold.json`), or when production shipped
//      an older commit than the one beta's version was built from (a
//      rollback: installs never move to an older version);
//   3. otherwise takes the newest kept signed build of this wrapper and
//      publishes it to beta (desktop-publish.mjs `release`). A
//      build older than what beta offers can't be published, and fails.
//
// The job names the `production` environment, which is what lets it write
// production's bucket.
//
// No signed build of the wrapper has two meanings. While a run that signs one is
// still going (Desktop release, or the Deploy staging it follows), the build is
// only late: the OS keeps the version it has, with a warning, and the next Deploy
// production publishes it. A production deploy soon after a merge always races the
// signing, and a Mac can take an hour to come (2026-12-22). `late=true` goes to
// GITHUB_OUTPUT, so the alert job neither raises an alert nor closes one. With no
// such run (the artifact expired after 90 days, or the signing was lost), the step
// fails for that OS, which emails the owner. One OS failing never stops the others.
//
// Env: SHA (the shipped commit), TREE (a checkout of it, read only), DESKTOP_BUCKET,
// CLOUD_RUN_PROVIDER, CLOUD_RUN_DEPLOYER, GITHUB_TOKEN (`actions: read`),
// GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID.
//
// Unit tests: scripts/ci/__tests__/desktop-production.test.mjs.

import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { fingerprint as fingerprintOf } from "./desktop-fingerprint.mjs";
import { OS_FEED, gcloudFor, heldWrapper, offeredWrapper, release } from "./desktop-publish.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { trustedArtifact } from "./lib/trusted-artifact.mjs";
import { OSES, commitCount, signedName } from "./plan-desktop-release.mjs";

/** Which OSes production's beta channel doesn't yet give this wrapper, with the version it offers. */
export async function outdated({ gcloud, bucket, fingerprint }) {
  const out = [];
  for (const os of OSES) {
    const { version, fingerprint: current } = await offeredWrapper(gcloud, bucket, OS_FEED[os], "beta");
    if (current !== fingerprint) out.push({ os, version });
  }
  return out;
}

/**
 * The workflows whose unfinished runs can still sign a wrapper: Deploy staging, and the Desktop release that
 * follows it. In that order, so a deploy that ends between the two reads is seen as its release.
 */
const SIGNING_WORKFLOWS = ["deploy-staging.yml", "desktop-release.yml"];

/**
 * The page of an unfinished automatic run on `main` that signs production builds, or will start the run
 * that does; null when there is none. A run by hand signs only what it was asked for, so it doesn't count.
 * It may sign a newer commit's wrapper; that is still the build the next Deploy production publishes.
 * A page of 100, because a re-run keeps its place in the list: by its first start, days back.
 */
export async function signingUnderWay({ repo, token, fetchImpl = fetch, retryOptions }) {
  for (const workflow of SIGNING_WORKFLOWS) {
    const { ok, status, data } = await ghRequest({
      token,
      fetchImpl,
      path: `/repos/${repo}/actions/workflows/${workflow}/runs?branch=main&event=workflow_run&per_page=100`,
      retry: true,
      retryOptions,
    });
    if (!ok || !Array.isArray(data?.workflow_runs)) throw new Error(`GitHub answered ${status} for ${workflow}'s runs`);
    const run = data.workflow_runs.find((r) => r.status !== "completed");
    if (run) return run.html_url;
  }
  return null;
}

/** The commit count a version was built at: its patch (plan-desktop-release.mjs `versionFor`). */
const builtAt = (version) => Number(String(version).split(".")[2]);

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
  signIn = deployerAccessToken,
  makeGcloud = gcloudFor,
  fetchArtifact = download,
  publish = release,
  find = trustedArtifact,
  count = commitCount,
  underWay = signingUnderWay,
  output = (line) => env.GITHUB_OUTPUT && appendFileSync(env.GITHUB_OUTPUT, `${line}\n`),
  fingerprint = fingerprintOf,
  temp = () => mkdtempSync(path.join(tmpdir(), "desktop-production-")),
}) {
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const token = requireEnv("GITHUB_TOKEN", { env });
  const sha = requireEnv("SHA", { env });
  const wrapper = fingerprint({ root: env.TREE ?? "." });

  const bucket = requireEnv("DESKTOP_BUCKET", { env });
  const gcloud = makeGcloud({
    token: await signIn({ provider: requireEnv("CLOUD_RUN_PROVIDER", { env }), serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER", { env }) }),
  });
  const todo = await outdated({ gcloud, bucket, fingerprint: wrapper });
  if (todo.length === 0) {
    log(`Frapp's desktop app already has wrapper ${wrapper} on beta on every OS; nothing to release.`);
    return 0;
  }
  if ((await heldWrapper(gcloud, bucket)) === wrapper) {
    log(`::notice::Wrapper ${wrapper} was pulled back by hand, so it stays off Frapp until it changes (docs/ops/deployment/desktop-releases.md).`);
    return 0;
  }
  const shipped = await count({ sha, repository: repo, token, fetchImpl });

  let failed = false;
  const root = temp();
  for (const { os, version } of todo) {
    try {
      if (version !== null && builtAt(version) > shipped) {
        log(`::notice::Production shipped an older commit than Frapp ${version} on ${os} was built from (a rollback), so ${os} stays on it.`);
        continue;
      }
      const artifact = await find({
        name: signedName(os, wrapper),
        repository: repo,
        repositoryId: requireEnv("GITHUB_REPOSITORY_ID", { env }),
        token,
        fetchImpl,
      });
      if (!artifact) {
        const missing = `No signed Frapp build of wrapper ${wrapper} for ${os} is kept (${signedName(os, wrapper)}), so ${os} stays on ${version ?? "nothing"}.`;
        const signing = await underWay({ repo, token, fetchImpl });
        if (signing) {
          log(`::warning::${missing} One is still coming: ${signing} hasn't finished. The next Deploy production publishes what it signs.`);
          output("late=true");
          continue;
        }
        failed = true;
        log(
          `::error::${missing} Nothing running will sign it. The next staging deploy does, or sooner, re-run the failed jobs of the last ` +
            `Desktop release that failed; the next Deploy production then publishes it. To release ${sha} by hand now: ` +
            `docs/ops/deployment/desktop-releases.md, When Deploy production has no signed build.`,
        );
        continue;
      }
      const dir = path.join(root, os);
      mkdirSync(dir, { recursive: true });
      await fetchArtifact({ artifact, repo, dir, token });
      const result = await publish({ bucket, dir, platforms: os, channels: ["beta"], gcloud, log });
      if (result.skipped.length > 0) {
        failed = true;
        log(
          `::error::The kept build of wrapper ${wrapper} for ${os} is ${result.version}, older than what beta offers, so ${os} stays on ${version}. ` +
            `Release ${sha} by hand (docs/ops/deployment/desktop-releases.md, Releasing by hand).`,
        );
        continue;
      }
      log(`Frapp ${result.version} is out to beta on ${os}. Everyone else gets it at Promote.`);
    } catch (error) {
      failed = true;
      log(`::error::Frapp's desktop app was not released on ${os}: ${error.message}`);
    }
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
