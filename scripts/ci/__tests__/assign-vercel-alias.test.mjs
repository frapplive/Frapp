import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { assignVercelAlias } from "../assign-vercel-alias.mjs";

const ALIAS = "beta.app.frapp.live";

/** Vercel answering the list, then the assignment. */
function vercel({ aliases = [], list = 200, assign = 200, error = null }) {
  const calls = [];
  const answer = (status, body) => ({
    ok: status < 400,
    status,
    json: async () => body,
  });
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? "GET", body: options.body });
    return options.method === "POST"
      ? answer(assign, error ? { error: { message: error } } : {})
      : answer(list, { aliases: aliases.map((alias) => ({ alias })) });
  };
  const run = () =>
    assignVercelAlias({ apiKey: "key", deploymentId: "dpl_1", alias: ALIAS, fetchImpl });
  return { calls, run };
}

describe("assignVercelAlias", () => {
  it("points the hostname at the deployment it was given", async () => {
    const { calls, run } = vercel({ aliases: ["other.vercel.app"] });
    assert.match(await run(), /Assigned beta\.app\.frapp\.live to dpl_1/);
    assert.deepEqual(
      calls.map((c) => [c.method, c.url]),
      [
        ["GET", "https://api.vercel.com/v2/deployments/dpl_1/aliases"],
        ["POST", "https://api.vercel.com/v2/deployments/dpl_1/aliases"],
      ],
    );
    assert.deepEqual(JSON.parse(calls[1].body), { alias: ALIAS });
  });

  it("assigns nothing when the hostname is already there", async () => {
    const { calls, run } = vercel({ aliases: [ALIAS] });
    assert.match(await run(), /already points at dpl_1/);
    assert.equal(calls.length, 1);
  });

  it("takes a 409 as already there", async () => {
    assert.match(await vercel({ assign: 409 }).run(), /409/);
  });

  it("fails, with Vercel's reason, when the hostname can't be moved", async () => {
    await assert.rejects(vercel({ assign: 403, error: "Not authorized" }).run(), /HTTP 403: Not authorized/);
    await assert.rejects(vercel({ list: 500 }).run(), /List aliases failed: HTTP 500/);
  });
});
