import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { assertOnMain, commitCount, main, plan, signedName, versionFor } from "../plan-desktop-release.mjs";
import { trustedArtifact } from "../plan-staging-app.mjs";

const FP = "0123456789abcdef";
const OLD = "fedcba9876543210";

const auto = (over) => plan({ mode: "auto", fingerprint: FP, offered: async () => OLD, held: null, has: async () => true, ...over });

test("a wrapper staging's latest already offers builds nothing", async () => {
  const result = await auto({ offered: async () => FP });
  assert.deepEqual(result.entries, []);
  assert.equal(result.publish, "");
});

test("a changed wrapper builds Frapp Staging to publish and Frapp beside it, on every OS", async () => {
  // A kept Frapp build of this wrapper doesn't stop a fresh one at the new version.
  const result = await auto({});
  assert.deepEqual(result.entries, [
    { variant: "staging", os: "mac", runner: "macos-latest" },
    { variant: "staging", os: "windows", runner: "windows-latest" },
    { variant: "staging", os: "linux", runner: "ubuntu-latest" },
    { variant: "production", os: "mac", runner: "macos-latest" },
    { variant: "production", os: "windows", runner: "windows-latest" },
    { variant: "production", os: "linux", runner: "ubuntu-latest" },
  ]);
  assert.equal(result.publish, "staging");
});

// A revert to a wrapper released before: latest offers the bad one, so the old
// wrapper is built again, at the new and higher version.
test("a revert to an earlier wrapper ships again", async () => {
  const result = await auto({ offered: async () => OLD, has: async () => true });
  assert.equal(result.entries.filter((e) => e.variant === "staging").length, 3);
});

test("a release with no recorded wrapper (from before #6409) counts as another wrapper", async () => {
  assert.equal((await auto({ offered: async () => null })).entries.length, 6);
});

test("a wrapper pulled back by hand is left alone until it changes", async () => {
  const result = await auto({ held: FP });
  assert.deepEqual(result.entries, []);
  assert.match(result.reasons.join("\n"), /pulled back by hand/);
  assert.equal((await auto({ held: OLD })).entries.length, 6);
});

// Windows and Linux are out; the Mac build failed last time, so latest-mac still offers another wrapper.
test("each OS is planned from what its own latest offers", async () => {
  const result = await auto({ offered: async (os) => (os === "mac" ? OLD : FP) });
  assert.deepEqual(result.entries, [
    { variant: "staging", os: "mac", runner: "macos-latest" },
    { variant: "production", os: "mac", runner: "macos-latest" },
  ]);
  // Out on staging, but no Frapp build kept: one is built, and nothing published here.
  const keepOnly = await auto({ offered: async () => FP, has: async (name) => name !== signedName("mac", FP) });
  assert.deepEqual(keepOnly.entries, [{ variant: "production", os: "mac", runner: "macos-latest" }]);
  assert.equal(keepOnly.publish, "");
});

test("a run by hand builds what it names, every time, and reads nothing out", async () => {
  const no = async () => assert.fail("a run by hand reads nothing");
  assert.deepEqual((await plan({ mode: "release", environment: "production", platforms: "windows", fingerprint: FP, has: no, offered: no })).entries, [
    { variant: "production", os: "windows", runner: "windows-latest" },
  ]);
  const staging = await plan({ mode: "release", environment: "staging", platforms: "all", fingerprint: FP, has: no, offered: no });
  assert.equal(staging.entries.length, 3);
  assert.equal(staging.publish, "staging");
  // Linux (#6550) is named like the others, and needs no signing secret.
  assert.deepEqual((await plan({ mode: "release", environment: "staging", platforms: "linux", fingerprint: FP, has: no, offered: no })).entries, [
    { variant: "staging", os: "linux", runner: "ubuntu-latest" },
  ]);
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

test("only a live artifact from this repository's own run on main counts, newest first", async () => {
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

test("a run by hand builds only a commit of main", async () => {
  const at = (status) => async () => response(200, { status });
  await assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("ahead") });
  await assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("identical") });
  await assert.rejects(assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("diverged") }), /not a commit of main/);
  await assert.rejects(assertOnMain({ sha: "a", repository: "o/r", token: "t", fetchImpl: at("behind") }), /not a commit of main/);
});

