import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Enforces that every git-tracked Dockerfile pins every external base image
// with both a tag and a 64-hex `@sha256:` digest, and that all of them share
// the same digest so the API image and watch-drill stand-in stay in lockstep.

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const PINNED_REF_RE = /^[a-z0-9./-]+:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}$/;

/** Every `Dockerfile` git can see (tracked or untracked-not-ignored), repo-relative and sorted. */
export function listTrackedDockerfiles(repoRoot = REPO_ROOT) {
  const listed = spawnSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "-z",
      "--",
      "Dockerfile",
      "*/Dockerfile",
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(listed.status, 0, `git ls-files failed: ${listed.stderr}`);
  return [...new Set(listed.stdout.split("\0").filter(Boolean))]
    .filter((relPath) => existsSync(join(repoRoot, relPath)))
    .sort();
}

/** Extract external `FROM` image references from a Dockerfile, skipping earlier stage names and `scratch`. */
function externalFromRefs(content) {
  const joined = content
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "" && !line.trimStart().startsWith("#"))
    .join("\n")
    .replace(/\\[ \t]*\r?\n/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const stages = new Set();
  const refs = [];
  for (const line of joined) {
    const match = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?$/i.exec(line);
    if (!match) continue;
    const ref = match[1];
    const stage = match[2]?.toLowerCase();
    if (ref.toLowerCase() !== "scratch" && !stages.has(ref.toLowerCase())) {
      refs.push(ref);
    }
    if (stage) stages.add(stage);
  }
  return refs;
}

/**
 * Validate that every external `FROM` across `files` (`Array<{ path, content }>`)
 * carries both a tag and a 64-hex `@sha256:` digest, and that all external
 * `FROM` lines name the same digest.
 */
export function validateDockerfileDigests(files) {
  const errors = [];
  const digests = new Map();

  for (const { path, content } of files) {
    const refs = externalFromRefs(content);
    if (refs.length === 0) {
      errors.push(`${path}: no external FROM instruction found`);
      continue;
    }
    for (const ref of refs) {
      if (!PINNED_REF_RE.test(ref)) {
        errors.push(
          `${path}: external FROM "${ref}" must include both tag and 64-hex @sha256: digest`,
        );
        continue;
      }
      const digest = ref.slice(ref.indexOf("@sha256:") + 1);
      if (!digests.has(digest)) digests.set(digest, []);
      digests.get(digest).push(`${path} (${ref})`);
    }
  }

  if (digests.size > 1) {
    const summary = [...digests.entries()]
      .map(([digest, sites]) => `${digest}: ${sites.join(", ")}`)
      .join("; ");
    errors.push(`all Dockerfile base images must share one digest (found ${digests.size}: ${summary})`);
  }

  return errors;
}

describe("Dockerfile base image digest pinning", () => {
  const trackedPaths = listTrackedDockerfiles();
  const trackedFiles = trackedPaths.map((path) => ({
    path,
    content: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));

  it("discovers the repository Dockerfiles via git ls-files", () => {
    assert.ok(trackedPaths.includes("apps/api/Dockerfile"));
    assert.ok(trackedPaths.includes("scripts/ci/drill/Dockerfile"));
  });

  it("pins every external FROM in every tracked Dockerfile with tag + matching @sha256: digest", () => {
    assert.deepEqual(validateDockerfileDigests(trackedFiles), []);
  });

  it("allows internal stage references alongside pinned external images", () => {
    const digest = "a".repeat(64);
    const errors = validateDockerfileDigests([
      {
        path: "fixture/Dockerfile",
        content: [
          `FROM node:24-alpine@sha256:${digest} AS builder`,
          "FROM builder AS final",
        ].join("\n"),
      },
    ]);
    assert.deepEqual(errors, []);
  });

  it("fails when a FROM omits the tag", () => {
    const digest = "a".repeat(64);
    const errors = validateDockerfileDigests([
      {
        path: "fixture/Dockerfile",
        content: `FROM node@sha256:${digest} AS deps\n`,
      },
    ]);
    assert.ok(
      errors.some((e) => e.includes("must include both tag and 64-hex @sha256: digest")),
      `expected missing-tag error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when a FROM omits the digest", () => {
    const errors = validateDockerfileDigests([
      {
        path: "fixture/Dockerfile",
        content: "FROM node:24-alpine AS deps\n",
      },
    ]);
    assert.ok(
      errors.some((e) => e.includes("must include both tag and 64-hex @sha256: digest")),
      `expected missing-digest error, got: ${JSON.stringify(errors)}`,
    );
  });

  it("fails when two FROM lines carry different digests", () => {
    const digestA = "a".repeat(64);
    const digestB = "b".repeat(64);
    const errors = validateDockerfileDigests([
      {
        path: "apps/api/Dockerfile",
        content: `FROM node:24-alpine@sha256:${digestA} AS deps\n`,
      },
      {
        path: "scripts/ci/drill/Dockerfile",
        content: `FROM node:24-alpine@sha256:${digestB}\n`,
      },
    ]);
    assert.ok(
      errors.some((e) => e.includes("must share one digest")),
      `expected mismatched-digest error, got: ${JSON.stringify(errors)}`,
    );
  });
});
