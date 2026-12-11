#!/usr/bin/env node

// Prove the API watch rolls a broken build back by itself, on a service no
// member's traffic reaches (#7641). Never on staging's live API: it serves a
// real chapter.
//
// ── What it does ────────────────────────────────────────────────────────────
// In the staging project, on its own Cloud Run service `frapp-api-drill`,
// running the stand-in under scripts/ci/drill/ (no secret, no database):
//   1. Deploys a good revision with all traffic, and no tag.
//   2. Runs the real watch on it (api-watch.mjs `watchRevision`, with the same
//      probes the deploy's watch makes) and expects `clean`, with the
//      `known-good` tag moved onto it.
//   3. Deploys a broken revision (`DRILL_MODE=bad`: ready, then a 500 on GET
//      /v1/client-policy), with all traffic and `known-good` left on the good
//      one, as deploy-cloud-run.mjs leaves it.
//   4. Runs the watch on it and expects `rolled-back` to the good revision.
//   5. Reads the service back: the good revision takes all traffic, and the
//      broken one, now at 0%, carries no minimum of its own while the
//      service's is 1, so a revision kept at 0% (as `known-good` is) runs
//      nothing. The drill writes its bounds through deploy-cloud-run.mjs's
//      `scalingFor`, the deploy's own split, so this tests that split. It runs
//      at a service minimum of 1 for its few minutes, and sets it back to 0
//      before it ends.
// The step summary quotes both watches and each check. Any check that fails
// exits 1.
//
// The service takes traffic straight on its `run.app` address (ingress all):
// it has no balancer, and holds nothing to protect. If the organization's
// policy refuses that ingress, the first write fails and says so; the drill
// then needs a balancer route (scripts/gcp/load-balancer.sh), the owner's
// step. It is left in place at zero instances, which costs nothing, and the
// next drill reuses it. This checks the split and the drill's own service; it
// can't read billing, and production's tagged revision is shown by reading it
// back after a production deploy (cloud-run.md).
//
// Env inputs: GCP_PROJECT_ID, GCP_REGION, CLOUD_RUN_RUNTIME, CLOUD_RUN_DEPLOYER,
// CLOUD_RUN_PROVIDER, DRILL_IMAGE (the stand-in, by digest), DEPLOY_SHA (the
// commit the good revision reports), TRUSTED_SHA (whose source names the
// dashboard origins the probes ask about). Optional: DRILL_WATCH_MINUTES
// (default 2), GITHUB_STEP_SUMMARY.
//
// Unit tests: `scripts/ci/__tests__/api-watch-drill.test.mjs`.

import { appendFileSync } from "node:fs";

import { makeProbe, summarize, watchRevision } from "./api-watch.mjs";
import {
  KNOWN_GOOD_TAG,
  REVISION,
  assertDigestRef,
  getRevision,
  getService,
  revisionName,
  scalingFor,
  servingTargets,
  taggedRevision,
  writeService,
} from "./deploy-cloud-run.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock } from "./lib/polling.mjs";
import { dashboardOrigins, gitFileReader } from "./smoke-deployed-api.mjs";
import { verifyServedCommit } from "./verify-served-commit.mjs";

export const DRILL_SERVICE = "frapp-api-drill";
const DRILL_PORT = 8080;
/** The service minimum while the drill runs: above 0, so an idle revision's own minimum would show. */
export const DRILL_MIN_INSTANCES = 1;

/** The broken revision's commit: another SHA, so the probes can tell the two apart. */
export function badCommit(sha) {
  return [...sha.toLowerCase()].reverse().join("");
}

