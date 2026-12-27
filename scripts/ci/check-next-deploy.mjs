#!/usr/bin/env node
// Would a deploy undo the rollback Roll back just made (#7341)? Fails while merges deploy by
// themselves, or a Deploy production run is still going: its last jobs give beta its own web app
// and phone update.
//
// Env: PRODUCTION_AUTO_DEPLOY, VARIABLES_URL, GITHUB_TOKEN (actions: read), GITHUB_REPOSITORY.
import { DEPLOY_WORKFLOW } from "./deploy-on-merge.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghCaller, listRuns } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/** The addresses of the Deploy production runs that haven't finished. */
export async function unfinishedDeploys({ token, repo, fetchImpl = fetch }) {
  const runs = await listRuns({ gh: ghCaller({ token, fetchImpl }), repo, workflow: DEPLOY_WORKFLOW });
  return runs.filter((run) => run.status !== "completed").map((run) => run.html_url);
}

export function problems({ auto, variablesUrl, deploys }) {
  return [
    ...deploys.map((url) => `A Deploy production run is still going and would put its own build back. Cancel it: ${url}`),
    ...(auto === "on"
      ? [`The next merge will deploy over this rollback. Set PRODUCTION_AUTO_DEPLOY to off at ${variablesUrl} now, and back to on once the fix has merged.`]
      : []),
  ];
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    const deploys = await unfinishedDeploys({ token: requireEnv("GITHUB_TOKEN"), repo: requireEnv("GITHUB_REPOSITORY") });
    const found = problems({ auto: process.env.PRODUCTION_AUTO_DEPLOY, variablesUrl: requireEnv("VARIABLES_URL"), deploys });
    for (const line of found) console.error(`::error::${line}`);
    process.exit(found.length > 0 ? 1 : 0);
  } catch (error) {
    console.error(`::error::${error.message} Check by hand that no Deploy production run is going and that PRODUCTION_AUTO_DEPLOY is off.`);
    process.exit(1);
  }
}