// The outputs the workflow branches on: `build` false must mean no build job, and `variants` must
// name exactly the apps `entries` builds.
test("main writes the outputs the workflow reads", async () => {
  const sha = "a".repeat(40);
  const run = async ({ env, offered }) => {
    const written = [];
    const fetchImpl = async (url) => {
      if (url.includes("/commits?")) return response(200, [{}], '<https://x?page=2972>; rel="last"');
      if (url.includes("/compare/")) return response(200, { status: "ahead" });
      // A trusted kept Frapp build of every name asked for.
      const name = decodeURIComponent(/name=([^&]+)/.exec(url)[1]);
      const run = { id: 1, head_branch: "main", repository_id: 7, head_repository_id: 7 };
      return response(200, { artifacts: [{ name, expired: false, created_at: "2026-11-30", workflow_run: run }] });
    };
    const gcloud = async ([verb, url]) => {
      assert.equal(verb, "cat");
      if (/\/latest(-mac|-linux)?\.yml$/.test(url)) return "version: 0.1.5\n";
      if (url.endsWith("/feeds/0.1.5/wrapper.json")) return JSON.stringify({ fingerprint: offered, version: "0.1.5" });
      throw Object.assign(new Error("gone"), { stderr: "One or more URLs matched no objects." });
    };
    const code = await main({
      env: { SHA: sha, GITHUB_REPOSITORY: "o/r", GITHUB_REPOSITORY_ID: "7", GITHUB_TOKEN: "t", GITHUB_OUTPUT: "out", ...env },
      fetchImpl,
      write: (file, text) => file === "out" && written.push(text),
      log: () => {},
      readFile: () => JSON.stringify({ version: "0.1.0" }),
      signIn: async () => "token",
      makeGcloud: () => gcloud,
      fingerprint: () => FP,
    });
    assert.equal(code, 0);
    return Object.fromEntries(written.join("").trim().split("\n").map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
  };
  const bucket = { MODE: "auto", DESKTOP_BUCKET: "b", CLOUD_RUN_PROVIDER: "p", CLOUD_RUN_DEPLOYER: "d" };
  const same = await run({ env: bucket, offered: FP });
  assert.equal(same.build, "false");
  assert.equal(same.publish, "");
  assert.equal(same.version, "0.1.2972");
  assert.deepEqual(JSON.parse(same.variants), []);
  assert.deepEqual(JSON.parse(same.entries), []);

  const changed = await run({ env: bucket, offered: OLD });
  assert.equal(changed.build, "true");
  assert.equal(changed.publish, "staging");
  assert.deepEqual(JSON.parse(changed.variants), ["staging", "production"]);
  assert.equal(JSON.parse(changed.entries).length, 6);

  const byHand = await run({ env: { MODE: "release", ENVIRONMENT: "production", PLATFORMS: "mac" }, offered: OLD });
  assert.equal(byHand.publish, "production");
  assert.deepEqual(JSON.parse(byHand.variants), ["production"]);
});

const WORKFLOW = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "workflows", "desktop-release.yml"), "utf8");

// Deploy production finds a kept Frapp build by `signedName`; a workflow that uploads it under
// another name would leave every production deploy with nothing to publish, and CI green.
test("the workflow keeps Frapp's signed files under the name Deploy production looks up", () => {
  const upload = /format\('(desktop-production-signed-\{0\}-\{1\})', matrix\.os, needs\.plan\.outputs\.fingerprint\)/.exec(WORKFLOW);
  assert.ok(upload, "the sign job's upload name has moved; keep it equal to signedName");
  assert.equal(upload[1].replace("{0}", "mac").replace("{1}", FP), signedName("mac", FP));
  assert.match(WORKFLOW, /'desktop-production-signed-\*'/);
});

// AC: both apps go straight to everyone. An automatic run publishes to beta and latest; a run
// by hand only to beta.
test("an automatic run publishes to beta and latest, and a run by hand to beta", () => {
  const line = /^\s*CHANNELS: (.+)$/m.exec(WORKFLOW)?.[1];
  assert.equal(line, "${{ github.event_name == 'workflow_run' && 'beta,latest' || 'beta' }}");
});
