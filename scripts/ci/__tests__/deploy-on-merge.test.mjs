// Pins `deploy-on-merge.mjs` (#7341): when a merge deploys production, when it
// waits, and that a failed commit is never retried in a loop.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ALERT, DEPLOY_WORKFLOW, LAST_JOB, decide, deployTitle, main, shipsSomething, triedCommit } from "../deploy-on-merge.mjs";
import { WORKFLOW_DIR, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

const SHA = "a".repeat(40);
const FLOOR = { tag: "v1.0.0", sha: "f".repeat(40) };
const picked = async () => ({ ok: true, sha: SHA, subject: "fix: chat", floor: FLOOR });
const refused = (code) => async () => ({ ok: false, code, reason: `because ${code}`, floor: FLOOR });
const run = (over) => ({ status: "completed", conclusion: "success", display_title: deployTitle("b".repeat(40)), html_url: "https://run", ...over });

describe("decide", () => {
  const ask = (over = {}) => decide({ runs: [run()], resolve: picked, ships: () => true, isAncestor: () => false, diedEarly: async () => false, ...over });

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

  it("is blocked, not waiting, once a run has sat unfinished for hours", async () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    for (const [created_at, action] of [["2026-12-22T09:00:00Z", "wait"], ["2026-12-22T07:00:00Z", "blocked"]]) {
      assert.equal((await ask({ runs: [run({ status: "waiting", created_at })], now })).action, action);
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

  it("never picks anything older than a tried commit, whose tag may have failed after it went live", async () => {
    const newer = "c".repeat(40);
    const isAncestor = (a, b) => a === SHA && b === newer;
    for (const tried of [{ display_title: deployTitle(newer) }, { display_title: "full (newest green main)", head_sha: newer }]) {
      for (const conclusion of ["failure", "cancelled"]) {
        assert.equal((await ask({ runs: [run({ ...tried, conclusion })], isAncestor })).action, "idle", `${tried.display_title} ${conclusion}`);
      }
    }
  });

  it("is blocked, not idle, when the try failed before its deploy job, which no other alert reports", async () => {
    const runs = [run({ display_title: deployTitle(SHA), conclusion: "failure" })];
    assert.equal((await ask({ runs, diedEarly: async () => true })).action, "blocked");
    // A newer commit still gets its own try, which is what the alert says to wait for.
    assert.equal((await ask({ runs: [run({ conclusion: "failure" })], diedEarly: async () => true })).action, "deploy");
    const cancelled = [run({ display_title: deployTitle(SHA), conclusion: "cancelled" })];
    assert.equal((await ask({ runs: cancelled, diedEarly: () => assert.fail("asked") })).action, "idle");
  });

  it("reads a tried commit off a run, and lets the tag speak for an empty-sha deploy that worked", () => {
    const head_sha = "d".repeat(40);
    assert.equal(triedCommit(run({ display_title: deployTitle(SHA), head_sha })), SHA);
    assert.equal(triedCommit(run({ display_title: "full (newest green main)", head_sha })), null);
    assert.equal(triedCommit(run({ display_title: "full (newest green main)", head_sha, conclusion: "failure" })), head_sha);
    assert.equal(triedCommit(run({ display_title: "DRY RUN · full (newest green main)", head_sha, conclusion: "failure" })), null);
  });

  it("idles when there is nothing to ship yet, and is blocked when no later merge could ship either", async () => {
    for (const code of ["nothing-newer", "none-green"]) assert.equal((await ask({ resolve: refused(code) })).action, "idle", code);
    for (const code of ["no-floor", "rolled-back"]) assert.equal((await ask({ resolve: refused(code) })).action, "blocked", code);
    assert.equal((await ask({ ships: () => false })).action, "idle");
  });
});

describe("shipsSomething", () => {
  const changed = (...paths) => shipsSomething({ from: "a", to: "b", changedPaths: () => paths });
  it("is true for anything production or an installed app runs", () => {
    for (const path of ["apps/api/src/main.ts", "apps/web/app/page.tsx", "apps/landing/x.ts", "packages/hooks/src/a.ts", "supabase/migrations/1.sql", "apps/mobile/app.json", "apps/desktop/src/main.ts", "lake/load.sql", "services/office-converter/convert.py", "package-lock.json", ".github/environments.json", "scripts/ci/deploy-cloud-run.mjs", "scripts/ci/deploy-office-converter.mjs"]) {
      assert.equal(changed("docs/a.md", path), true, path);
    }
  });
  it("is false for docs, tests, scripts and the store records", () => {
    for (const path of ["docs/a.md", "spec/b.md", "scripts/ci/x.mjs", "AGENTS.md", "apps/mobile/store/shipped-builds.json", "apps/api/src/a.spec.ts", "apps/web/e2e/a.ts", "packages/hooks/README.md", "supabase/tests/a.sql"]) {
      assert.equal(changed(path), false, path);
    }
  });
});

describe("main", () => {
  const env = { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "99" };
  function github({ issues = [], pulls = [], runs = [], jobs = [] } = {}) {
    const calls = [];
    const fetchImpl = async (url, { method = "GET", body } = {}) => {
      const path = String(url).replace("https://api.github.com", "");
      const sent = body ? JSON.parse(body) : null;
      if (method !== "GET") calls.push({ method, path, sent });
      if (path.endsWith("/dispatches")) runs.push(run({ status: "queued", display_title: `${sent.inputs.scope ?? "full"} ${sent.inputs.sha}` }));
      if (method === "GET" && path.includes("/actions/workflows/")) return Response.json({ workflow_runs: runs });
      if (method === "GET" && path.includes("/jobs?")) return Response.json({ jobs });
      if (method === "GET" && path.includes("/pulls?")) return Response.json(pulls);
      if (method === "GET" && path.includes("/issues?")) return Response.json(path.endsWith("page=1") ? issues : []);
      return Response.json({ number: 7 });
    };
    return { calls, fetchImpl };
  }
  const go = (gh, over) => main({ env, fetchImpl: gh.fetchImpl, ships: () => true, isAncestor: () => false, sleep: async () => {}, log: () => {}, ...over });

  it("dispatches the picked commit once, with no store build", async () => {
    const gh = github();
    assert.equal(await go(gh, { resolve: picked }), 0);
    assert.deepEqual(gh.calls, [
      {
        method: "POST",
        path: `/repos/o/r/actions/workflows/${DEPLOY_WORKFLOW}/dispatches`,
        sent: { ref: "main", inputs: { sha: SHA, mobile_build: "update", merge_run: "99" } },
      },
    ]);
    // The run it started is listed, so the next pass waits for it.
    assert.equal(await go(gh, { resolve: () => assert.fail("picked twice") }), 0);
    assert.equal(gh.calls.length, 1);
  });

  it("waits for a deploy whose last job started it to read as finished, and for no other", async () => {
    const ending = run({ id: 5, status: "in_progress", created_at: new Date().toISOString() });
    for (const [status, sleeps, dispatched] of [["in_progress", 3, 1], ["queued", 0, 0]]) {
      let slept = 0;
      const finish = async () => {
        slept += 1;
        if (slept === 3) Object.assign(deploy, { status: "completed" });
      };
      const deploy = { ...ending };
      const gh = github({ runs: [deploy], jobs: [{ name: LAST_JOB, status }] });
      const before = () => slept;
      await go(gh, { resolve: async () => (assert.equal(before(), sleeps), picked()), sleep: finish });
      assert.equal(gh.calls.length, dispatched, status);
    }
  });

  it("leaves phones alone while this repository's own store-build record is an open pull request", async () => {
    const pull = (full_name) => ({ head: { ref: "shipped-builds/run-1-1", repo: { full_name } } });
    for (const [pulls, mode] of [[[pull("o/r")], "none"], [[pull("fork/r")], "update"], [[{ head: { ref: "shipped-builds/x", repo: null } }], "update"]]) {
      const gh = github({ pulls });
      await go(gh, { resolve: picked });
      assert.equal(gh.calls[0].sent.inputs.mobile_build, mode);
    }
  });

  it("alerts on a try that died before its deploy job, and not on one that got past it or that the owner declined", async () => {
    const nameOf = (id) => workflowJobs(join(WORKFLOW_DIR, DEPLOY_WORKFLOW)).find((job) => job.jobId === id).keys.get("name");
    for (const [id, conclusion, login, writes] of [
      ["validate", "failure", "github-actions[bot]", 1],
      ["validate", "failure", "someone", 1],
      ["validate", "success", "github-actions[bot]", 0],
      ["approve", "failure", "github-actions[bot]", 1],
      ["approve", "abandoned", "github-actions[bot]", 1],
      ["approve", "failure", "someone", 0],
    ]) {
      const tried = run({ id: 5, display_title: deployTitle(SHA), conclusion: "failure", triggering_actor: { login } });
      const gh = github({ runs: [tried], jobs: [{ name: nameOf(id), conclusion }] });
      await go(gh, { resolve: picked });
      assert.equal(gh.calls.length, writes, `${id} ${conclusion} ${login}`);
    }
  });

  it("asks for a deploy by hand only when the next merge can't try again, on a new alert and on one raised before", async () => {
    const died = { runs: [run({ id: 5, display_title: deployTitle(SHA), conclusion: "failure" })], jobs: [{ name: "Validate the SHA", conclusion: "failure" }] };
    const before = (state) => [{ number: 7, title: ALERT.title, state, labels: [{ name: "incident" }], body: "What the last cause needed." }];
    for (const [issues, comment] of [[[], null], [before("closed"), /^\*\*Reopened/], [before("open"), /^\*\*Still blocked/]]) {
      for (const [cause, resolve, tries] of [[died, picked, true], [{}, refused("rolled-back"), false]]) {
        const gh = github({ ...cause, issues });
        await go(gh, { resolve });
        assert.equal(/The next merge tries again/.test(gh.calls[0].sent.body), tries);
        assert.doesNotMatch(gh.calls[0].sent.body, /What the last cause needed/);
        if (comment) assert.match(gh.calls[1].sent.body, comment);
        assert.equal(gh.calls.length, comment ? 2 : 1);
      }
    }
  });

  it("raises one alert while no commit can be picked, stays quiet while it is open, and closes it after", async () => {
    const raised = github();
    await go(raised, { resolve: refused("rolled-back") });
    assert.equal(raised.calls[0].sent.title, ALERT.title);
    assert.match(raised.calls[0].sent.body, /because rolled-back/);

    const open = { issues: [{ number: 7, title: ALERT.title, state: "open", labels: [{ name: "incident" }], body: raised.calls[0].sent.body }] };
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
    assert.match(deploy, /^ {8}options: \[none, ios, android, all, auto, update\]$/m);
    assert.match(deploy, /^ {8}default: full$/m);
    assert.match(deploy, /^ {6}merge_run:$/m);
    assert.match(deploy, /^ {10}MERGE_RUN: \$\{\{ inputs\.merge_run \}\}$/m);
  });

  it("runs only while the switch is on, and only the trusted main", () => {
    const text = read("deploy-on-merge.yml");
    assert.match(text, /^ {4}if: vars\.PRODUCTION_AUTO_DEPLOY == 'on' && github\.ref == 'refs\/heads\/main'$/m);
    assert.match(text, /workflows: \["CI", "Migration drift gate"\]/);
    assert.doesNotMatch(text, /secrets\./);
    // No `ref:`: a workflow_run checks out the default branch, not the commit that triggered it.
    assert.doesNotMatch(workflowSteps(join(WORKFLOW_DIR, "deploy-on-merge.yml"))[0].body, /ref:/);
  });
});
