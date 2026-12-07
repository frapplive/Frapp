// The console's publish step (scripts/ci/console-publish.mjs): what it
// refuses, what it uploads and in which order. The uploads are stood in for;
// the archive is a real one.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { parsePointer } from "../../gcp/console/console-release.mjs";
import { checkBuild, pointerFor, publish } from "../console-publish.mjs";

const RELEASE = "1234567890abcdef1234567890abcdef12345678";

let scratch = [];
afterEach(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
  scratch = [];
});
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "console-publish-test-"));
  scratch.push(dir);
  return dir;
}
function build({ release = RELEASE, server = true, pages = true } = {}) {
  const dist = temp();
  mkdirSync(join(dist, "migrations"));
  mkdirSync(join(dist, "assets"));
  if (pages) writeFileSync(join(dist, "assets", "manifest.json"), JSON.stringify({ script: "app-AAAA.js", style: "app-BBBB.css" }));
  writeFileSync(join(dist, "migrations", "0001_first.sql"), "select 1;\n");
  writeFileSync(join(dist, "config.json"), JSON.stringify({ release }));
  if (server) writeFileSync(join(dist, "server.mjs"), "// the server\n");
  return dist;
}

describe("the build it is given", () => {
  it("must be a build of the commit being published", () => {
    assert.throws(() => checkBuild(build({ release: "dev" }), RELEASE), /was built as "dev"/);
    assert.throws(() => checkBuild(build(), "main"), /full commit SHA/);
    assert.throws(() => checkBuild(build({ server: false }), RELEASE), /has no server\.mjs/);
    // The React pages' bundle is part of a build: the server reads its manifest at boot.
    assert.throws(() => checkBuild(build({ pages: false }), RELEASE), /has no assets\/manifest\.json/);
    assert.doesNotThrow(() => checkBuild(build(), RELEASE));
  });
});

describe("publishing", () => {
  it("uploads the archive, then the pointer, and the pointer is one the machine accepts", async () => {
    const dist = build();
    const saved = temp();
    const calls = [];
    const gcloud = async (args) => {
      calls.push(args.slice(2).join(" ").replace(/^gs:\/\/[^/]+\//, ""));
      // Keep what was uploaded: the work directory is removed afterwards.
      copyFileSync(args[1], join(saved, args[2].split("/").pop()));
    };
    const now = new Date("2026-12-04T07:00:00Z");
    const pointer = await publish({ dist, release: RELEASE, bucket: "frapp-console-releases", gcloud, now, log: () => {} });

    assert.deepEqual(calls, [`releases/${RELEASE}.tar.gz`, "current.json"]);
    const archive = readFileSync(join(saved, `${RELEASE}.tar.gz`));
    assert.equal(pointer.sha256, createHash("sha256").update(archive).digest("hex"));
    assert.deepEqual(JSON.parse(readFileSync(join(saved, "current.json"), "utf8")), pointerFor({ release: RELEASE, sha256: pointer.sha256, now }));
    // The updater reads the same pointer and derives the same object name.
    assert.deepEqual(parsePointer(readFileSync(join(saved, "current.json"), "utf8")), {
      sha: RELEASE,
      sha256: pointer.sha256,
      object: `releases/${RELEASE}.tar.gz`,
      // What the updater's settle window counts from.
      publishedAt: now,
    });
    // The archive holds the build at its top level, which is how the updater unpacks it.
    const listing = execFileSync("tar", ["-tzf", join(saved, `${RELEASE}.tar.gz`)], { encoding: "utf8" });
    for (const name of ["./server.mjs", "./config.json", "./migrations/0001_first.sql"]) assert.ok(listing.includes(name), name);
  });

  it("uploads to the bucket it is given and nowhere else", async () => {
    const targets = [];
    await publish({ dist: build(), release: RELEASE, bucket: "some-bucket", gcloud: async (args) => targets.push(args[2]), log: () => {} });
    assert.deepEqual(targets, [`gs://some-bucket/releases/${RELEASE}.tar.gz`, "gs://some-bucket/current.json"]);
  });

  it("leaves the pointer alone when the archive's upload fails", async () => {
    const calls = [];
    const gcloud = async (args) => {
      calls.push(args[2]);
      throw new Error("upload refused");
    };
    await assert.rejects(publish({ dist: build(), release: RELEASE, bucket: "b", gcloud, log: () => {} }), /upload refused/);
    assert.equal(calls.length, 1);
  });
});
