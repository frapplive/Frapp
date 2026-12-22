// Pins `deploy-on-merge.mjs` (#7341): when a merge deploys production, when it
// waits, and that a failed commit is never retried in a loop.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ALERT, DEPLOY_WORKFLOW, decide, deployTitle, main, shipsSomething } from "../deploy-on-merge.mjs";
import { WORKFLOW_DIR, workflowSteps } from "./helpers/workflow-yaml.mjs";

const SHA = "a".repeat(40);
const FLOOR = { tag: "v1.0.0", sha: "f".repeat(40) };
const picked = async () => ({ ok: true, sha: SHA, subject: "fix: chat", floor: FLOOR });
const refused = (code) => async () => ({ ok: false, code, reason: `because ${code}`, floor: FLOOR });
const run = (over) => ({ status: "completed", conclusion: "success", display_title: deployTitle("b".repeat(40)), html_url: "https://run", ...over });

describe("decide", () => {
  const ask = (over = {}) => decide({ runs: [run()], resolve: picked, ships: () => true, ...over });

  it("deploys the pick when nothing is running", async () => {
    const decision = await ask();
    assert.deepEqual([decision.action, decision.sha], ["deploy", SHA]);
  });

  it("waits, without picking, while any Deploy production run hasn't finished", async () => {
    for (const status of ["queued", "in_progress", "waiting", "pending", "requested"]) {
      const decision = await ask({ runs: [run(), run({ status })], resolve: () => assert.fail("picked") });
      assert.equal(decision.action, "wait", status);
    }
  });

  it("gives a commit one try, whatever came of it", async () => {
    for (const conclusion of ["failure", "cancelled", "success"]) {
      assert.equal((await ask({ runs: [run({ display_title: deployTitle(SHA), conclusion })] })).action, "idle", conclusion);
    }
    for (const display_title of [`DRY RUN · full ${SHA}`, `migrations-only ${SHA}`]) {
      assert.equal((await ask({ runs: [run({ display_title })] })).action, "deploy", display_title);
    }
  });

  it("idles when there is nothing to ship yet, and is blocked when no later merge could ship either", async () => {
    for (const code of ["nothing-newer", "none-green"]) assert.equal((await ask({ resolve: refused(code) })).action, "idle", code);
    for (const code of ["no-floor", "rolled-back"]) assert.equal((await ask({ resolve: refused(code) })).action, "blocked", code);
    assert.equal((await ask({ ships: () => false })).action, "idle");
  });
});

describe("shipsSomething", () => {
  const changed = (...paths) => shipsSomething({ from: "a", to: "b", run: () => `${paths.join("\n")}\n` });
  it("is true for anything production or an installed app runs", () => {
    for (const path of ["apps/api/src/main.ts", "apps/web/app/page.tsx", "apps/landing/x.ts", "packages/hooks/src/a.ts", "supabase/migrations/1.sql", "apps/mobile/app.json", "apps/desktop/src/main.ts", "package-lock.json"]) {
      assert.equal(changed("docs/a.md", path), true, path);
    }
  });
  it("is false for docs, specs, scripts and the store records", () => {
    assert.equal(changed("docs/a.md", "spec/b.md", "scripts/ci/x.mjs", "AGENTS.md", "apps/mobile/store/shipped-builds.json"), false);
  });
});

describe("main", () => {
  const env = { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r" };
  function github({ issues = [] } = {}) {
    const calls = [];
    const runs = [];
    const fetchImpl = async (url, { method = "GET", body } = {}) => {
      const path = String(url).replace("https://api.github.com", "");
      const sent = body ? JSON.parse(body) : null;
      if (method !== "GET") calls.push({ method, path, sent });
      if (path.endsWith("/dispatches")) runs.push(run({ status: "queued", display_title: `${sent.inputs.scope ?? "full"} ${sent.inputs.sha}` }));
      if (method === "GET" && path.includes("/actions/workflows/")) return Response.json({ workflow_runs: runs });
      if (method === "GET" && path.includes("/issues?")) return Response.json(path.endsWith("page=1") ? issues : []);
      return Response.json({ number: 7 });
    };
    return { calls, fetchImpl };
  }
  const go = (gh, over) => main({ env, fetchImpl: gh.fetchImpl, ships: () => true, sleep: async () => {}, log: () => {}, ...over });

  it("dispatches the picked commit once, confirmed, with no store build", async () => {
    const gh = github();
    assert.equal(await go(gh, { resolve: picked }), 0);
    assert.deepEqual(gh.calls, [
      {
        method: "POST",
        path: `/repos/o/r/actions/workflows/${DEPLOY_WORKFLOW}/dispatches`,
        sent: { ref: "main", inputs: { sha: SHA, confirm: "DEPLOY TO PRODUCTION", mobile_build: "update" } },
      },
    ]);
    // The run it started is listed, so the next pass waits for it.
    assert.equal(await go(gh, { resolve: () => assert.fail("picked twice") }), 0);
    assert.equal(gh.calls.length, 1);
  });

  it("raises one alert while no commit can be picked, stays quiet while it is open, and closes it after", async () => {
    const raised = github();
    await go(raised, { resolve: refused("rolled-back") });
    assert.equal(raised.calls[0].sent.title, ALERT.title);
    assert.match(raised.calls[0].sent.body, /because rolled-back/);

    const open = { issues: [{ number: 7, title: ALERT.title, state: "open", labels: [{ name: "incident" }], body: "" }] };
    const again = github(open);
    await go(again, { resolve: refused("rolled-back") });
    assert.deepEqual(again.calls, []);

    const recovered = github(open);
    await go(recovered, { resolve: refused("nothing-newer") });
    assert.deepEqual(recovered.calls.at(-1).sent, { state: "closed", state_reason: "completed" });
  });
});

describe("the two workflows it joins", () => {
  const read = (file) => readFileSync(join(WORKFLOW_DIR, file), "utf8");
  const deploy = read(DEPLOY_WORKFLOW);

  it("Deploy production takes what it sends, under the title it looks for", () => {
    assert.match(deploy, /^run-name: "\$\{\{ inputs\.dry_run_only == true && 'DRY RUN · ' \|\| '' \}\}\$\{\{ inputs\.scope \}\} \$\{\{ inputs\.sha \|\| /m);
    assert.match(deploy, /if \[ "\$CONFIRM" != "DEPLOY TO PRODUCTION" \]/);
    assert.match(deploy, /^ {8}options: \[none, ios, android, all, auto, update\]$/m);
    assert.match(deploy, /^ {8}default: full$/m);
  });

  it("runs only while the switch is on, and only the trusted main", () => {
    const text = read("deploy-on-merge.yml");
    assert.match(text, /^ {4}if: vars\.PRODUCTION_AUTO_DEPLOY == 'on' && github\.ref == 'refs\/heads\/main'$/m);
    assert.match(text, /workflows: \["CI", "Deploy production"\]/);
    assert.doesNotMatch(text, /secrets\./);
    // No `ref:`: a workflow_run checks out the default branch, not the commit that triggered it.
    assert.doesNotMatch(workflowSteps(join(WORKFLOW_DIR, "deploy-on-merge.yml"))[0].body, /ref:/);
  });
});
