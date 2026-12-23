#!/usr/bin/env node
// Give the API's traffic back to the revision of an earlier commit (#7341). A traffic write takes
// seconds and builds nothing.
//
// The API watch does this by itself in a deploy's first ten minutes (api-watch.mjs). This is for a
// fault found later. It moves `known-good` too, so a later watch never goes back to the bad build.
//
// The database stays as it is. Each deploy boots the build it replaces on the migrated database
// before it applies anything (live-api-image.mjs), so one release back is proven to start there;
// further back is not, and the plan the owner approves says so.
//
// Env: SHA, API_HEALTHCHECK_URL, TRUSTED_SHA, TARGET_ENVIRONMENT, GCP_PROJECT_ID, GCP_REGION,
// CLOUD_RUN_SERVICE, CLOUD_RUN_DEPLOYER, CLOUD_RUN_PROVIDER.
import { makeProbe, rollbackTraffic, servesAll } from "./api-watch.mjs";
import { RUN_API, authed, getService, shortName, writeService } from "./deploy-cloud-run.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken, readGoogleJson } from "./lib/gcp.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock } from "./lib/polling.mjs";

/** The newest ready revision of `sha`. */
export async function revisionOf({ name, sha, token, fetchImpl = fetch }) {
  const found = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({ pageSize: "100", ...(pageToken ? { pageToken } : {}) });
    const body = await readGoogleJson(await fetchWithRetry(`${RUN_API}/${name}/revisions?${query}`, authed(token), { fetchImpl }), "Cloud Run's revisions");
    for (const revision of body.revisions ?? []) {
      const ready = (revision.conditions ?? []).some((c) => c.type === "Ready" && c.state === "CONDITION_SUCCEEDED");
      if (ready && revision.labels?.commit === sha) found.push(revision);
    }
    pageToken = body.nextPageToken ?? "";
  } while (pageToken);
  if (found.length === 0) throw new Error(`Cloud Run keeps no ready revision of ${sha}, so the API can't go back to it.`);
  return shortName(found.sort((a, b) => b.createTime.localeCompare(a.createTime))[0].name);
}

export async function rollBackApi({ name, sha, token, probe, fetchImpl = fetch, clock = createClock(), logger = console }) {
  const revision = await revisionOf({ name, sha, token, fetchImpl });
  const service = await getService({ name, token, fetchImpl });
  if (!service) throw new Error(`Cloud Run has no service ${name}.`);
  if (!servesAll(service, revision)) {
    // The etag refuses this if a deploy changed the service since it was read. A deploy still
    // checking its own build is refused in turn, and stops with traffic where this put it.
    await writeService({
      name, token, what: `Moving traffic back to ${revision}`, updateMask: "traffic", fetchImpl, clock, logger,
      body: { traffic: rollbackTraffic(revision), etag: service.etag },
    });
  }
  const { ok, failures } = await probe();
  if (!ok) throw new Error(`Traffic is on ${revision}, but the API doesn't answer as it should: ${failures.join("; ")}. Run Roll back again with api, and another release in "to": a newer one is allowed.`);
  return revision;
}

async function main() {
  const sha = requireEnv("SHA");
  requireEnv("TRUSTED_SHA");
  const token = await deployerAccessToken({ provider: requireEnv("CLOUD_RUN_PROVIDER"), serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER") });
  console.log(`::add-mask::${token}`);
  const revision = await rollBackApi({
    name: `projects/${requireEnv("GCP_PROJECT_ID")}/locations/${requireEnv("GCP_REGION")}/services/${requireEnv("CLOUD_RUN_SERVICE")}`,
    sha,
    token,
    probe: makeProbe({ healthUrl: requireEnv("API_HEALTHCHECK_URL"), sha, env: process.env, label: "API" }),
  });
  console.log(`✅ ${revision} (${sha}) takes all of the API's traffic, and is the build a failing deploy goes back to.`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
