#!/usr/bin/env node

// Choose the commit a production deploy ships when its `sha` input is empty
// (#3114), and which one `deploy-on-merge.mjs` ships: the newest commit on `main` whose required checks passed, newer
// than what production runs now.
//
// Until #8663 a commit also had to have been deployed to staging and verified
// there. What production's own run covers of that, and what it doesn't:
// frapp-internal/database/how-migrations-ship.mdx § Production: one path, two scopes.
//
// A pasted SHA never comes through here. This script only picks the commit;
// `validate-deploy-sha.mjs` then validates the pick exactly as it validates a
// pasted one, in the next step of the same unscoped `validate` job. "Green" is
// that script's `validateDeploySha`, imported rather than restated: the same
// `ALL_REQUIRED_CHECKS` roster, the same narrowing to the jobs the commit's own
// workflows define, the same refusal of cancelled and missing checks.
//
// The pick, its subject, and every newer commit it skipped (with the reason)
// go to the step summary, which exists before GitHub asks anyone to approve the
// `production` environment. That is #1340's rule, the artifact is named before
// anything ships, kept for a commit nobody pasted.
//
// ── The floor: never resolve a rollback ─────────────────────────────────────
// Candidates are the commits newer than production's latest release tag, by
// `lib/release-tag.mjs`'s rule, which is `release.yml`'s own (not `git
// describe`: `v0.1.0`–`v0.6.0` sit on history that is not an ancestor of
// `main`). A tag means "this is what is live", so a commit at or behind it
// would roll production back, and an empty input must never do that. No tag,
// a top tag that isn't `vX.Y.Z`, or one that isn't an ancestor of `main` all
// leave "newer than production" without a meaning, and all refuse: paste a
// SHA. One case still gets past the floor, a live ship whose tag failed.
// Production then runs a commit newer than its newest tag, `deploy-outcome`
// and `production-release-pin.yml` both go red, and the summary names the
// floor so the approver can see it.
//
// After a rollback the floor is no protection. Rolling production back to an
// older commit through Deploy production tags that commit with a higher
// version, so the latest release sits behind an earlier one on `main`, and
// every commit above it, the rolled-back change included, is a candidate
// again. Whether a revert has merged since is something only the operator
// knows, so the resolver refuses while any release on `main` is newer than
// production's (`releasesAhead`): paste the SHA. It clears once a ship past
// that release is tagged.
//
// Unit tests: `scripts/ci/__tests__/resolve-deploy-sha.test.mjs`.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { ALL_REQUIRED_CHECKS } from "./lib/required-checks.mjs";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { latestReleaseTag, RELEASE_TAG_PATTERN } from "./lib/release-tag.mjs";
import { isFullSha, validateDeploySha } from "./validate-deploy-sha.mjs";

/** How many commits above the floor the walk reads before it gives up. */
export const MAX_CANDIDATES = 50;

const short = (sha) => sha.slice(0, 12);

function defaultGit(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: "pipe" });
}

/** Production's latest release tag and its commit, or `{error}`. */
export function releaseFloor({ git = defaultGit }) {
  const latest = latestReleaseTag({ git });
  if (!latest.ok) return { tag: latest.tag, sha: null, error: latest.error };
  try {
    return { tag: latest.tag, sha: git(["rev-parse", `${latest.tag}^{commit}`]).trim(), error: null };
  } catch (error) {
    return { tag: latest.tag, sha: null, error: `${latest.tag} does not name a commit here: ${error.message}` };
  }
}

/**
 * The vX.Y.Z tags on `mainRef` whose commits are strictly newer than
 * `floorSha`: releases production has been rolled back behind. Empty in the
 * ordinary case, where the latest release is also the newest on `main`.
 */
