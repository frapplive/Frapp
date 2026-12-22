import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  fetchJson,
  fetchVercelDeployments,
  vercelDeploymentState,
} from "../lib/providers.mjs";

function recorder(response) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    return response;
  };
  return { calls, fetchImpl };
}

const jsonOk = (body) => ({ ok: true, status: 200, json: async () => body });

// The shared ok-check-throw-json wrapper that several readers, among them
// `fetchVercelDeployments` and `production-guardrails.mjs`, built
// independently before this (#1351). This suite covers the wrapper itself;
// the one below covers only its URL-building and error-message wrapping.
describe("fetchJson", () => {
  it("returns the parsed JSON body on a 2xx response", async () => {
    const { calls, fetchImpl } = recorder(jsonOk({ hello: "world" }));
    const body = await fetchJson({
      url: "https://example.com/x",
      headers: { Authorization: "Bearer k" },
      what: "Example API",
      fetchImpl,
    });
    assert.deepEqual(body, { hello: "world" });
    assert.equal(calls[0].url, "https://example.com/x");
    assert.equal(calls[0].init.headers.Authorization, "Bearer k");
  });

  it("throws naming `what` and the status on a non-ok response", async () => {
    const { fetchImpl } = recorder({ ok: false, status: 404, json: async () => ({}) });
    await assert.rejects(
      () => fetchJson({ url: "https://example.com/x", headers: {}, what: "Example API", fetchImpl }),
      /Example API returned HTTP 404/,
    );
  });
});

describe("fetchVercelDeployments", () => {
  it("asks for the project's deployments and returns the parsed body", async () => {
    const { calls, fetchImpl } = recorder(jsonOk({ deployments: [{ uid: "dpl_1" }] }));
    const body = await fetchVercelDeployments({ apiKey: "k", projectId: "prj_1", fetchImpl });
    assert.deepEqual(body, { deployments: [{ uid: "dpl_1" }] });
    assert.ok(calls[0].url.includes("projectId=prj_1"));
  });

  it("authenticates with a bearer token", async () => {
    const { calls, fetchImpl } = recorder(jsonOk({ deployments: [] }));
    await fetchVercelDeployments({ apiKey: "k", projectId: "prj_1", fetchImpl });
    assert.equal(calls[0].init.headers.Authorization, "Bearer k");
  });

  it("throws naming the project and the status on a non-ok response", async () => {
    const { fetchImpl } = recorder({ ok: false, status: 401, json: async () => ({}) });
    await assert.rejects(
      () => fetchVercelDeployments({ apiKey: "k", projectId: "prj_1", fetchImpl }),
      /Vercel API for project prj_1 returned HTTP 401/,
    );
  });

  it("passes `until` through as the pagination cursor", async () => {
    const { calls, fetchImpl } = recorder(jsonOk({ deployments: [] }));
    await fetchVercelDeployments({ apiKey: "k", projectId: "prj_1", until: 1700000000000, fetchImpl });
    assert.match(calls[0].url, /until=1700000000000/);
  });
});

// One reader for every script that classifies a deployment row: the deployer,
// the staging alias, the preview pruner and the production release pin.
describe("vercelDeploymentState", () => {
  it("reads `state`, and falls back to `readyState`", () => {
    assert.equal(vercelDeploymentState({ state: "READY" }), "READY");
    assert.equal(vercelDeploymentState({ readyState: "CANCELED" }), "CANCELED");
  });

  it("prefers `state` when a row carries both", () => {
    assert.equal(vercelDeploymentState({ state: "ERROR", readyState: "READY" }), "ERROR");
  });

  it("is undefined for a row with neither, or no row at all", () => {
    assert.equal(vercelDeploymentState({ uid: "dpl_1" }), undefined);
    assert.equal(vercelDeploymentState(undefined), undefined);
  });
});
