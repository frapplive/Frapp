#!/usr/bin/env node

// The API image an environment serves right now, so the deploy can boot it on
// the rehearsed database before anything is applied (#7639).
//
// ── Why ─────────────────────────────────────────────────────────────────────
// A migration is rollback-safe only if the build serving today still runs on
// the migrated database: moving traffic back to it (#7641) is the plan for a
// bad backend deploy, and during the switch the old revision keeps serving.
// So the deploy boots that build too, and this says which build it is.
//
// It reads the Cloud Run service with the deployer's token (the same sign-in
// the Cloud Run step makes, lib/gcp.mjs), finds every revision that takes
// traffic (`servingTargets`, deploy-cloud-run.mjs's own reading), and reads
// each revision's image digest and commit. Every deploy pins its image by
// digest (`assertDigestRef`), and the registry keeps the newest 50 images
// (scripts/gcp/bootstrap.sh), so the one serving is still there to pull.
//
// It also lists the revision tagged `known-good`, at 0%, when no traffic
// reaches it: the API watch moves traffic back to it when a new build fails
// (#7641, api-watch.mjs), so the deploy has to know it runs on the migrated
// database too, not only the build serving at this moment.
//
// ── Verdicts ────────────────────────────────────────────────────────────────
// No service, no serving revision, a revision whose image isn't a digest in
// this environment's registry, or one with no commit: each fails, never skips.
// A deploy that couldn't name the build it would roll back to hasn't checked
// that it can.
//
// Env inputs (all required): GCP_PROJECT_ID, GCP_REGION, CLOUD_RUN_SERVICE,
// CLOUD_RUN_IMAGE (the environment's image name, which the digest must be
// in), CLOUD_RUN_DEPLOYER, CLOUD_RUN_PROVIDER, SERVING_FILE (where to write
// one `<revision> <image> <commit> <percent>` line per serving revision).
//
// Unit tests: `scripts/ci/__tests__/live-api-image.test.mjs`.

import { writeFileSync } from "node:fs";

import {
  KNOWN_GOOD_TAG,
  RUN_API,
  assertDigestRef,
  authed,
  getService,
  servingTargets,
  taggedRevision,
} from "./deploy-cloud-run.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken, readGoogleJson } from "./lib/gcp.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const COMMIT = /^[0-9a-f]{40}$/;

/**
 * One revision's image and commit, from the Cloud Run revision resource. The
 * commit is the revision's `commit` label (buildService sets it), or failing
 * that its DEPLOYED_GIT_COMMIT variable.
 */
export function revisionBuild(revision, { imageName }) {
  const name = revision?.name?.split("/").pop() ?? "(unnamed)";
  const container = revision?.containers?.[0];
  const image = container?.image ?? "";
  try {
    assertDigestRef(image);
  } catch {
    throw new Error(`Revision ${name} runs ${image || "no image"}, which isn't a digest reference, so it can't be pulled as it runs.`);
  }
  if (!image.startsWith(`${imageName}@`)) {
    throw new Error(`Revision ${name} runs ${image}, outside this environment's registry (${imageName}), which the deploy can't pull from.`);
  }
  const fromEnv = (container?.env ?? []).find((v) => v.name === "DEPLOYED_GIT_COMMIT")?.value;
  const commit = (revision?.labels?.commit ?? fromEnv ?? "").toLowerCase();
  if (!COMMIT.test(commit)) {
    throw new Error(`Revision ${name} carries no commit (no \`commit\` label and no DEPLOYED_GIT_COMMIT), so its readiness can't be told apart.`);
  }
  return { revision: name, image, commit };
}

export async function liveApiImages({ project, region, service, imageName, token, fetchImpl = fetch }) {
  const name = `projects/${project}/locations/${region}/services/${service}`;
  const existing = await getService({ name, token, fetchImpl });
  if (!existing) {
    throw new Error(`Cloud Run has no ${service} service in ${project}, so there is no build serving today to boot.`);
  }
  const serving = servingTargets(existing);
  if (serving.length === 0) {
    throw new Error(`No revision of ${service} takes traffic, so there is no build serving today to boot.`);
  }
  const knownGood = taggedRevision(existing, KNOWN_GOOD_TAG);
  const targets = [...serving];
  if (knownGood && !serving.some((t) => t.revision === knownGood)) targets.push({ revision: knownGood, percent: 0 });
  const builds = [];
  for (const { revision, percent } of targets) {
    const body = await readGoogleJson(
      await fetchWithRetry(`${RUN_API}/${name}/revisions/${revision}`, authed(token), { fetchImpl }),
      `Cloud Run, reading revision ${revision}`,
    );
    builds.push({ ...revisionBuild(body, { imageName }), percent });
  }
  return builds;
}

async function main() {
  const token = await deployerAccessToken({
    provider: requireEnv("CLOUD_RUN_PROVIDER"),
    serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER"),
  });
  console.log(`::add-mask::${token}`);
  const builds = await liveApiImages({
    project: requireEnv("GCP_PROJECT_ID"),
    region: requireEnv("GCP_REGION"),
    service: requireEnv("CLOUD_RUN_SERVICE"),
    imageName: requireEnv("CLOUD_RUN_IMAGE"),
    token,
  });
  for (const b of builds) {
    const role = b.percent > 0 ? "Serving today" : `Rollback target (${KNOWN_GOOD_TAG})`;
    console.log(`${role}: ${b.revision} (${b.percent}%), commit ${b.commit}, ${b.image}.`);
  }
  writeFileSync(
    requireEnv("SERVING_FILE"),
    builds.map((b) => `${b.revision} ${b.image} ${b.commit} ${b.percent}\n`).join(""),
  );
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
