import assert from "node:assert/strict";
import { test } from "node:test";

import { commitCount, plan, releasedName, signedName, trustedArtifact, versionFor } from "../plan-desktop-release.mjs";

const FP = "0123456789abcdef";

test("an unchanged wrapper builds nothing", async () => {
  const result = await plan({ mode: "auto", fingerprint: FP, has: async () => true });
  assert.deepEqual(result.entries, []);
  assert.equal(result.publish, "");
});

test("a changed wrapper builds Frapp Staging to publish and Frapp to keep, on both OSes", async () => {
  const result = await plan({ mode: "auto", fingerprint: FP, has: async () => false });
  assert.deepEqual(result.entries, [
    { variant: "staging", os: "mac", runner: "macos-latest" },
    { variant: "staging", os: "windows", runner: "windows-latest" },
    { variant: "production", os: "mac", runner: "macos-latest" },
    { variant: "production", os: "windows", runner: "windows-latest" },
  ]);
  assert.equal(result.publish, "staging");
});

// A Mac build that failed last time is retried; Windows, already out, isn't.
test("each OS and app is planned from its own record", async () => {
  const have = new Set([releasedName("windows", FP), signedName("windows", FP), signedName("mac", FP)]);
  const result = await plan({ mode: "auto", fingerprint: FP, has: async (name) => have.has(name) });
  assert.deepEqual(result.entries, [{ variant: "staging", os: "mac", runner: "macos-latest" }]);
  // Only a production build missing: built, and nothing published here.
  const keepOnly = await plan({ mode: "auto", fingerprint: FP, has: async (name) => name !== signedName("mac", FP) });
  assert.deepEqual(keepOnly.entries, [{ variant: "production", os: "mac", runner: "macos-latest" }]);
  assert.equal(keepOnly.publish, "");
});

test("a run by hand builds what it names, every time, and asks for no record", async () => {
  const has = async () => assert.fail("a run by hand reads no record");
  assert.deepEqual((await plan({ mode: "release", environment: "production", platforms: "windows", fingerprint: FP, has })).entries, [
    { variant: "production", os: "windows", runner: "windows-latest" },
  ]);
  const staging = await plan({ mode: "release", environment: "staging", platforms: "all", fingerprint: FP, has });
  assert.equal(staging.entries.length, 2);
  assert.equal(staging.publish, "staging");
});

test("the version is package.json's major.minor and the commit count", () => {
  assert.equal(versionFor("0.1.1", 2972), "0.1.2972");
  assert.equal(versionFor("1.4.0", 1), "1.4.1");
  assert.throws(() => versionFor("0.1", 5), /not like 0\.1\.0/);
  assert.throws(() => versionFor("0.1.0", 65536), /patch/);
  assert.throws(() => versionFor("0.1.0", 0), /patch/);
});

const response = (status, body, link) => ({
  ok: status < 300,
  status,
  headers: { get: (name) => (name.toLowerCase() === "link" ? (link ?? null) : null) },
  json: async () => body,
});

test("the commit count is the last page of a one-per-page history", async () => {
  const link =
    '<https://api.github.com/repos/o/r/commits?sha=a&per_page=1&page=2>; rel="next", <https://api.github.com/repos/o/r/commits?sha=a&per_page=1&page=2972>; rel="last"';
  assert.equal(await commitCount({ sha: "a", repository: "o/r", token: "t", fetchImpl: async () => response(200, [{}], link) }), 2972);
  assert.equal(await commitCount({ sha: "a", repository: "o/r", token: "t", fetchImpl: async () => response(200, [{}]) }), 1);
  await assert.rejects(
    commitCount({ sha: "a", repository: "o/r", token: "t", fetchImpl: async () => response(404, {}), sleep: async () => {} }),
    /404/,
  );
});

test("only a live record from this repository's own run on main counts, newest first", async () => {
  const artifact = (over) => ({
    name: "n",
    expired: false,
    created_at: "2026-11-30T00:00:00Z",
    workflow_run: { id: 1, head_branch: "main", repository_id: 7, head_repository_id: 7 },
    ...over,
  });
  const artifacts = [
    artifact({ workflow_run: { id: 2, head_branch: "feature", repository_id: 7, head_repository_id: 7 }, created_at: "2026-12-01T00:00:00Z" }),
    artifact({ expired: true, created_at: "2026-12-02T00:00:00Z" }),
    artifact({}),
    artifact({ workflow_run: { id: 3, head_branch: "main", repository_id: 7, head_repository_id: 7 }, created_at: "2026-11-30T05:00:00Z" }),
  ];
  const found = await trustedArtifact({ name: "n", repository: "o/r", repositoryId: 7, token: "t", fetchImpl: async () => response(200, { artifacts }) });
  assert.equal(found.workflow_run.id, 3);
  assert.equal(
    await trustedArtifact({ name: "n", repository: "o/r", repositoryId: 7, token: "t", fetchImpl: async () => response(200, { artifacts: [] }) }),
    null,
  );
});