export function releasesAhead({ floorSha, mainRef, git = defaultGit }) {
  const tags = git(["tag", "--list", "v*", "--contains", floorSha])
    .split("\n")
    .map((t) => t.trim())
    .filter((t) => RELEASE_TAG_PATTERN.test(t));
  return tags.filter((tag) => {
    const tagged = git(["rev-parse", `${tag}^{commit}`]).trim();
    if (tagged === floorSha) return false;
    try {
      git(["merge-base", "--is-ancestor", tagged, mainRef]);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * `main`'s first-parent commits newer than `floorSha`, newest first, at most
 * `limit` of them. Each is `{sha, subject}`.
 */
export function commitsAbove({ mainRef, floorSha, limit, git = defaultGit }) {
  const out = git([
    "log",
    "--first-parent",
    `--max-count=${limit}`,
    "--format=%H%x09%s",
    mainRef,
    `^${floorSha}`,
  ]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, ...subject] = line.split("\t");
      return { sha, subject: subject.join("\t") };
    });
}

/**
 * The whole resolution. Returns `{ok, sha, subject, floor, skipped,
 * truncated, limit}` on success, or `{ok: false, code, reason, floor,
 * skipped}` (plus `truncated` and `limit` once the walk ran). `code` is for
 * `deploy-on-merge.mjs`, which waits on some refusals and alerts on others.
 * `validate` is `validateDeploySha`; tests swap it.
 */
export async function resolveDeploySha({
  repo,
  token,
  mainRef = "origin/main",
  required = ALL_REQUIRED_CHECKS,
  limit = MAX_CANDIDATES,
  git = defaultGit,
  fetchImpl = fetch,
  retryOptions,
  validate = validateDeploySha,
}) {
  const floor = releaseFloor({ git });
  if (floor.error) {
    return {
      ok: false,
      code: "no-floor",
      reason:
        `Production's release tag is unknown (${floor.error}), so an empty \`sha\` could resolve to a ` +
        "rollback. Paste the SHA to deploy.",
      floor,
      skipped: [],
    };
  }
  try {
    git(["merge-base", "--is-ancestor", floor.sha, mainRef]);
  } catch {
    return {
      ok: false,
      code: "no-floor",
      reason:
        `Production's newest tag ${floor.tag} (${short(floor.sha)}) is not an ancestor of ${mainRef}, so ` +
        `"newer than production" has no meaning on main. Paste the SHA to deploy.`,
      floor,
      skipped: [],
    };
  }

  const ahead = releasesAhead({ floorSha: floor.sha, mainRef, git });
  if (ahead.length > 0) {
    return {
      ok: false,
      code: "rolled-back",
      reason:
        `Production's ${floor.tag} (${short(floor.sha)}) is behind ${ahead.join(", ")} on ${mainRef}: production ` +
        "was rolled back. Main still holds what was rolled back unless a revert merged since, so an empty " +
        "`sha` won't choose. Paste the SHA to deploy.",
      floor,
      skipped: [],
    };
  }

  // One more than the limit, to know whether there were more.
  const listed = commitsAbove({ mainRef, floorSha: floor.sha, limit: limit + 1, git });
  const truncated = listed.length > limit;
  const candidates = listed.slice(0, limit);
  if (candidates.length === 0) {
    return {
      ok: false,
      code: "nothing-newer",
      reason: `${mainRef} has nothing newer than production's ${floor.tag} (${short(floor.sha)}). Nothing to deploy.`,
      floor,
      skipped: [],
    };
  }

  const quiet = { log: () => {} };
  const skipped = [];
  for (const commit of candidates) {
    if (!isFullSha(commit.sha)) {
      skipped.push({ ...commit, reason: "git returned something that is not a full SHA" });
      continue;
    }
    const ci = await validate({ sha: commit.sha, repo, token, mainRef, required, git, fetchImpl, retryOptions, logger: quiet });
    if (!ci.ok) {
      skipped.push({ ...commit, reason: ci.reason });
      continue;
    }
    return { ok: true, sha: commit.sha, subject: commit.subject, floor, skipped, truncated, limit };
  }

  const scope = truncated
    ? `the newest ${limit} commits above production's ${floor.tag} (older ones were not read)`
    : `the ${candidates.length} commit${candidates.length === 1 ? "" : "s"} above production's ${floor.tag}`;
  return {
    ok: false,
    code: "none-green",
    reason:
      `None of ${scope} has green required checks. ` +
      `The summary lists why each was skipped. To deploy one anyway, paste its SHA.`,
    floor,
    skipped,
    truncated,
    limit,
  };
}

// ── Step summary ────────────────────────────────────────────────────────────

const cell = (text) => String(text ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

/** The markdown the approver reads before approving. */
export function renderSummary(result) {
  const lines = [];
  if (result.ok) {
    lines.push(`### Newest green \`main\` commit: \`${result.sha}\``, "");
    lines.push(
      "> `sha` was left empty, so this run picked the commit. To ship exactly this one later (the real",
      "> run after this dry run, say), paste it into `sha`: an empty `sha` picks again, and `main` may",
      "> have moved.",
      "",
      "| | |",
      "| --- | --- |",
      `| Commit | \`${result.sha}\` ${cell(result.subject)} |`,
      "| Required checks | green; the next step checks them again, as it does a pasted SHA |",
      `| Production now | \`${result.floor.tag}\` (\`${short(result.floor.sha)}\`); only newer commits were candidates |`,
      "",
    );
  } else {
    lines.push("### No commit resolved: production was NOT deployed", "", `> ${result.reason}`, "");
  }
  if (result.skipped.length > 0) {
    lines.push(
      result.ok ? "Skipped, newer than the commit above:" : "Skipped:",
      "",
      "| Commit | Subject | Why |",
      "| --- | --- | --- |",
      ...result.skipped.map((c) => `| \`${short(c.sha)}\` | ${cell(c.subject)} | ${cell(c.reason)} |`),
      "",
    );
  } else if (result.ok) {
    lines.push("It is `main`'s tip: nothing newer was skipped.", "");
  }
  if (result.truncated) lines.push(`Only the newest ${result.limit} commits above the tag were read.`, "");
  return lines.join("\n");
}

// ── CLI entry ───────────────────────────────────────────────────────────────

/**
 * The step's whole job: resolve, write the summary, and on success write
 * `sha=` to `GITHUB_OUTPUT`, which `deploy-production.yml` reads as
 * `steps.resolve.outputs.sha`. Returns the exit code. Everything it touches is
 * injectable, so the test drives the real wiring offline.
 */
export async function runCli({ env = process.env, resolve = resolveDeploySha, append = appendFileSync, out = console } = {}) {
  const result = await resolve({
    repo: requireEnv("GITHUB_REPOSITORY", { env }),
    token: requireEnv("GITHUB_TOKEN", { env }),
    mainRef: env.DEPLOY_MAIN_REF ?? "origin/main",
  });

  if (env.GITHUB_STEP_SUMMARY) append(env.GITHUB_STEP_SUMMARY, `${renderSummary(result)}\n`);

  for (const commit of result.skipped) out.log(`⏭️  ${short(commit.sha)} ${commit.subject}: ${commit.reason}`);
  if (!result.ok) {
    out.error(`::error::${result.reason}`);
    return 1;
  }
  out.log(`✅ Resolved ${result.sha} (${result.subject}).`);
  append(requireEnv("GITHUB_OUTPUT", { env }), `sha=${result.sha}\n`);
  return 0;
}

if (isInvokedDirectly(import.meta.url)) {
  runCli()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(`Unhandled error: ${error.stack ?? error.message}`);
      process.exit(1);
    });
}
