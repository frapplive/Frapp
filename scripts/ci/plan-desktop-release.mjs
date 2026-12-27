#!/usr/bin/env node
// Decides what a Desktop release run builds and signs (#6409).
//
// AUTOMATIC RUNS follow every merge whose CI passed, for that commit. Per OS,
// they build and sign Frapp unless the newest signed build kept for that OS is
// already of this commit's desktop wrapper (its fingerprint,
// scripts/ci/desktop-fingerprint.mjs). Nothing is published: Deploy production
// takes the kept build (scripts/ci/desktop-production.mjs). A commit that
// changes no wrapper input builds nothing.
//
// MANUAL RUNS (`action: release`) build the OSes they name, every time, from
// `main`'s tip or a commit of `main` they name, and publish to beta.
//
// THE KEPT BUILDS ARE ACTIONS ARTIFACTS, kept 90 days, two per OS from one run:
//   desktop-production-signed-<os>-<fingerprint>  the signed files
//   desktop-production-newest-<os>                its record; the newest one of
//                                                 this name is the last build
// "Newest", and not only "one is kept", because of a revert: when an earlier
// wrapper comes back, its kept build has a lower version than the one installs
// already have, and they never move down. The last build is then of another
// wrapper, so this one is built again with a higher version. Only an artifact
// uploaded by this repository's own run on `main` counts
// (lib/trusted-artifact.mjs). An expired one costs a rebuild, never a wrong
// release.
//
// THE VERSION is apps/desktop/package.json's major.minor and, as its patch,
// the number of commits in the released commit's history. `main` only moves
// forward, so a later commit always gets a higher version, which
// electron-updater needs, and nobody raises a version by hand. A retried run
// of one commit gets the same version, which desktop-publish.mjs allows until
// a channel names it. (Windows caps each version part at 65535.)
//
// Env:
//   MODE                  auto (after CI passed on main) or release (by hand)
//   PLATFORMS             release only: all, mac, windows or linux
//   SHA                   the commit; it must be on `main`
//   TREE                  a checkout of it; read, never run
//   GITHUB_TOKEN          reads the artifact list, the commit count and `main` (`actions: read`, `contents: read`)
//   GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY
//
// Unit tests: scripts/ci/__tests__/plan-desktop-release.test.mjs.

import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

import { fingerprint as fingerprintOf } from "./desktop-fingerprint.mjs";
import { GITHUB_API, githubHeaders } from "./lib/github.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { trustedArtifact } from "./lib/trusted-artifact.mjs";

// Linux (#6550) is an AppImage. Nothing signs one: no store or system checks
// a Linux app's publisher, so its leg packages and publishes with no secret.
export const OSES = ["mac", "windows", "linux"];
// An Intel Mac, though the app is for both kinds: `macos-latest` is an Apple silicon one, and GitHub runs
// short of those (#9258). It drops a job it has no machine for after 15 minutes: 39 of our 152 from
// 2026-12-25 to 12-27. desktop-build.yml packages on the same machines, so a pull request tries them.
export const RUNNERS = { mac: "macos-26-intel", windows: "windows-latest", linux: "ubuntu-latest" };
const SHA = /^[0-9a-f]{40}$/;

export const signedName = (os, fingerprint) => `desktop-production-signed-${os}-${fingerprint}`;
export const newestName = (os) => `desktop-production-newest-${os}`;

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
 * Throws unless `sha` is on `main`: the run signs whatever it checks out. A
 * commit id can name a fork's commit, and a CI run of a tag named `main` says
 * its branch is `main`. `main` is read as a branch for the same reason: the
 * bare name in a comparison would mean the tag.
 */
export async function assertOnMain({ sha, repository, token, fetchImpl = fetch, sleep }) {
  const get = async (path, what) => {
    const res = await fetchWithRetry(`${GITHUB_API}/repos/${repository}/${path}`, { headers: githubHeaders({ token }) }, { fetchImpl, sleep });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} ${what}`);
    return res.json();
  };
  const tip = (await get("git/ref/heads/main", "reading the main branch")).object?.sha;
  if (!SHA.test(tip ?? "")) throw new Error("GitHub gave no commit for the main branch.");
  const { status } = await get(`compare/${sha}...${tip}`, `comparing ${sha} with main`);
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
 * The run's matrix: `{ entries, reasons }`. `entries` are the builds to sign,
 * `{ os, runner }`. An automatic run asks `runOf(name)`, the id of the run
 * that uploaded the newest trusted artifact of that name, or null.
 */
export async function plan({ mode, platforms, fingerprint, runOf }) {
  const entries = [];
  const reasons = [];
  if (mode === "release") {
    const oses = OSES.includes(platforms) ? [platforms] : OSES;
    for (const os of oses) entries.push({ os, runner: RUNNERS[os] });
    reasons.push(`Built by hand: ${oses.join(" and ")}, published to beta.`);
    return { entries, reasons };
  }
  for (const os of OSES) {
    const signed = await runOf(signedName(os, fingerprint));
    if (signed !== null && signed === (await runOf(newestName(os)))) {
      reasons.push(`${os}: the newest signed build is of this wrapper, and is kept for Deploy production.`);
      continue;
    }
    entries.push({ os, runner: RUNNERS[os] });
    reasons.push(
      signed === null
        ? `${os}: no signed build of this wrapper is kept, so one is built for Deploy production.`
        : `${os}: this wrapper came back after another one was built, so it is built again with a higher version.`,
    );
  }
  return { entries, reasons };
}

export async function main({
  env,
  fetchImpl = fetch,
  sleep,
  write = appendFileSync,
  log = console.log,
  readFile = readFileSync,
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
    await assertOnMain({ sha, repository, token, fetchImpl, sleep });
    const fingerprint = fingerprintTree({ root: tree });
    const packageVersion = JSON.parse(readFile(path.join(tree, "apps/desktop/package.json"), "utf8")).version;
    const version = versionFor(packageVersion, await commitCount({ sha, repository, token, fetchImpl, sleep }));
    const planned = await plan({
      mode,
      platforms: env.PLATFORMS,
      fingerprint,
      runOf: async (name) => {
        const artifact = await trustedArtifact({ name, repository, repositoryId: env.GITHUB_REPOSITORY_ID, token, fetchImpl, sleep });
        return artifact?.workflow_run.id ?? null;
      },
    });
    result = { fingerprint, version, ...planned };
  } catch (error) {
    log(`::error::Couldn't plan the desktop release: ${error.message}. Run it again.`);
    return 1;
  }
  if (env.GITHUB_OUTPUT) {
    write(
      env.GITHUB_OUTPUT,
      [
        `sha=${sha}`,
        `fingerprint=${result.fingerprint}`,
        `version=${result.version}`,
        `entries=${JSON.stringify(result.entries)}`,
        `build=${result.entries.length > 0}`,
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
