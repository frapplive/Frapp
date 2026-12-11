// api-watch-drill.mjs and its stand-in (#7641). The stand-in runs here, on a
// local port, against the watch's real probes: the good build passes every
// probe and the broken one fails one, so the drill on Cloud Run tests the
// watch, not the stand-in.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { makeProbe, watchRevision } from "../api-watch.mjs";
import { badCommit, drillService, judgeDrill } from "../api-watch-drill.mjs";
import { KNOWN_GOOD_TAG, REVISION } from "../deploy-cloud-run.mjs";
import { dashboardOrigins, gitFileReader } from "../smoke-deployed-api.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "drill", "server.mjs");
const SHA = "0123456789abcdef0123456789abcdef01234567";
const HEAD = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
// What the drill passes the stand-in: staging's dashboard, as the probes read it.
const STAGING_ORIGIN_FOR_TESTS = dashboardOrigins("staging", gitFileReader(HEAD)).own;

/** Start the stand-in on `port` in `mode`; resolves once it answers. */
async function standIn(port, mode, commit) {
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, PORT: String(port), DRILL_MODE: mode, DEPLOYED_GIT_COMMIT: commit, DRILL_ALLOWED_ORIGIN: STAGING_ORIGIN_FOR_TESTS },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i += 1) {
    try {
      await fetch(`http://127.0.0.1:${port}/health`);
      return child;
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  child.kill();
  throw new Error("the stand-in never answered");
}

describe("the stand-in, against the watch's real probes", () => {
  let goodServer;
  let badServer;
  before(async () => {
    goodServer = await standIn(18781, "good", SHA);
    badServer = await standIn(18782, "bad", badCommit(SHA));
  });
  after(() => {
    goodServer?.kill();
    badServer?.kill();
  });
  const env = { TARGET_ENVIRONMENT: "staging", TRUSTED_SHA: HEAD };

  it("passes every probe as the good build", async () => {
    const probe = makeProbe({ healthUrl: "http://127.0.0.1:18781/health", sha: SHA, env, label: "good" });
    assert.deepEqual(await probe(), { ok: true, failures: [] });
  });

  it("fails the client-policy probe as the broken build, and only that", async () => {
    const probe = makeProbe({ healthUrl: "http://127.0.0.1:18782/health", sha: badCommit(SHA), env, label: "bad" });
    const result = await probe();
    assert.equal(result.ok, false);
    assert.ok(result.failures.length > 0);
    for (const failure of result.failures) assert.match(failure, /^client policy serves .* answered HTTP 500/);
  });

  it("is rolled back by the watch when it fails, end to end but the Cloud Run writes", async () => {
    const service = (targets) => ({ etag: '"e"', traffic: targets, trafficStatuses: targets });
    let current = service([
      { type: REVISION, revision: "bad-rev", percent: 100 },
      { type: REVISION, revision: "good-rev", tag: KNOWN_GOOD_TAG },
    ]);
    let t = 0;
    const result = await watchRevision({
      revision: "bad-rev",
      minutes: 2,
      intervalMs: 30_000,
      readService: async () => current,
      probe: makeProbe({ healthUrl: "http://127.0.0.1:18782/health", sha: badCommit(SHA), env, label: "bad" }),
      readSentry: async () => ({ count: null, note: "not asked" }),
      writeTraffic: async ({ traffic }) => void (current = service(traffic)),
      clock: { now: () => t, sleep: async (ms) => void (t += ms) },
      logger: { log() {} },
    });
    assert.equal(result.verdict, "rolled-back");
    assert.deepEqual(current.traffic, [{ type: REVISION, revision: "good-rev", percent: 100, tag: KNOWN_GOOD_TAG }]);
  });
});

describe("the drill's service and verdict", () => {
  it("runs the stand-in on its own public service, with no secret, through the deploy's scaling split", () => {
    const body = drillService({
      runtimeAccount: "rt@p.iam.gserviceaccount.com",
      image: "img@sha256:x",
      revision: "frapp-api-drill-0123456-abc",
      commit: SHA,
      mode: "bad",
      allowedOrigin: STAGING_ORIGIN_FOR_TESTS,
      traffic: [],
    });
    assert.equal(body.ingress, "INGRESS_TRAFFIC_ALL");
    // The deploy's own split (scalingFor), with a minimum above 0, so the
    // drill's check of an idle revision tests what the deploy writes.
    assert.deepEqual(body.scaling, { minInstanceCount: 1 });
    assert.deepEqual(body.template.scaling, { maxInstanceCount: 1 });
    const [container] = body.template.containers;
    assert.ok(container.env.every((v) => "value" in v), "no secret reference");
    assert.deepEqual(container.env.find((v) => v.name === "DRILL_MODE"), { name: "DRILL_MODE", value: "bad" });
  });

  it("gives the broken build another commit", () => {
    assert.notEqual(badCommit(SHA), SHA);
    assert.match(badCommit(SHA), /^[0-9a-f]{40}$/);
  });

  it("passes only when the broken build went back to the good one, and an idle revision has no minimum of its own", () => {
    const after = {
      scaling: { minInstanceCount: 1 },
      trafficStatuses: [{ type: REVISION, revision: "g", percent: 100, tag: KNOWN_GOOD_TAG }, { type: REVISION, revision: "b" }],
    };
    const ok = judgeDrill({
      goodWatch: { verdict: "clean", reason: "every round passed for 2 minutes; known-good moved to g" },
      badWatch: { verdict: "rolled-back", rolledBackTo: "g", reason: "x" },
      service: after,
      idleRevision: { scaling: { maxInstanceCount: 1 } },
      good: "g",
      bad: "b",
    });
    assert.deepEqual(ok.filter((c) => !c.ok), []);
    const warm = judgeDrill({
      goodWatch: { verdict: "clean", reason: "known-good moved to g" },
      badWatch: { verdict: "not-rolled-back", reason: "x" },
      service: after,
      idleRevision: { scaling: { minInstanceCount: 1 } },
      good: "g",
      bad: "b",
    });
    assert.deepEqual(
      warm.filter((c) => !c.ok).map((c) => c.check),
      [
        "the broken build's watch rolls back",
        "to the good build",
        "a revision at 0% carries no minimum of its own while the service's is above 0 (an idle revision costs nothing)",
      ],
    );
    // A service minimum of 0 proves nothing about where the minimum goes.
    const vacuous = judgeDrill({ goodWatch: { verdict: "clean", reason: "known-good moved to g" }, badWatch: { verdict: "rolled-back", rolledBackTo: "g" }, service: { ...after, scaling: { minInstanceCount: 0 } }, idleRevision: {}, good: "g", bad: "b" });
    assert.equal(vacuous.at(-1).ok, false);
  });
});
