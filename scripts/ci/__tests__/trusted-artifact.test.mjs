// lib/trusted-artifact.mjs: which uploaded artifact a release may trust.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isTrustedArtifact, trustedArtifact } from "../lib/trusted-artifact.mjs";

const REPO_ID = "42";
const artifact = (over = {}) => ({
  name: "n",
  expired: false,
  created_at: "2026-11-30T00:00:00Z",
  workflow_run: { id: 1, head_branch: "main", repository_id: 42, head_repository_id: 42 },
  ...over,
});
const answer = (artifacts) => async () => ({ ok: true, status: 200, json: async () => ({ artifacts }) });
const args = { name: "n", repository: "o/r", repositoryId: REPO_ID, token: "t", sleep: async () => {} };

test("only a live artifact from this repository's own run on main counts", () => {
  assert.equal(isTrustedArtifact(artifact(), REPO_ID), true);
  assert.equal(isTrustedArtifact(artifact({ expired: true }), REPO_ID), false);
  for (const run of [
    { head_branch: "feature", repository_id: 42, head_repository_id: 42 },
    { head_branch: "main", repository_id: 42, head_repository_id: 7 },
    { head_branch: "main", repository_id: 7, head_repository_id: 7 },
    undefined,
  ]) {
    assert.equal(isTrustedArtifact(artifact({ workflow_run: run }), REPO_ID), false, JSON.stringify(run));
  }
});

test("takes the newest trusted one, never another name's", async () => {
  const run = (id, head_branch = "main") => ({ id, head_branch, repository_id: 42, head_repository_id: 42 });
  const found = await trustedArtifact({
    ...args,
    fetchImpl: answer([
      artifact({ workflow_run: run(2, "feature"), created_at: "2026-12-01T00:00:00Z" }),
      artifact({ expired: true, created_at: "2026-12-02T00:00:00Z" }),
      artifact(),
      artifact({ workflow_run: run(3), created_at: "2026-11-30T05:00:00Z" }),
    ]),
  });
  assert.equal(found.workflow_run.id, 3);
  assert.equal(await trustedArtifact({ ...args, fetchImpl: answer([artifact({ name: "other" })]) }), null);
  assert.equal(await trustedArtifact({ ...args, fetchImpl: answer([]) }), null);
});

test("throws when the list can't be read, rather than calling it empty", async () => {
  await assert.rejects(trustedArtifact({ ...args, fetchImpl: async () => ({ ok: false, status: 403 }) }), /403/);
});
