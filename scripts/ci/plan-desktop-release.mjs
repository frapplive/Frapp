#!/usr/bin/env node
// Decides what a Desktop release run builds, signs and publishes (#6409).
//
// AUTOMATIC RUNS follow every successful Deploy staging, for the commit it
// shipped. They compare the desktop wrapper's fingerprint
// (scripts/ci/desktop-fingerprint.mjs) with what is already out, per OS:
//   - Frapp Staging is built, signed and given to everyone (beta and latest)
//     on each OS whose staging release of this fingerprint isn't recorded.
//   - Frapp, the production app, is built and signed too, on each OS that has
//     no signed production build of this fingerprint kept, but not published:
//     Deploy production publishes it later, inside the approval it already
//     has (scripts/ci/desktop-production.mjs). Production's GitHub
//     environment would cost a second approval click here.
// A commit that changes no wrapper input builds nothing.
//
// MANUAL RUNS (`action: release`) build the app and OSes they name, every
// time, and publish to beta, as before.
//
// THE RECORDS ARE ACTIONS ARTIFACTS, as for the phone's Staging app
// (plan-staging-app.mjs, whose header says why): `desktop-staging-released-
// <os>-<fingerprint>`, uploaded once a staging release is out, and
// `desktop-production-signed-<os>-<fingerprint>`, the signed production files
// themselves. Both live 90 days. Only an artifact uploaded by this
// repository's own run on `main` counts. An expired record costs one rebuild
// of the same wrapper under a new version, never a wrong release.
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
//   ENVIRONMENT, PLATFORMS  release only: the app (staging or production) and all, mac or windows
//   SHA                   the commit
//   TREE                  a checkout of it; read, never run
//   GITHUB_TOKEN          reads the artifact list and the commit count (`actions: read`, `contents: read`)
//   GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY
//
// Unit tests: scripts/ci/__tests__/plan-desktop-release.test.mjs.

import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

import { fingerprint as fingerprintOf } from "./desktop-fingerprint.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { isTrustedMarker } from "./plan-staging-app.mjs";

export const OSES = ["mac", "windows"];
export const RUNNERS = { mac: "macos-latest", windows: "windows-latest" };
const SHA = /^[0-9a-f]{40}$/;

export const releasedName = (os, fingerprint) => `desktop-staging-released-${os}-${fingerprint}`;
export const signedName = (os, fingerprint) => `desktop-production-signed-${os}-${fingerprint}`;

const headers = (token) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

/**
 * The newest live artifact named `name` that this repository's own run on
 * `main` uploaded, or null. Throws when the list can't be read.
 */
export async function trustedArtifact({ name, repository, repositoryId, token, fetchImpl = fetch, sleep }) {
  const url = `https://api.github.com/repos/${repository}/actions/artifacts?name=${encodeURIComponent(name)}&per_page=100`;
  const res = await fetchWithRetry(url, { headers: headers(token) }, { fetchImpl, sleep });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for the artifact list`);
  const body = await res.json();
  const trusted = (body.artifacts ?? []).filter((a) => a.name === name && isTrustedMarker(a, repositoryId));
  trusted.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return trusted[0] ?? null;
}

/** How many commits `sha`'s history holds: the last page of a one-per-page listing. */
export async function commitCount({ sha, repository, token, fetchImpl = fetch, sleep }) {
  const url = `https://api.github.com/repos/${repository}/commits?sha=${sha}&per_page=1`;
  const res = await fetchWithRetry(url, { headers: headers(token) }, { fetchImpl, sleep });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${sha}'s history`);
  const link = res.headers.get("link") ?? "";
  const last = /[?&]page=(\d+)>;\s*rel="last"/.exec(link);
  if (last) return Number(last[1]);
  const body = await res.json();
  if (Array.isArray(body) && body.length === 1 && !/rel="next"/.test(link)) return 1;
  throw new Error(`Couldn't count ${sha}'s history from GitHub's answer.`);
}

/** major.minor from package.json's version, and the count as the patch. */
export function versionFor(packageVersion, count) {
  const match = /^(\d+)\.(\d+)\.\d+$/.exec(packageVersion ?? "");
  if (!match) throw new Error(`apps/desktop/package.json's version "${packageVersion}" is not like 0.1.0.`);
  if (!Number.isInteger(count) || count < 1 || count > 65535) throw new Error(`${count} can't be a version's patch.`);
  return `${match[1]}.${match[2]}.${count}`;
}

/**
 * The run's matrix: `{ entries, publish }`. `entries` are the builds to sign,
 * `{ variant, os, runner }`; `publish` is the app this run publishes, or "".
 * `has(name)` answers whether a trusted record of that name exists, and is
 * asked only by an automatic run.
 */
export async function plan({ mode, environment, platforms, fingerprint, has }) {
  const entries = [];
  const reasons = [];
  if (mode === "release") {
    const variant = environment === "production" ? "production" : "staging";
    const oses = platforms === "mac" || platforms === "windows" ? [platforms] : OSES;
    for (const os of oses) entries.push({ variant, os, runner: RUNNERS[os] });
    reasons.push(`Built by hand: ${variant}, ${oses.join(" and ")}, published to beta.`);
    return { entries, publish: variant, reasons };
  }
  for (const os of OSES) {
    if (await has(releasedName(os, fingerprint))) {
      reasons.push(`Frapp Staging on ${os}: this wrapper is already out.`);
    } else {
      entries.push({ variant: "staging", os, runner: RUNNERS[os] });
      reasons.push(`Frapp Staging on ${os}: the wrapper changed, so it is built and given to everyone.`);
    }
  }
  for (const os of OSES) {
    if (await has(signedName(os, fingerprint))) {
      reasons.push(`Frapp on ${os}: a signed build of this wrapper is kept for Deploy production.`);
    } else {
      entries.push({ variant: "production", os, runner: RUNNERS[os] });
      reasons.push(`Frapp on ${os}: built and signed for Deploy production to publish (not published here).`);
    }
  }
  return { entries, publish: entries.some((e) => e.variant === "staging") ? "staging" : "", reasons };
}

export async function main({ env, fetchImpl = fetch, sleep, write = appendFileSync, log = console.log, readFile = readFileSync }) {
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
    const fingerprint = fingerprintOf({ root: tree });
    const packageVersion = JSON.parse(readFile(path.join(tree, "apps/desktop/package.json"), "utf8")).version;
    const version = versionFor(packageVersion, await commitCount({ sha, repository, token, fetchImpl, sleep }));
    const planned = await plan({
      mode,
      environment: env.ENVIRONMENT,
      platforms: env.PLATFORMS,
      fingerprint,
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
