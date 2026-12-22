#!/usr/bin/env node

// The version Deploy production is about to ship, before it is tagged (#7339).
//
// `release.yml` mints `vX.Y.Z` once the commit is live, which is too late for
// the web build to carry its own version to the foot of Settings. So `validate`
// asks here, by release.yml's rule: a commit that already carries the newest tag
// keeps it, and any other takes the next one. Only what Settings says rests on
// the answer: the tag is still release.yml's, and a failure here leaves the
// version out of the build.
//
// Env: DEPLOY_SHA, BUMP, GITHUB_REPOSITORY, GITHUB_TOKEN. Output: `version`.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { latestReleaseTag } from "./lib/release-tag.mjs";
import { resolveReleaseBump } from "./resolve-release-bump.mjs";

export async function nextReleaseVersion({ sha, bump, git, ...github }) {
  const latest = latestReleaseTag({ git });
  if (!latest.ok) throw new Error(latest.error);
  const current = latest.tag.slice(1);
  const tagged = git(["tag", "--points-at", sha]).split("\n");
  if (tagged.includes(latest.tag)) return current;
  const { version } = await resolveReleaseBump({
    ...github,
    currentVersion: current,
    subjects: git(["log", "--format=%s", `${latest.tag}..${sha}`])
      .split("\n")
      .filter(Boolean),
    override: bump || "auto",
  });
  return version;
}

async function main() {
  const version = await nextReleaseVersion({
    sha: requireEnv("DEPLOY_SHA"),
    bump: process.env.BUMP,
    repo: requireEnv("GITHUB_REPOSITORY"),
    token: requireEnv("GITHUB_TOKEN"),
    git: (args) => execFileSync("git", args, { encoding: "utf8" }),
  });
  console.log(`This ship will be ${version}.`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::warning::The web build won't show its version: ${error.message}`);
    process.exitCode = 1;
  });
}
