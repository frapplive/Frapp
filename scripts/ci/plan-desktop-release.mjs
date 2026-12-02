#!/usr/bin/env node
// Decides what a Desktop release run builds, signs and publishes (#6409).
//
// AUTOMATIC RUNS follow every successful Deploy staging, for the commit it
// shipped. They compare the desktop wrapper's fingerprint
// (scripts/ci/desktop-fingerprint.mjs) with what is out, per OS:
//   - Frapp Staging is built, signed and given to everyone (beta and latest)
//     on each OS whose `latest` channel offers another wrapper (read from
//     staging's bucket: the `wrapper.json` kept with the version it offers).
//     So a revert to an earlier wrapper ships too, under a new, higher
//     version. A wrapper pulled back by hand (`hold.json`) is left alone.
//   - Frapp, the production app, is built and signed beside each of those,
//     and on each OS that has no signed production build of this fingerprint
//     kept, but not published: Deploy production publishes it later, inside
//     the approval it already has (scripts/ci/desktop-production.mjs).
//     Production's GitHub environment would cost a second approval click
//     here.
// A commit that changes no wrapper input builds nothing.
//
// MANUAL RUNS (`action: release`) build the app and OSes they name, every
// time, from `main`'s tip or a commit of `main` they name, and publish to beta.
//
// THE KEPT PRODUCTION BUILDS ARE ACTIONS ARTIFACTS, as for the phone's
// Staging app (plan-staging-app.mjs, whose header says why):
// `desktop-production-signed-<os>-<fingerprint>`, the signed files, kept 90
// days. Only one uploaded by this repository's own run on `main` counts, and
// the newest wins. An expired one costs a rebuild, never a wrong release.
//
// THE VERSION is apps/desktop/package.json's major.minor and, as its patch,
// the number of commits in the released commit's history. `main` only moves
// forward, so a later commit always gets a higher version, which
// electron-updater needs, and nobody raises a version by hand. A retried run
// of one commit gets the same version, which desktop-publish.mjs allows until
// a channel names it. (Windows caps each version part at 65535.)
//
// Env:
//   MODE                  auto (after a staging deploy) or release (by hand)
//   ENVIRONMENT, PLATFORMS  release only: the app (staging or production) and all, mac, windows or linux
//   SHA                   the commit; by hand it must be on `main`
//   TREE                  a checkout of it; read, never run
//   GITHUB_TOKEN          reads the artifact list, the commit count and `main` (`actions: read`, `contents: read`)
//   DESKTOP_BUCKET, CLOUD_RUN_PROVIDER, CLOUD_RUN_DEPLOYER  auto only: staging's bucket, read as staging's deployer
//   GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY
//
// Unit tests: scripts/ci/__tests__/plan-desktop-release.test.mjs.

import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

import { fingerprint as fingerprintOf } from "./desktop-fingerprint.mjs";
import { gcloudFor, heldWrapper, offeredWrapper } from "./desktop-publish.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { GITHUB_API, githubHeaders } from "./lib/github.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { trustedArtifact } from "./plan-staging-app.mjs";

// Linux (#6550) is an AppImage. Nothing signs one: no store or system checks
// a Linux app's publisher, so its leg packages and publishes with no secret.
export const OSES = ["mac", "windows", "linux"];
export const RUNNERS = { mac: "macos-latest", windows: "windows-latest", linux: "ubuntu-latest" };
const SHA = /^[0-9a-f]{40}$/;

export const signedName = (os, fingerprint) => `desktop-production-signed-${os}-${fingerprint}`;
/** The feed each OS's installs read (desktop-publish.mjs FEED_FILES). */
export const FEEDS = { mac: "latest-mac.yml", windows: "latest.yml", linux: "latest-linux.yml" };

/** How many commits `sha`'s history holds: the last page of a one-per-page listing. */
export async function commitCount({ sha, repository, token, fetchImpl = fetch, sleep }) {
  const url = `${GITHUB_API}/repos/${repository}/commits?sha=${sha}&per_page=1`;
  const res = await fetchWithRetry(url, { headers: githubHeaders({ token }) }, { fetchImpl, sleep });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${sha}'s history`);
  const link = res.headers.get("link") ?? "";
  const last = /[?&]page=(\d+)>;\s*rel="last"/.exec(link);
  if (last) return Number(last[1]);
  const body = await res.json();
  if (Array.isArray(body) && body.length === 1 && !/rel="next"/.test(link)) return 1;
  throw new Error(`Couldn't count ${sha}'s history from GitHub's answer.`);
}

/**
 * Throws unless `sha` is on `main`: a run by hand signs whatever it checks
 * out, and a commit id can name a fork's commit too.
 */
export async function assertOnMain({ sha, repository, token, fetchImpl = fetch, sleep }) {
  const url = `${GITHUB_API}/repos/${repository}/compare/${sha}...main`;
  const res = await fetchWithRetry(url, { headers: githubHeaders({ token }) }, { fetchImpl, sleep });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} comparing ${sha} with main`);
  const { status } = await res.json();
  if (status !== "ahead" && status !== "identical") throw new Error(`${sha} is not a commit of main (${status}).`);
}

/** major.minor from package.json's version, and the count as the patch. */
export function versionFor(packageVersion, count) {
  const match = /^(\d+)\.(\d+)\.\d+$/.exec(packageVersion ?? "");
  if (!match) throw new Error(`apps/desktop/package.json's version "${packageVersion}" is not like 0.1.0.`);
  if (!Number.isInteger(count) || count < 1 || count > 65535) throw new Error(`${count} can't be a version's patch.`);
  return `${match[1]}.${match[2]}.${count}`;
}

