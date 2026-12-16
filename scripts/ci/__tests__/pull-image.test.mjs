import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// scripts/ci/pull-image.sh (#8127): mirror.gcr.io first, Docker Hub second. A fake `docker`
// on PATH records every call and refuses the refs listed in FAIL_REFS, so each path runs
// without a daemon or a network.
const SCRIPT = fileURLToPath(new URL("../pull-image.sh", import.meta.url));

function run(args, { failRefs = [] } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "pull-image-"));
  const log = path.join(dir, "calls.log");
  const fake = path.join(dir, "docker");
  writeFileSync(
    fake,
    `#!/usr/bin/env bash
echo "$*" >> '${log}'
ref="\${@: -1}"
for f in $FAIL_REFS; do
  if [ "$1" = pull ] && [ "$ref" = "$f" ]; then echo "toomanyrequests" >&2; exit 1; fi
done
exit 0
`,
  );
  chmodSync(fake, 0o755);
  try {
    const res = spawnSync("bash", [SCRIPT, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        FAIL_REFS: failRefs.join(" "),
        PULL_IMAGE_MIRROR_DELAYS: "0 0 0 0",
        PULL_IMAGE_HUB_DELAYS: "0 0",
      },
    });
    let calls = [];
    try {
      calls = readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
    } catch {
      // No docker call at all.
    }
    return { status: res.status, out: res.stdout + res.stderr, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a mirror copy is used and tagged with the plain name; Docker Hub is never asked", () => {
  const r = run(["pgvector/pgvector:pg17"]);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.calls, [
    "pull --quiet mirror.gcr.io/pgvector/pgvector:pg17",
    "tag mirror.gcr.io/pgvector/pgvector:pg17 pgvector/pgvector:pg17",
  ]);
});

test("an official image goes through the mirror's library/ path", () => {
  const r = run(["node:24-alpine"]);
  assert.equal(r.status, 0, r.out);
  assert.equal(r.calls[0], "pull --quiet mirror.gcr.io/library/node:24-alpine");
  assert.equal(r.calls[1], "tag mirror.gcr.io/library/node:24-alpine node:24-alpine");
});

test("a mirror that refuses four times falls back to Docker Hub", () => {
  const r = run(["moby/buildkit:buildx-stable-1"], {
    failRefs: ["mirror.gcr.io/moby/buildkit:buildx-stable-1"],
  });
  assert.equal(r.status, 0, r.out);
  assert.equal(r.calls.filter((c) => c.includes("mirror.gcr.io")).length, 4);
  assert.equal(r.calls.at(-1), "pull --quiet moby/buildkit:buildx-stable-1");
  assert.ok(!r.calls.some((c) => c.startsWith("tag ")), "a Docker Hub copy needs no tag");
  assert.match(r.out, /::warning::mirror\.gcr\.io refused moby\/buildkit:buildx-stable-1 4 times/);
});

test("both sources refusing fails the step after two Docker Hub tries", () => {
  const r = run(["pgvector/pgvector:pg17"], {
    failRefs: ["mirror.gcr.io/pgvector/pgvector:pg17", "pgvector/pgvector:pg17"],
  });
  assert.equal(r.status, 1, r.out);
  assert.equal(r.calls.length, 6);
  assert.match(r.out, /::error::Neither mirror\.gcr\.io nor Docker Hub would serve pgvector\/pgvector:pg17/);
});

test("an image from another registry, or no image, is refused before any pull", () => {
  for (const args of [["ghcr.io/foo/bar:1"], ["localhost:5000/x"], []]) {
    const r = run(args);
    assert.equal(r.status, 2, `${args}: ${r.out}`);
    assert.deepEqual(r.calls, []);
  }
});