/** The drill service with one revision of the stand-in, and the traffic given. */
export function drillService({ runtimeAccount, image, revision, commit, mode, allowedOrigin, traffic, etag }) {
  const scaling = scalingFor({ minInstances: DRILL_MIN_INSTANCES, maxInstances: 1 });
  return {
    ingress: "INGRESS_TRAFFIC_ALL",
    invokerIamDisabled: true,
    scaling: scaling.service,
    template: {
      revision,
      labels: { commit, drill: "api-watch" },
      serviceAccount: runtimeAccount,
      scaling: scaling.template,
      containers: [
        {
          name: "drill",
          image,
          ports: [{ name: "http1", containerPort: DRILL_PORT }],
          resources: { limits: { cpu: "1", memory: "512Mi" } },
          env: [
            { name: "DRILL_MODE", value: mode },
            { name: "DEPLOYED_GIT_COMMIT", value: commit },
            { name: "DRILL_ALLOWED_ORIGIN", value: allowedOrigin },
          ],
        },
      ],
    },
    traffic,
    ...(etag ? { etag } : {}),
  };
}

/** The checks on the drill's outcome: one `{ check, ok, detail }` per line of the summary. */
export function judgeDrill({ goodWatch, badWatch, service, idleRevision, good, bad }) {
  const serving = servingTargets(service);
  const ownMinimum = idleRevision?.scaling?.minInstanceCount ?? 0;
  const serviceMinimum = service?.scaling?.minInstanceCount ?? 0;
  return [
    { check: "the good build's watch is clean", ok: goodWatch.verdict === "clean", detail: `${goodWatch.verdict}: ${goodWatch.reason}` },
    { check: "a clean watch tags it known-good", ok: /known-good moved to|already on/.test(goodWatch.reason ?? ""), detail: goodWatch.reason },
    { check: "the broken build's watch rolls back", ok: badWatch.verdict === "rolled-back", detail: `${badWatch.verdict}: ${badWatch.reason}` },
    { check: "to the good build", ok: badWatch.rolledBackTo === good, detail: `rolled back to ${badWatch.rolledBackTo ?? "nothing"}` },
    {
      check: "the good build takes all traffic again",
      ok: serving.length === 1 && serving[0].revision === good && serving[0].percent === 100,
      detail: serving.map((t) => `${t.revision} ${t.percent}%`).join(", ") || "nothing serves",
    },
    { check: "the broken build takes none", ok: !serving.some((t) => t.revision === bad), detail: `${bad}` },
    { check: "known-good stays on the good build", ok: taggedRevision(service, KNOWN_GOOD_TAG) === good, detail: `${taggedRevision(service, KNOWN_GOOD_TAG)}` },
    {
      check: "a revision at 0% carries no minimum of its own while the service's is above 0 (an idle revision costs nothing)",
      ok: serviceMinimum > 0 && ownMinimum === 0,
      detail: `${bad}: minInstanceCount ${idleRevision?.scaling?.minInstanceCount ?? "unset"}; service minInstanceCount ${service?.scaling?.minInstanceCount ?? "unset"}`,
    },
  ];
}

function drillSummary(checks, watches) {
  const lines = ["## API watch drill (#7641)", "", "| Check | | Detail |", "|---|---|---|"];
  for (const { check, ok, detail } of checks) lines.push(`| ${check} | ${ok ? "✅" : "❌"} | ${String(detail).replaceAll("|", "\\|")} |`);
  return `${lines.join("\n")}\n\n${watches.join("\n")}`;
}

