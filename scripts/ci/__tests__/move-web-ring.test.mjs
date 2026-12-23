// Which Vercel build each ring's address is given (move-web-ring.mjs, #7341).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moveWebRing } from "../move-web-ring.mjs";

const SHA = "a".repeat(40);
const build = (uid, sha = SHA, target = "production") => ({ uid, target, meta: { githubCommitSha: sha } });

/** Vercel with a build of SHA in each project. `lag` is how many reads an address takes to move. */
function vercel({ web = [build("dpl_web")], landing = [build("dpl_landing")], lag = 1, refuse = false } = {}) {
  const serving = { "app.frapp.live": "dpl_old", "www.frapp.live": "dpl_old" };
  const moving = {};
  const writes = [];
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get("teamId"), "t");
    if (init.method === "POST") {
      writes.push(`${url.pathname}${init.body === "{}" ? "" : ` ${init.body}`}`);
      if (refuse) return reply({ error: { message: "no" } }, 403);
      const promoted = /promote\/(.+)$/.exec(url.pathname)?.[1];
      if (promoted) moving[promoted === "dpl_web" ? "app.frapp.live" : "www.frapp.live"] = { id: promoted, reads: lag };
      return reply({}, 201);
    }
    if (url.pathname === "/v6/deployments") return reply({ deployments: url.searchParams.get("projectId") === "prj_web" ? web : landing });
    if (url.pathname.endsWith("/aliases")) return reply({ aliases: [] });
    const host = url.pathname.split("/").pop();
    if (moving[host] && --moving[host].reads < 0) serving[host] = moving[host].id;
    return reply({ id: serving[host] });
  };
  return { fetchImpl, writes, serving };
}

function move(ring, fake) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms) => void (now += ms) };
  return moveWebRing({ ring, sha: SHA, apiKey: "k", teamId: "t", webProjectId: "prj_web", landingProjectId: "prj_landing", fetchImpl: fake.fetchImpl, clock, log: () => {} });
}

describe("moveWebRing", () => {
  it("beta: points the beta address at the commit's build and touches nothing else", async () => {
    const fake = vercel();
    await move("beta", fake);
    assert.deepEqual(fake.writes, ['/v2/deployments/dpl_web/aliases {"alias":"beta.app.frapp.live"}']);
  });

  it("stable: promotes the web app, then the landing site, and waits for each address to move", async () => {
    const fake = vercel({ lag: 3 });
    await move("stable", fake);
    assert.deepEqual(fake.writes, ["/v10/projects/prj_web/promote/dpl_web", "/v10/projects/prj_landing/promote/dpl_landing"]);
    assert.deepEqual(fake.serving, { "app.frapp.live": "dpl_web", "www.frapp.live": "dpl_landing" });
  });

  it("stable: run again, it moves only what hasn't moved", async () => {
    const fake = vercel();
    fake.serving["app.frapp.live"] = "dpl_web";
    await move("stable", fake);
    assert.deepEqual(fake.writes, ["/v10/projects/prj_landing/promote/dpl_landing"]);
  });

  it("moves neither when one has no production build of the commit", async () => {
    // A preview, and another commit's build: what a filter Vercel ignored would answer with.
    const fake = vercel({ landing: [build("dpl_preview", SHA, null), build("dpl_other", "b".repeat(40))] });
    await assert.rejects(move("stable", fake), /keeps no production build of a+ for the landing site/);
    assert.deepEqual(fake.writes, []);
  });

  it("fails when Vercel refuses, or takes it and never moves the address", async () => {
    await assert.rejects(move("stable", vercel({ refuse: true })), /refused to promote the web app: HTTP 403/);
    await assert.rejects(move("stable", vercel({ lag: Infinity })), /app\.frapp\.live still serves another build/);
    await assert.rejects(move("alpha", vercel()), /RING must be beta or stable/);
  });
});
