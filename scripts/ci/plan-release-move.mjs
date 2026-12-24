#!/usr/bin/env node
// Which commit Promote or Roll back moves something to, and what that changes. Both workflows run
// this first, so the owner reads it before approving, and nothing has moved when it fails.
//
//   MOVE=promote  stable goes to what beta runs, or to TO.
//   MOVE=beta     goes back to the deploy before the one it runs, or to TO.
//   MOVE=stable   goes back to what stable had before what it runs, or to TO.
//   MOVE=api      goes back to the deploy before the one it runs, or to TO, and takes along the apps
//                 of each ring that runs something newer: the API answers apps older than itself,
//                 never ones that expect routes it doesn't have yet.
//
// TO is a release (v0.51.0) or its full commit. Either way it has to be a release: a commit nothing
// shipped has no web build, no phone update and no API revision to move to. Naming the release that
// already runs is allowed, because that is how a move that stopped half way is finished.
//
// With no TO, a release that was taken back once is never picked again.
//
// Env: MOVE, TO, VERCEL_API_KEY, VERCEL_TEAM_ID, GITHUB_TOKEN (actions: read), GITHUB_REPOSITORY,
// GITHUB_OUTPUT (`sha`, `tag`, `newest`: whether beta runs it; `rings`: a JSON list of the rings
// whose apps move; `taken`: a JSON list of the releases this takes back), GITHUB_STEP_SUMMARY.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { unfinishedDeploys } from "./check-next-deploy.mjs";
import { requireEnv } from "./lib/env.mjs";
import { resilientFetch } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { HOSTS, STABLE_TAGS, isAncestor, releaseBefore, releases, servedCommit, takenBack } from "./lib/release-rings.mjs";
import { DEFAULT_HEALTH_URL } from "./production-release-pin.mjs";
import { SENTRY_ORG } from "./verify-sentry-sourcemaps.mjs";

const NAMES = { api: "the API", beta: "beta's apps", stable: "stable's apps" };

