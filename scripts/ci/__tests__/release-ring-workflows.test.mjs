// How promote.yml, roll-back.yml and the two workflows they call are wired (#7341), and the two small
// scripts only they run.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { problems, unfinishedDeploys } from "../check-next-deploy.mjs";
import { record } from "../record-release-move.mjs";
import { WORKFLOW_DIR, evaluate, evaluateValue, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

const path = (file) => join(WORKFLOW_DIR, file);
const read = (file) => readFileSync(path(file), "utf8");
const job = (file, id) => workflowJobs(path(file)).find(({ jobId }) => jobId === id);
/** One job's text. */
const body = (file, id) => read(file).split(/^ {2}(?=[a-z]+:$)/m).find((part) => part.startsWith(`${id}:`));

describe("_move-ring.yml", () => {
  it("copies the phones from beta for a Promote, and from the ring's own updates for a rollback", () => {
    const { env } = workflowSteps(path("_move-ring.yml")).find(({ name }) => name === "Move the phones");
    const phones = (ring, promote) => ["FROM", "TO"].map((key) => evaluateValue(env.get(key), { inputs: { ring, promote } }));
    assert.deepEqual(phones("stable", true), ["beta", "production"]);
    assert.deepEqual(phones("stable", false), ["production", "production"]);
    assert.deepEqual(phones("beta", false), ["beta", "beta"]);
  });

  it("records every move of stable, and none of beta", () => {
    const tag = job("_move-ring.yml", "tag");
    assert.deepEqual(["stable", "beta"].map((ring) => evaluate(tag.if, { inputs: { ring } })), [true, false]);
    assert.equal(tag.keys.get("needs"), "web");
  });
});

// The plan compares with it (#8990). A Promote stops when it isn't there; a rollback has to go on.
it("_plan-move.yml installs oasdiff before it plans, and a failed install doesn't hold up a rollback", () => {
  const steps = workflowSteps(path("_plan-move.yml"));
  const at = (pattern) => steps.findIndex((step) => pattern.test(step.body));
  const install = at(/run: bash scripts\/install-oasdiff\.sh/);
  assert.ok(install !== -1 && install < at(/run: node scripts\/ci\/plan-release-move\.mjs/));
  assert.match(steps[install].body, /continue-on-error: true/);
  // The script retries a stalled download for eight minutes, and the job has ten.
  assert.match(steps[install].body, /timeout-minutes: 2$/m);
});

describe("promote.yml", () => {
  it("plans again after the approval, and moves what that plan says", () => {
    assert.equal(job("promote.yml", "confirm").keys.get("needs"), "[plan, approve]");
    assert.match(body("promote.yml", "confirm"), /to: \$\{\{ needs\.plan\.outputs\.sha \}\}/);
    assert.equal(job("promote.yml", "move").keys.get("needs"), "confirm");
    assert.match(body("promote.yml", "move"), /sha: \$\{\{ needs\.confirm\.outputs\.sha \}\}[\s\S]*promote: true/);
  });

  it("gives out the desktop app only while beta still runs the release approved", () => {
    const desktop = job("promote.yml", "desktop");
    const runs = (newest) => evaluate(desktop.if, { needs: { confirm: { outputs: { newest } } } });
    assert.deepEqual([runs("true"), runs("false")], [true, false]);
  });
});

describe("roll-back.yml", () => {
  // The next merge would undo it, and so would a deploy that is still running.
  it("checks for a deploy that would undo it once everything has tried to move, whether or not it all did", () => {
    const hold = job("roll-back.yml", "hold");
    const runs = (what, approve = "success") => evaluate(hold.if, { cancelled: false, inputs: { what }, needs: { approve: { result: approve } } });
    assert.deepEqual([runs("api"), runs("beta"), runs("stable"), runs("api", "failure")], [true, true, false, false]);
    assert.equal(hold.keys.get("needs"), "[approve, api, apps]");
  });

  it("records what it took back without waiting for the moves", () => {
    const taken = job("roll-back.yml", "record");
    assert.equal(taken.keys.get("needs"), "[plan, approve]");
    assert.deepEqual(["[]", "[{}]"].map((list) => evaluate(taken.if, { needs: { plan: { outputs: { taken: list } } } })), [false, true]);
  });
});

// A Promote can wait hours for its approval, and GitHub cancels all but the newest run waiting for a group.
it("neither workflow holds a lock while it waits for the owner; the jobs that move something do", () => {
  for (const file of ["promote.yml", "roll-back.yml"]) assert.doesNotMatch(read(file), /^concurrency:/m, file);
  for (const [file, id] of [["promote.yml", "move"], ["roll-back.yml", "api"], ["roll-back.yml", "apps"]]) {
    assert.match(body(file, id), /^ {4}concurrency:\n {6}group: move-/m, `${file} ${id}`);
  }
});

it("moves nothing before the owner's click", () => {
  const needs = (file, id) => job(file, id).keys.get("needs");
  assert.match(needs("promote.yml", "confirm"), /approve/);
  for (const id of ["record", "api", "apps"]) assert.match(needs("roll-back.yml", id), /approve/);
});

describe("record-release-move.mjs", () => {
  const go = async (kind, refStatus) => {
    const calls = [];
    const fetchImpl = async (url, { method, body: sent }) => {
      const path = new URL(url).pathname.replace("/repos/o/r/git/", "");
      calls.push([method, path, JSON.parse(sent)]);
      if (path === "tags") return new Response(JSON.stringify({ sha: "object" }), { status: 201 });
      return new Response("{}", { status: method === "POST" ? refStatus : 200 });
    };
    await record({ kind, releases: [{ tag: "v0.9.0", sha: "commit" }], token: "t", repo: "o/r", fetchImpl, log: () => {} });
    return calls;
  };

  it("makes an annotated tag, whose date says when stable got the release", async () => {
    const [object, ref, ...rest] = await go("stable", 201);
    assert.deepEqual(object, ["POST", "tags", { tag: "stable/v0.9.0", message: "Stable runs v0.9.0", object: "commit", type: "commit" }]);
    assert.deepEqual(ref, ["POST", "refs", { ref: "refs/tags/stable/v0.9.0", sha: "object" }]);
    assert.deepEqual(rest, []);
  });

  it("moves a tag that is already there to the new object, and fails on any other refusal", async () => {
    assert.deepEqual((await go("taken-back", 422)).at(-1), ["PATCH", "refs/tags/taken-back/v0.9.0", { sha: "object", force: true }]);
    await assert.rejects(go("stable", 403), /HTTP 403/);
    await assert.rejects(go("beta", 201), /KIND must be/);
  });
});

describe("check-next-deploy.mjs", () => {
  it("fails for a running deploy and for the switch, and for nothing else", () => {
    const found = (auto, deploys = []) => problems({ auto, variablesUrl: "https://vars", deploys }).length;
    assert.deepEqual([found("off"), found(undefined), found("on"), found("off", ["https://run"]), found("on", ["https://run"])], [0, 0, 1, 1, 2]);
  });

  it("counts a deploy that is waiting for its approval as running", async () => {
    const runs = ["completed", "waiting", "in_progress"].map((status) => ({ status, html_url: status }));
    const fetchImpl = async () => new Response(JSON.stringify({ workflow_runs: runs }), { status: 200 });
    assert.deepEqual(await unfinishedDeploys({ token: "t", repo: "o/r", fetchImpl }), ["waiting", "in_progress"]);
  });
});
