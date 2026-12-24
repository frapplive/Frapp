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
// The API moves on while a release waits, so a release's apps may call what the API has dropped since
// (#8990). They are compared with the API that is live and, for stable, with `main`: the next deploy
// puts that live and leaves stable's apps where they are. Promote stops on a break. Roll back only
// says so, because what it goes back from may be worse.
//
// Env: MOVE, TO, VERCEL_API_KEY, VERCEL_TEAM_ID, GITHUB_TOKEN (actions: read), GITHUB_REPOSITORY,
// GITHUB_OUTPUT (`sha`, `tag`, `newest`: whether beta runs it; `rings`: a JSON list of the rings
// whose apps move; `taken`: a JSON list of the releases this takes back), GITHUB_STEP_SUMMARY.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { IGNORE_PATH, STABLE, contractBreaks } from "../check-api-breaking-changes.mjs";
import { unfinishedDeploys } from "./check-next-deploy.mjs";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { HOSTS, STABLE_TAGS, isAncestor, releases, releasesBefore, servedCommit, takenBack } from "./lib/release-rings.mjs";
import { readServedCommit } from "./plan-staging-deploy.mjs";
import { DEFAULT_HEALTH_URL } from "./production-release-pin.mjs";
import { SENTRY_ORG } from "./verify-sentry-sourcemaps.mjs";

const NAMES = { api: "the API", beta: "beta's apps", stable: "stable's apps" };
/** As the checkout fetched it. The workflow's own commit can be hours older by the time of the approval. */
const MAIN = "origin/main";

/**
 * What the apps of `target` may call that the API dropped or changed, in `breaks`; `instead`, the
 * first of `others` that calls nothing of the kind; and in `unchecked`, why part of that couldn't be
 * compared. Promote throws rather than go on unchecked.
 */
async function checkCalls({ move, target, rings, others, served, compare }) {
  try {
    // An API that goes back runs this very release, until the next deploy.
    const live = move === "api" ? target.sha : await served("api");
    const breaksOf = ({ sha }) => {
      const now = live === null || live === sha ? [] : compare(sha, live);
      const later = rings.includes("stable") ? compare(sha, MAIN).filter((call) => !now.includes(call)) : [];
      return [...now.map((call) => `\`${call}\``), ...later.map((call) => `\`${call}\`, from the next deploy`)];
    };
    const breaks = breaksOf(target);
    const instead = breaks.length > 0 ? others.find((other) => breaksOf(other).length === 0) : undefined;
    return { breaks, instead, unchecked: live === null ? "The API doesn't answer." : "" };
  } catch (error) {
    if (move === "promote") throw new Error(`Couldn't compare ${target.tag} with the API, so nothing was promoted. Run Promote again. ${error.message}`);
    return { breaks: [], instead: undefined, unchecked: error.message };
  }
}

/** Whether Promote must stop. Not for what stable already runs: that would strand a run that stopped half way. */
export const breaksStable = ({ move, sha, from, breaks }) => move === "promote" && breaks.length > 0 && sha !== from;

const whatToPromote = (instead) =>
  instead
    ? `Run Promote again with ${instead.tag} in "to", or wait for the next release to reach beta and promote that.`
    : "No release beta has run is free of this. Wait for the next one to reach beta, and promote that.";

/**
 * `{ move, tag, sha, from, newest, rings, taken, unproven }` and what `checkCalls` answers.
 * `served(what)` answers the commit `api`, `beta` or `stable` runs now. The API's is null when it
 * doesn't answer, which is when it most needs to go back. `compare(sha, api)` lists what the apps of
 * one commit may call that the API of another dropped or changed.
 */
export async function planMove({ move, to = "", git, served, compare }) {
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
    const refusal = ({ tag, sha }) => {
      if (!isAncestor({ git, sha, of: beta })) return `Beta runs ${beta}, which doesn't include ${tag}. Stable only gets what beta has run.`;
      if (!isAncestor({ git, sha: from, of: sha })) return `${tag} is older than what stable runs (${from}). To go back, run Roll back.`;
      if (bad.has(sha)) return `${tag} was rolled back once, so it isn't promoted. Promote a newer release.`;
      return null;
    };
    const target = named(to || beta);
    const refused = refusal(target);
    if (refused) throw new Error(refused);
    const rings = ["stable"];
    const others = shipped.filter((release) => release.sha !== from && refusal(release) === null);
    const calls = await checkCalls({ move, target, rings, others, served, compare });
    return { move, ...target, from, newest: target.sha === beta, rings, taken: [], unproven: false, ...calls };
  }
  if (!Object.hasOwn(NAMES, move)) throw new Error(`MOVE must be promote, api, beta or stable; got ${move}.`);

  const from = await served(move);
  const before = from === null ? [] : releasesBefore({ git, sha: from, history: move === "stable" ? releases({ git, kind: STABLE_TAGS }) : shipped });
  let target;
  if (to) {
    target = named(to);
  } else if (from === null) {
    throw new Error(`The API doesn't answer, so what it runs now is unknown. Run this again with the release to go back to in "to". The newest are ${good}.`);
  } else {
    [target] = before;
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
  // Only for the apps: an API further back is one that isn't proven to start.
  const others = move === "api" ? [] : before.map(({ sha }) => named(sha));
  const calls = await checkCalls({ move, target, rings, others, served, compare });
  return { move, ...target, from, newest: false, rings, taken, unproven, ...calls };
}

/** What the owner reads about the calls, first in the summary. */
function callLines(plan) {
  const { move, tag, breaks, instead, unchecked } = plan;
  const lines = unchecked ? [`**Not fully compared with the API.** ${unchecked}`, ""] : [];
  if (breaks.length === 0) return lines;
  const stop = breaksStable(plan);
  lines.push(
    stop ? `**Stopped, and nothing was promoted: ${tag} would break on stable.** Its apps can call these, which the API has dropped or changed:` : `**${tag}'s apps can call these, which the API has dropped or changed:**`,
    "",
    ...breaks.map((line) => `- ${line}`),
    "",
  );
  if (stop) lines.push(whatToPromote(instead), "", `If its apps never call them, add each as a \`${STABLE}\` line to \`${IGNORE_PATH}\`, and run Promote again once that has merged.`, "");
  else if (move !== "promote" && instead) lines.push(`${instead.tag} has none of these. To go back to that instead, run this again with it in "to".`, "");
  return lines;
}

export function summary({ git, ...plan }) {
  const { move, sha, tag, from, rings, unproven } = plan;
  const promote = move === "promote";
  const forward = promote || (from !== null && !isAncestor({ git, sha, of: from }));
  const commits = from === null ? [] : git(["log", "--format=- %s", forward ? `${from}..${sha}` : `${sha}..${from}`]).trim().split("\n").filter(Boolean);
  const what = promote ? "What stable gets:" : forward ? "What comes back:" : "What is taken back:";
  const lines = [
    promote ? `### Promote ${tag} to everyone` : `### Put ${NAMES[move]} on ${tag}`,
    "",
    ...callLines(plan),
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
  const compare = (from, to) => contractBreaks({ from, to, waivers: git(["show", `${MAIN}:${IGNORE_PATH}`]) });
  const plan = await planMove({ move, to: (process.env.TO ?? "").trim(), git, served, compare });
  let text = summary({ git, ...plan });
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
  if (breaksStable(plan)) throw new Error(`${plan.tag} would break on stable: the API has dropped or changed ${plan.breaks.length} of the calls its apps can make. Nothing was promoted. ${whatToPromote(plan.instead)}`);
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