/** The commit `/health` reports, or null when it can't be read. `/health` answers even when degraded. */
export async function readServedCommit(healthUrl, { fetchImpl = resilientFetch } = {}) {
  try {
    const response = await fetchImpl(healthUrl, { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body?.commit === "string" ? body.commit : null;
  } catch {
    return null;
  }
}

/**
 * `{ tag, sha, from, newest, rings, taken, unproven }`. `served(what)` answers the commit `api`,
 * `beta` or `stable` runs now. The API's is null when it doesn't answer, which is when it most
 * needs to go back.
 */
export async function planMove({ move, to = "", git, served }) {
  const shipped = releases({ git });
  const bad = takenBack({ git });
  const good = shipped.filter(({ sha }) => !bad.has(sha)).slice(0, 5).map(({ tag }) => tag).join(", ");
  const named = (name) => {
    const found = shipped.find(({ tag, sha }) => tag === name || sha === name);
    if (!found) throw new Error(`${name} is not a release. Name one like ${shipped[0]?.tag ?? "v0.51.0"}, or its full commit.`);
    return found;
  };

  if (move === "promote") {
    const [from, beta] = [await served("stable"), await served("beta")];
    const target = named(to || beta);
    if (!isAncestor({ git, sha: target.sha, of: beta })) throw new Error(`Beta runs ${beta}, which doesn't include ${target.tag}. Stable only gets what beta has run.`);
    if (!isAncestor({ git, sha: from, of: target.sha })) throw new Error(`${target.tag} is older than what stable runs (${from}). To go back, run Roll back.`);
    if (bad.has(target.sha)) throw new Error(`${target.tag} was rolled back once, so it isn't promoted. Promote a newer release.`);
    return { ...target, from, newest: target.sha === beta, rings: ["stable"], taken: [], unproven: false };
  }
  if (!Object.hasOwn(NAMES, move)) throw new Error(`MOVE must be promote, api, beta or stable; got ${move}.`);

  const from = await served(move);
  let target;
  if (to) {
    target = named(to);
  } else if (from === null) {
    throw new Error(`The API doesn't answer, so what it runs now is unknown. Run this again with the release to go back to in "to". The newest are ${good}.`);
  } else {
    target = releaseBefore({ git, sha: from, history: move === "stable" ? releases({ git, kind: STABLE_TAGS }) : shipped });
    if (!target) throw new Error(`Nothing older than what ${NAMES[move]} run${move === "api" ? "s" : ""} (${from}) is left to go back to. Run this again with a release in "to". The newest are ${good}.`);
    target = named(target.sha);
  }
  const forward = from !== null && !isAncestor({ git, sha: target.sha, of: from });
  // The API may: one taken back too far has to be able to return, and a deploy is a slow way there.
  if (forward && move !== "api") throw new Error(`${target.tag} is newer than what ${NAMES[move]} run (${from}). ${move === "stable" ? "Promote" : "The next deploy"} moves them forward.`);

  const rings = move === "api" ? [] : [move];
  if (move === "api") for (const ring of ["beta", "stable"]) if (!isAncestor({ git, sha: await served(ring), of: target.sha })) rings.push(ring);
  const after = from ?? shipped[0].sha;
  // Stable skips releases, and one it never ran had nothing wrong with it there.
  const ran = move === "stable" ? new Set([from, ...releases({ git, kind: STABLE_TAGS }).map(({ sha }) => sha)]) : null;
  const taken = shipped.filter(({ sha }) => (!ran || ran.has(sha)) && !isAncestor({ git, sha, of: target.sha }) && isAncestor({ git, sha, of: after }));
  const unproven = move === "api" && (from === null || forward || taken.some(({ sha }) => sha !== from));
  return { ...target, from, newest: false, rings, taken, unproven };
}

export function summary({ move, sha, tag, from, rings, unproven, git }) {
  const promote = move === "promote";
  const forward = promote || (from !== null && !isAncestor({ git, sha, of: from }));
  const commits = from === null ? [] : git(["log", "--format=- %s", forward ? `${from}..${sha}` : `${sha}..${from}`]).trim().split("\n").filter(Boolean);
  const what = promote ? "What stable gets:" : forward ? "What comes back:" : "What is taken back:";
  const lines = [
    promote ? `### Promote ${tag} to everyone` : `### Put ${NAMES[move]} on ${tag}`,
    "",
    from === null ? `To \`${sha}\`. The API doesn't answer, so what it runs now is unknown.` : `From \`${from}\` to \`${sha}\`. ${commits.length === 0 ? "No commits between them." : what}`,
    "",
    ...commits.slice(0, 100),
    ...(commits.length > 100 ? [`- and ${commits.length - 100} more`] : []),
  ];
  if (promote) {
    const query = new URLSearchParams({ query: "is:unresolved ring:beta firstSeen:-7d", statsPeriod: "14d" });
    lines.push("", `[New errors on beta this week](https://${SENTRY_ORG}.sentry.io/issues/?${query})`);
  }
  if (move === "api" && rings.length > 0) lines.push("", `The ${rings.join(" and ")} apps move with it, because they are newer than the API would be.`);
  if (unproven) lines.push("", "**Not proven to start.** Each deploy only proves that the release just before it still starts on the new database, and this may be further back than that.");
  return `${lines.join("\n")}\n`;
}

async function main() {
  const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const move = requireEnv("MOVE");
  const apiKey = requireEnv("VERCEL_API_KEY");
  const teamId = requireEnv("VERCEL_TEAM_ID");
  const served = (what) => (what === "api" ? readServedCommit(DEFAULT_HEALTH_URL) : servedCommit({ host: HOSTS[what], apiKey, teamId }));
  const plan = await planMove({ move, to: (process.env.TO ?? "").trim(), git, served });
  let text = summary({ move, git, ...plan });
  if (move === "api" || move === "beta") {
    // Never a reason to hold up a rollback: the run's last job asks again.
    const deploys = await unfinishedDeploys({ token: requireEnv("GITHUB_TOKEN"), repo: requireEnv("GITHUB_REPOSITORY") }).catch((error) => {
      console.log(`::warning::Couldn't check for a running deploy: ${error.message}`);
      return [];
    });
    if (deploys.length > 0) text += `\n**Cancel this deploy before you approve,** or it puts its own build back: ${deploys.join(", ")}\n`;
  }
  console.log(text);
  appendFileSync(requireEnv("GITHUB_STEP_SUMMARY"), text);
  appendFileSync(
    requireEnv("GITHUB_OUTPUT"),
    `sha=${plan.sha}\ntag=${plan.tag}\nnewest=${plan.newest}\nrings=${JSON.stringify(plan.rings)}\ntaken=${JSON.stringify(plan.taken)}\n`,
  );
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
