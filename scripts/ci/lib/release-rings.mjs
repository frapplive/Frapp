// What a release ring runs, and how Promote and Roll back name a commit (#7341,
// spec/behavior/release-rings.md § Releasing). Three kinds of tag hold the history:
//   vX.Y.Z             every commit Deploy production shipped, so everything beta ever ran (release.yml).
//   stable/vX.Y.Z      the ones stable ran. Its date is when stable was last put there, so the
//                      newest by date is what stable runs now, after a rollback too.
//   taken-back/vX.Y.Z  the ones a rollback took back. Neither workflow picks one by itself again.
// `record-release-move.mjs` writes the last two.

import { execFileSync } from "node:child_process";
import { resolveDeploymentByHost } from "../deploy-vercel.mjs";

/** Where each app is answered from. A beta browser asks for app.frapp.live too (apps/web/lib/release-ring.js). */
export const HOSTS = { stable: "app.frapp.live", beta: "beta.app.frapp.live", landing: "www.frapp.live" };

export const STABLE_TAGS = "stable/";
export const TAKEN_BACK_TAGS = "taken-back/";
const TAG = /^(?:stable\/|taken-back\/)?v\d+\.\d+\.\d+$/;

const runGit = (args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** `[{ tag, sha }]`, newest version first unless `sort` says otherwise. `kind` is one of the prefixes above, or empty. */
export function releases({ git, kind = "", sort = "-version:refname" }) {
  return git(["for-each-ref", `--sort=${sort}`, "--format=%(refname:lstrip=2) %(objectname) %(*objectname)", `refs/tags/${kind}v*`])
    .split("\n")
    .map((line) => line.trim().split(" "))
    .filter(([tag]) => TAG.test(tag))
    .map(([tag, object, peeled]) => ({ tag, sha: peeled || object }));
}

/** `releases` as GitHub lists them now, for a checkout without the tags. One request however many there are. */
export function releasesOnGitHub({ git }) {
  const commits = new Map();
  for (const line of git(["ls-remote", "origin", "refs/tags/v*"]).split("\n")) {
    const [sha, ref = ""] = line.trim().split("\t");
    // An annotated tag is listed twice. The second line ends in ^{} and has the commit.
    const tag = ref.replace("refs/tags/", "").replace("^{}", "");
    if (TAG.test(tag)) commits.set(tag, sha);
  }
  return [...commits].map(([tag, sha]) => ({ tag, sha }));
}

/** Whether `sha` is an ancestor of `of`, or the same commit. Throws when git can't answer (an unknown commit). */
export function isAncestor({ git = runGit, sha, of }) {
  try {
    git(["merge-base", "--is-ancestor", sha, of]);
    return true;
  } catch (error) {
    if (error?.status === 1) return false;
    throw error;
  }
}

/** Every commit a rollback took back. */
export const takenBack = ({ git }) => new Set(releases({ git, kind: TAKEN_BACK_TAGS }).map(({ sha }) => sha));

/** The releases in `history` that are older than `sha` and were never taken back, in its order. An iterator: each one asks git. */
export function releasesBefore({ git, sha, history }) {
  const bad = takenBack({ git });
  return history.values().filter((release) => release.sha !== sha && !bad.has(release.sha) && isAncestor({ git, sha: release.sha, of: sha }));
}

/**
 * The releases an API change must not break on stable: the one it runs, and the one Roll back would
 * put it on. None without the `stable/` tags.
 */
export function stableReleases({ git }) {
  const [now] = releases({ git, kind: STABLE_TAGS, sort: "-creatordate" });
  if (!now) return [];
  const [previous] = releasesBefore({ git, sha: now.sha, history: releases({ git, kind: STABLE_TAGS }) });
  return previous ? [now, previous] : [now];
}

/** The commit a host's deployment was built from. Vercel answers a hostname with the deployment serving it. */
export async function servedCommit({ host, apiKey, teamId, fetchImpl }) {
  const { sha } = await resolveDeploymentByHost({ apiKey, teamId, host, fetchImpl });
  if (!/^[0-9a-f]{40}$/.test(sha ?? "")) throw new Error(`Vercel names no commit for what ${host} serves.`);
  return sha;
}
