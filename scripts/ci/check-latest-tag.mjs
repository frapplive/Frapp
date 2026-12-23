// Refuses unless DEPLOY_SHA is still what production serves: the commit the latest `v*` tag is on.
//
// Deploy production's `app-review-seed` runs it before it writes production's database. That job
// can sit in line for a machine while a later deploy ships and tags another commit. The iPhone
// build it seeds for is then refused by the same rule (`_mobile-build.yml`), and a seed with no
// new build would reset the chapter a reviewer may be signed in to (#8243).
//
// The checkout must hold the `v*` tags. Env: DEPLOY_SHA.
//
// Unit tests: scripts/ci/__tests__/check-latest-tag.test.mjs.

import { execFileSync } from "node:child_process";

import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { latestReleaseTag } from "./lib/release-tag.mjs";

/** What stops `sha` being production's commit, or null when it is. */
export function latestTagProblem({ sha, git }) {
  const latest = latestReleaseTag({ git });
  if (!latest.ok) return `Can't tell what production serves: ${latest.error}.`;
  let tagged;
  try {
    tagged = git(["rev-parse", `${latest.tag}^{commit}`]).trim();
  } catch (error) {
    return `Can't read the commit ${latest.tag} is on: ${error.message}`;
  }
  return tagged === sha ? null : `The latest tag, ${latest.tag}, is on ${tagged}, not ${sha}: production has shipped another commit since this run.`;
}

export function main({ env = process.env, git = (args) => execFileSync("git", args, { encoding: "utf8" }), log = console.log } = {}) {
  const sha = requireEnv("DEPLOY_SHA", { env });
  const problem = latestTagProblem({ sha, git });
  log(problem ? `::error::${problem}` : `${sha} is the latest tag.`);
  return problem ? 1 : 0;
}

if (isInvokedDirectly(import.meta.url)) process.exitCode = main();