async function main() {
  const project = requireEnv("GCP_PROJECT_ID");
  const region = requireEnv("GCP_REGION");
  const runtimeAccount = requireEnv("CLOUD_RUN_RUNTIME");
  const image = assertDigestRef(requireEnv("DRILL_IMAGE"));
  const sha = requireEnv("DEPLOY_SHA").toLowerCase();
  const trustedSha = requireEnv("TRUSTED_SHA");
  const minutes = Number(process.env.DRILL_WATCH_MINUTES || 2);
  const name = `projects/${project}/locations/${region}/services/${DRILL_SERVICE}`;
  const token = await deployerAccessToken({ provider: requireEnv("CLOUD_RUN_PROVIDER"), serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER") });
  console.log(`::add-mask::${token}`);
  const clock = createClock();
  const allowedOrigin = dashboardOrigins("staging", gitFileReader(trustedSha)).own;
  const readService = async () => {
    const service = await getService({ name, token, fetchImpl: fetch });
    if (!service) throw new Error(`${DRILL_SERVICE} is gone.`);
    return service;
  };
  const write = (body, what, updateMask = null) => writeService({ name, body, token, what, updateMask, fetchImpl: fetch, clock, logger: console });
  const writeTraffic = ({ traffic, etag, what }) => write({ traffic, etag }, what, "traffic");
  const readSentry = async () => ({ count: null, note: "not asked: the drill's stand-in reports to no Sentry" });

  // 1. The good build, all traffic, no tag: a fresh start every drill.
  const good = revisionName(DRILL_SERVICE, sha, clock.now());
  const before = await getService({ name, token, fetchImpl: fetch });
  await write(
    drillService({ runtimeAccount, image, revision: good, commit: sha, mode: "good", allowedOrigin, traffic: [{ type: REVISION, revision: good, percent: 100 }], etag: before?.etag }),
    `Deploying the good drill revision ${good}`,
  );
  const uri = (await readService()).uri;
  if (!uri) throw new Error(`${DRILL_SERVICE} reports no address.`);
  const healthUrl = `${uri.replace(/\/+$/, "")}/health`;
  const ready = await verifyServedCommit({ healthUrl, sha, label: "drill (good)", clock });
  if (ready.status !== "success") throw new Error(`The good drill revision never came up: ${ready.message}`);

  // 2. Its watch.
  const env = { TARGET_ENVIRONMENT: "staging", TRUSTED_SHA: trustedSha };
  const goodWatch = await watchRevision({
    revision: good,
    minutes,
    intervalMs: 30_000,
    readService,
    probe: makeProbe({ healthUrl, sha, env, label: "drill (good)" }),
    readSentry,
    writeTraffic,
    clock,
  });

  // 3. The broken build, all traffic, known-good left on the good one.
  const badSha = badCommit(sha);
  const bad = revisionName(DRILL_SERVICE, badSha, clock.now());
  const current = await readService();
  await write(
    drillService({
      runtimeAccount,
      image,
      revision: bad,
      commit: badSha,
      mode: "bad",
      allowedOrigin,
      traffic: [
        { type: REVISION, revision: bad, percent: 100 },
        { type: REVISION, revision: good, percent: 0, tag: KNOWN_GOOD_TAG },
      ],
      etag: current.etag,
    }),
    `Deploying the broken drill revision ${bad}`,
  );
  const badReady = await verifyServedCommit({ healthUrl, sha: badSha, label: "drill (broken)", clock });
  if (badReady.status !== "success") throw new Error(`The broken drill revision never took traffic: ${badReady.message}`);

  // 4. Its watch.
  const badWatch = await watchRevision({
    revision: bad,
    minutes,
    intervalMs: 30_000,
    readService,
    probe: makeProbe({ healthUrl, sha: badSha, env, label: "drill (broken)" }),
    readSentry,
    writeTraffic,
    clock,
  });

  // 5. The service as the watch left it.
  const after = await readService();
  const idleRevision = await getRevision({ name, revision: bad, token, fetchImpl: fetch });
  const checks = judgeDrill({ goodWatch, badWatch, service: after, idleRevision, good, bad });
  // Back to no minimum, so the drill service costs nothing between drills.
  try {
    await write({ scaling: { minInstanceCount: 0 }, etag: after.etag }, "Setting the drill service's minimum back to 0", "scaling");
  } catch (error) {
    console.log(`::warning::Could not set ${DRILL_SERVICE}'s minimum back to 0 (${error.message}); it keeps one instance warm until it is.`);
  }
  const summary = drillSummary(checks, [summarize(goodWatch, { label: "Drill, good build" }), summarize(badWatch, { label: "Drill, broken build" })]);
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  const failed = checks.filter((c) => !c.ok);
  if (failed.length > 0) {
    console.error(`::error::The drill failed ${failed.length} check(s): ${failed.map((c) => c.check).join("; ")}.`);
    process.exit(1);
  }
  console.log(`✅ The watch rolled ${bad} back to ${good} by itself.`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
