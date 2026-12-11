// live-api-image.mjs (#7639): which build an environment serves today, so the
// deploy can boot it on the rehearsed database. Every way of not knowing
// fails; none skips.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { liveApiImages, revisionBuild } from "../live-api-image.mjs";

const IMAGE = "us-east1-docker.pkg.dev/frapp-staging/frapp/api";
const DIGEST = `${IMAGE}@sha256:${"a".repeat(64)}`;
const SHA = "3333333333333333333333333333333333333333";
const BASE = "https://run.googleapis.com/v2/projects/p/locations/r/services/frapp-api";
const REV = "frapp-api-3333333-abc123";

const revision = (fields = {}) => ({
  name: `projects/p/locations/r/services/frapp-api/revisions/${REV}`,
  labels: { commit: SHA },
  containers: [{ image: DIGEST, env: [] }],
  ...fields,
});

/** A Cloud Run API answering `routes` by URL. */
const cloudRun = (routes) => async (url, init) => {
  assert.equal(init.headers.Authorization, "Bearer tok");
  if (!(url in routes)) throw new Error(`unexpected ${url}`);
  const [status, body] = routes[url];
  return new Response(JSON.stringify(body), { status });
};
const args = { project: "p", region: "r", service: "frapp-api", imageName: IMAGE, token: "tok" };

describe("revisionBuild", () => {
  it("reads the digest and the commit label", () => {
    assert.deepEqual(revisionBuild(revision(), { imageName: IMAGE }), { revision: REV, image: DIGEST, commit: SHA });
  });

  it("falls back to DEPLOYED_GIT_COMMIT when the revision has no commit label", () => {
    const r = revision({ labels: {}, containers: [{ image: DIGEST, env: [{ name: "DEPLOYED_GIT_COMMIT", value: SHA.toUpperCase() }] }] });
    assert.equal(revisionBuild(r, { imageName: IMAGE }).commit, SHA);
  });

  it("refuses a tag, another registry, and a revision with no commit", () => {
    assert.throws(() => revisionBuild(revision({ containers: [{ image: `${IMAGE}:latest` }] }), { imageName: IMAGE }), /isn't a digest reference/);
    assert.throws(
      () => revisionBuild(revision({ containers: [{ image: `other.example/api@sha256:${"b".repeat(64)}` }] }), { imageName: IMAGE }),
      /outside this environment's registry/,
    );
    assert.throws(() => revisionBuild(revision({ labels: {} }), { imageName: IMAGE }), /carries no commit/);
  });
});

describe("liveApiImages", () => {
  it("reads each revision that takes traffic", async () => {
    const fetchImpl = cloudRun({
      [BASE]: [200, { trafficStatuses: [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: REV, percent: 100 }] }],
      [`${BASE}/revisions/${REV}`]: [200, revision()],
    });
    assert.deepEqual(await liveApiImages({ ...args, fetchImpl }), [{ revision: REV, image: DIGEST, commit: SHA, percent: 100 }]);
  });

  it("reads LATEST as the latest ready revision", async () => {
    const fetchImpl = cloudRun({
      [BASE]: [200, { latestReadyRevision: `x/revisions/${REV}`, trafficStatuses: [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent: 100 }] }],
      [`${BASE}/revisions/${REV}`]: [200, revision()],
    });
    assert.equal((await liveApiImages({ ...args, fetchImpl }))[0].revision, REV);
  });

  it("fails when there is no service, or nothing takes traffic", async () => {
    await assert.rejects(liveApiImages({ ...args, fetchImpl: cloudRun({ [BASE]: [404, {}] }) }), /has no frapp-api service/);
    await assert.rejects(
      liveApiImages({ ...args, fetchImpl: cloudRun({ [BASE]: [200, { trafficStatuses: [] }] }) }),
      /No revision of frapp-api takes traffic/,
    );
  });

  it("fails when a serving revision can't be read", async () => {
    const fetchImpl = cloudRun({
      [BASE]: [200, { trafficStatuses: [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: REV, percent: 100 }] }],
      [`${BASE}/revisions/${REV}`]: [403, { error: { message: "denied" } }],
    });
    await assert.rejects(liveApiImages({ ...args, fetchImpl }), /answered HTTP 403/);
  });
});