/**
 * The run's matrix: `{ entries, publish, reasons }`. `entries` are the builds
 * to sign, `{ variant, os, runner }`; `publish` is the app this run publishes,
 * or "". An automatic run asks `offered(os)`, the wrapper Frapp Staging's
 * `latest` gives that OS (null when none is recorded), `held`, the wrapper
 * pulled back by hand (or null), and `has(name)`, whether a trusted kept
 * build of that name exists.
 */
export async function plan({ mode, environment, platforms, fingerprint, offered, held, has }) {
  const entries = [];
  const reasons = [];
  if (mode === "release") {
    const variant = environment === "production" ? "production" : "staging";
    const oses = OSES.includes(platforms) ? [platforms] : OSES;
    for (const os of oses) entries.push({ variant, os, runner: RUNNERS[os] });
    reasons.push(`Built by hand: ${variant}, ${oses.join(" and ")}, published to beta.`);
    return { entries, publish: variant, reasons };
  }
  const fresh = [];
  for (const os of OSES) {
    if ((await offered(os)) === fingerprint) {
      reasons.push(`Frapp Staging on ${os}: this wrapper is already out.`);
    } else if (held === fingerprint) {
      reasons.push(`Frapp Staging on ${os}: this wrapper was pulled back by hand, so it stays off until it changes.`);
    } else {
      fresh.push(os);
      entries.push({ variant: "staging", os, runner: RUNNERS[os] });
      reasons.push(`Frapp Staging on ${os}: latest offers another wrapper, so this one is built and given to everyone.`);
    }
  }
  for (const os of OSES) {
    if (fresh.includes(os)) {
      entries.push({ variant: "production", os, runner: RUNNERS[os] });
      reasons.push(`Frapp on ${os}: built and signed beside it, at the same version, for Deploy production to publish.`);
    } else if (await has(signedName(os, fingerprint))) {
      reasons.push(`Frapp on ${os}: a signed build of this wrapper is kept for Deploy production.`);
    } else {
      entries.push({ variant: "production", os, runner: RUNNERS[os] });
      reasons.push(`Frapp on ${os}: no signed build of this wrapper is kept, so one is built for Deploy production (not published here).`);
    }
  }
  return { entries, publish: entries.some((e) => e.variant === "staging") ? "staging" : "", reasons };
}

export async function main({
  env,
  fetchImpl = fetch,
  sleep,
  write = appendFileSync,
  log = console.log,
  readFile = readFileSync,
  signIn = deployerAccessToken,
  makeGcloud = gcloudFor,
  fingerprint: fingerprintTree = fingerprintOf,
}) {
  const mode = env.MODE;
  const sha = env.SHA ?? "";
  if (mode !== "auto" && mode !== "release") {
    log(`::error::MODE must be auto or release; got '${mode}'.`);
    return 1;
  }
  if (!SHA.test(sha)) {
    log(`::error::'${sha}' is not a full commit id.`);
    return 1;
  }
  const repository = env.GITHUB_REPOSITORY;
  const token = env.GITHUB_TOKEN;
  let result;
  try {
    const tree = env.TREE ?? ".";
    if (mode === "release") await assertOnMain({ sha, repository, token, fetchImpl, sleep });
    const fingerprint = fingerprintTree({ root: tree });
    const packageVersion = JSON.parse(readFile(path.join(tree, "apps/desktop/package.json"), "utf8")).version;
    const version = versionFor(packageVersion, await commitCount({ sha, repository, token, fetchImpl, sleep }));
    let offered = null;
    let held = null;
    if (mode === "auto") {
      const bucket = env.DESKTOP_BUCKET;
      if (!bucket || !env.CLOUD_RUN_PROVIDER || !env.CLOUD_RUN_DEPLOYER) {
        throw new Error("an automatic run needs DESKTOP_BUCKET, CLOUD_RUN_PROVIDER and CLOUD_RUN_DEPLOYER");
      }
      const gcloud = makeGcloud({ token: await signIn({ provider: env.CLOUD_RUN_PROVIDER, serviceAccount: env.CLOUD_RUN_DEPLOYER }) });
      offered = async (os) => (await offeredWrapper(gcloud, bucket, FEEDS[os])).fingerprint;
      held = await heldWrapper(gcloud, bucket);
    }
    const planned = await plan({
      mode,
      environment: env.ENVIRONMENT,
      platforms: env.PLATFORMS,
      fingerprint,
      offered,
      held,
      has: async (name) =>
        (await trustedArtifact({ name, repository, repositoryId: env.GITHUB_REPOSITORY_ID, token, fetchImpl, sleep })) !== null,
    });
    result = { fingerprint, version, ...planned };
  } catch (error) {
    log(`::error::Couldn't plan the desktop release: ${error.message}. Run it again.`);
    return 1;
  }
  const variants = [...new Set(result.entries.map((e) => e.variant))];
  if (env.GITHUB_OUTPUT) {
    write(
      env.GITHUB_OUTPUT,
      [
        `sha=${sha}`,
        `fingerprint=${result.fingerprint}`,
        `version=${result.version}`,
        `entries=${JSON.stringify(result.entries)}`,
        `variants=${JSON.stringify(variants)}`,
        `build=${result.entries.length > 0}`,
        `publish=${result.publish}`,
        "",
      ].join("\n"),
    );
  }
  const lines = [
    `### Desktop release: wrapper \`${result.fingerprint}\`, version ${result.version}`,
    "",
    ...result.reasons.map((reason) => `- ${reason}`),
    "",
  ];
  if (env.GITHUB_STEP_SUMMARY) write(env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  else log(lines.join("\n"));
  return 0;
}

if (isInvokedDirectly(import.meta.url)) {
  process.exitCode = await main({ env: process.env });
}
