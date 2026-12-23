// Giving the API's traffic back to an earlier commit's revision (roll-back-api.mjs, #7341).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REVISION } from "../deploy-cloud-run.mjs";
import { rollBackApi } from "../roll-back-api.mjs";

const NAME = "projects/p/locations/r/services/api";
const SHA = "a".repeat(40);
const revision = (id, over = {}) => ({
  name: `${NAME}/revisions/${id}`,
  labels: { commit: SHA },
  createTime: "2026-12-20T00:00:00Z",
  conditions: [{ type: "Ready", state: "CONDITION_SUCCEEDED" }],
  ...over,
});
const serves = (id) => {
  const traffic = [{ type: REVISION, revision: id, percent: 100 }];
  return { etag: "e1", traffic, trafficStatuses: traffic };
};

/** Cloud Run with `pages` of revisions and `service`; records what is written. */
function cloudRun({ pages, service }) {
  const writes = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    const reply = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    if (init.method === "PATCH") {
      writes.push({ mask: url.searchParams.get("updateMask"), ...JSON.parse(init.body) });
      return reply({ name: "op", done: true });
    }
    if (!url.pathname.endsWith("/revisions")) return reply(service);
    const page = Number(url.searchParams.get("pageToken") ?? 0);
    return reply({ revisions: pages[page], ...(page + 1 < pages.length ? { nextPageToken: String(page + 1) } : {}) });
  };
  return { fetchImpl, writes };
}
const run = (fake, probe = async () => ({ ok: true, failures: [] })) =>
  rollBackApi({ name: NAME, sha: SHA, token: "t", probe, fetchImpl: fake.fetchImpl, logger: { log() {} } });

describe("rollBackApi", () => {
  it("gives everything to the commit's newest ready revision, and makes it the known-good one", async () => {
    const fake = cloudRun({
      service: serves("api-new"),
      pages: [
        [revision("api-new", { labels: { commit: "b".repeat(40) } }), revision("api-broken", { createTime: "2026-12-22T00:00:00Z", conditions: [{ type: "Ready", state: "CONDITION_FAILED" }] })],
        [revision("api-first"), revision("api-second", { createTime: "2026-12-21T00:00:00Z" })],
      ],
    });
    assert.equal(await run(fake), "api-second");
    assert.deepEqual(fake.writes, [{ mask: "traffic", etag: "e1", traffic: [{ type: REVISION, revision: "api-second", percent: 100, tag: "known-good" }] }]);
  });

  it("writes nothing when it already serves that revision", async () => {
    const fake = cloudRun({ service: serves("api-old"), pages: [[revision("api-old")]] });
    assert.equal(await run(fake), "api-old");
    assert.deepEqual(fake.writes, []);
  });

  it("writes nothing when no revision of the commit is kept", async () => {
    const fake = cloudRun({ service: serves("api-new"), pages: [[]] });
    await assert.rejects(run(fake), /keeps no ready revision/);
    assert.deepEqual(fake.writes, []);
  });

  it("fails when the API doesn't answer well afterwards", async () => {
    const fake = cloudRun({ service: serves("api-new"), pages: [[revision("api-old")]] });
    await assert.rejects(run(fake, async () => ({ ok: false, failures: ["CORS"] })), /Traffic is on api-old, but .*CORS/);
  });
});
