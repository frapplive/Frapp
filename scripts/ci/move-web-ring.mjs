#!/usr/bin/env node
// Put a release ring's web app on a commit's existing production build (#7341). Nothing is built:
// Deploy production uploaded it, off the public addresses.
//
//   RING=beta    points beta.app.frapp.live at it. The landing site has no beta.
//   RING=stable  promotes it, and the landing site's build of the same commit, so Vercel moves
//                app.frapp.live and www.frapp.live. Promote and not Vercel's rollback, going back
//                too: on this plan the rollback only reaches the deployment just before.
//
// Env: RING, SHA, VERCEL_API_KEY, VERCEL_TEAM_ID, VERCEL_WEB_PROJECT_ID, VERCEL_LANDING_PROJECT_ID.
import { assignVercelAlias } from "./assign-vercel-alias.mjs";
import { resolveDeploymentByHost } from "./deploy-vercel.mjs";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock } from "./lib/polling.mjs";
import { fetchJson } from "./lib/providers.mjs";
import { HOSTS } from "./lib/release-rings.mjs";

const POLL_MS = 5_000;
const TIMEOUT_MS = 5 * 60 * 1000;

/** The newest ready production deployment of `sha` in a project. */
export async function findDeployment({ apiKey, teamId, projectId, sha, label, fetchImpl }) {
  const query = new URLSearchParams({ projectId, teamId, target: "production", state: "READY", "meta-githubCommitSha": sha, limit: "20" });
  const { deployments } = await fetchJson({
    url: `https://api.vercel.com/v6/deployments?${query}`,
    headers: { Authorization: `Bearer ${apiKey}` },
    what: `Vercel's builds of ${sha} for ${label}`,
    fetchImpl,
  });
  // Checked again here: a filter Vercel ignored would answer with every build.
  const found = (deployments ?? []).find((d) => d.target === "production" && d.meta?.githubCommitSha === sha);
  if (!found) throw new Error(`Vercel keeps no production build of ${sha} for ${label}, so there is nothing to move to.`);
  return found.uid;
}

async function promote({ apiKey, teamId, projectId, deploymentId, host, label, fetchImpl, clock }) {
  const serving = async () => (await resolveDeploymentByHost({ apiKey, teamId, host, label, fetchImpl })).deploymentId;
  if ((await serving()) === deploymentId) return `${host} already serves ${deploymentId}.`;
  const response = await fetchImpl(`https://api.vercel.com/v10/projects/${projectId}/promote/${deploymentId}?teamId=${teamId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(`Vercel refused to promote ${label}: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  // Vercel answers before the addresses have moved.
  for (const deadline = clock.now() + TIMEOUT_MS; clock.now() < deadline; await clock.sleep(POLL_MS)) {
    if ((await serving()) === deploymentId) return `${host} serves ${deploymentId}.`;
  }
  throw new Error(`Vercel took the promotion of ${label}, but ${host} still serves another build after ${TIMEOUT_MS / 60_000} minutes.`);
}

export async function moveWebRing({ ring, sha, apiKey, teamId, webProjectId, landingProjectId, fetchImpl = fetch, clock = createClock(), log = console.log }) {
  const vercel = { apiKey, teamId, fetchImpl };
  const web = await findDeployment({ ...vercel, projectId: webProjectId, sha, label: "the web app" });
  if (ring === "beta") {
    log(await assignVercelAlias({ apiKey, teamId, deploymentId: web, alias: HOSTS.beta, fetchImpl }));
    return;
  }
  if (ring !== "stable") throw new Error(`RING must be beta or stable; got ${ring}.`);
  // Both are found before either moves.
  const landing = await findDeployment({ ...vercel, projectId: landingProjectId, sha, label: "the landing site" });
  log(await promote({ ...vercel, clock, projectId: webProjectId, deploymentId: web, host: HOSTS.stable, label: "the web app" }));
  log(await promote({ ...vercel, clock, projectId: landingProjectId, deploymentId: landing, host: HOSTS.landing, label: "the landing site" }));
}

if (isInvokedDirectly(import.meta.url)) {
  moveWebRing({
    ring: requireEnv("RING"),
    sha: requireEnv("SHA"),
    apiKey: requireEnv("VERCEL_API_KEY"),
    teamId: requireEnv("VERCEL_TEAM_ID"),
    webProjectId: requireEnv("VERCEL_WEB_PROJECT_ID"),
    landingProjectId: requireEnv("VERCEL_LANDING_PROJECT_ID"),
  }).catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
