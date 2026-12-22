import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { main, origin, someoneIsAsked } from "../owner-click.mjs";

const BOT = "github-actions[bot]";
const STARTER = {
  path: ".github/workflows/deploy-on-merge.yml", head_branch: "main", head_repository: { full_name: "o/r" },
  status: "completed", run_started_at: "2026-12-22T10:00:00Z", updated_at: "2026-12-22T10:01:00Z",
};

const ask = ({ starter = {}, created = "2026-12-22T10:00:30Z", status = 200, ...over } = {}) =>
  origin({
    repo: "o/r", runId: "2", actor: BOT, mergeRun: "1",
    read: async (path) =>
      path.endsWith("/1") ? { status, data: { ...STARTER, ...starter } } : { status: 200, data: { created_at: created } },
    ...over,
  }).then((answer) => answer.automatic);

describe("owner-click origin", () => {
  it("asks nobody only for a run Deploy on merge started", async () => {
    assert.equal(await ask(), true);
    assert.equal(await ask({ starter: { status: "in_progress", updated_at: "2026-12-22T10:00:05Z" } }), true);
  });

  it("asks the owner for a person's run, whatever it claims", async () => {
    assert.equal(await ask({ actor: "someone" }), false);
    assert.equal(await ask({ actor: undefined }), false);
  });

  it("asks the owner when another workflow's token dispatched it", async () => {
    for (const mergeRun of ["", undefined, "1/../2", "x"]) assert.equal(await ask({ mergeRun }), false);
    assert.equal(await ask({ starter: { path: ".github/workflows/other.yml" } }), false);
    assert.equal(await ask({ starter: { head_branch: "claude/x" } }), false);
    assert.equal(await ask({ starter: { head_repository: { full_name: "fork/r" } } }), false);
    assert.equal(await ask({ created: "2026-12-22T11:00:00Z" }), false, "an old Deploy on merge run");
    assert.equal(await ask({ created: "2026-12-22T09:59:00Z" }), false, "one that started later");
    assert.equal(await ask({ status: 500 }), false);
  });
});

describe("owner-click check", () => {
  const environments = (rules) => async (path) => {
    const found = rules[path.split("/").at(-1)];
    return found ? { status: 200, data: { protection_rules: found } } : { status: 404, data: null };
  };
  const reviewer = [{ type: "branch_policy" }, { type: "required_reviewers", reviewers: [{ type: "User" }] }];

  it("passes while either environment asks someone, so the reviewer can move without a gap", async () => {
    assert.equal(await someoneIsAsked({ repo: "o/r", read: environments({ promote: reviewer, production: [] }) }), true);
    assert.equal(await someoneIsAsked({ repo: "o/r", read: environments({ production: reviewer }) }), true);
  });

  it("fails when promote is missing, bare or has an empty list, and production asks nobody", async () => {
    for (const promote of [undefined, [], [{ type: "branch_policy" }], [{ type: "required_reviewers", reviewers: [] }]]) {
      assert.equal(await someoneIsAsked({ repo: "o/r", read: environments({ promote, production: [] }) }), false);
    }
  });
});

describe("owner-click main", () => {
  const answer = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

  it("writes the answer for the workflow, and fails the check with the fix", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owner-click-"));
    try {
      const env = { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "2", GITHUB_OUTPUT: join(dir, "out"), TRIGGERING_ACTOR: "someone" };
      assert.equal(await main({ env, command: "origin", fetchImpl: answer({}) }), 0);
      assert.equal(readFileSync(env.GITHUB_OUTPUT, "utf8"), "automatic=false\n");
      assert.equal(await main({ env, command: "check", fetchImpl: answer({ protection_rules: [] }) }), 1);
      await assert.rejects(main({ env, command: "other", fetchImpl: answer({}) }), /Usage/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
