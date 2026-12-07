#!/usr/bin/env node

// Publishes one build of the console to the releases bucket, where the
// console's machine looks for it (#6610).
//
//   releases/<commit sha>.tar.gz   the build: server.mjs, config.json, migrations/, assets/
//   current.json                   { sha, sha256, publishedAt }: the release to run
//
// The machine's updater (scripts/gcp/console/console-release.mjs) reads
// `current.json` once a minute, downloads the release it names, checks the
// SHA-256, switches to it and rolls back by itself if its health check fails.
// So publishing is the whole deploy: nothing here, and nothing in GitHub,
// can log in to the machine.
//
// The archive goes up before the pointer, so the pointer never names a file
// that is not there. Publishing an older commit again points the machine back
// at it, which is how a release is taken back by hand: re-run that commit's
// run of the Console deploy workflow.
//
// The uploads go through `gcloud storage`, signed in as the console project's
// `console-deployer` with the job's OIDC token and no key (lib/gcp.mjs). That
// account can write to this one bucket and nothing else, and Google accepts
// the token only from this repository's `console` environment on `main`
// (scripts/gcp/console-bootstrap.sh). The ids come from the `console` block of
// `.github/environments.json`.
//
// Env inputs:
//   CONSOLE_RELEASE   required; the commit the build was made from
//   CONSOLE_DIST      the build's directory; apps/console/dist by default
//
// Usage: node scripts/ci/console-publish.mjs
// Unit tests: `scripts/ci/__tests__/console-publish.test.mjs`.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { gcloudFor } from "./desktop-publish.mjs";
import { consoleIds } from "./lib/environments.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const run = promisify(execFile);
const SHA = /^[0-9a-f]{40}$/;

/** Refuses a directory that is not the build of `release`. */
export function checkBuild(dist, release) {
  if (!SHA.test(release)) throw new Error(`CONSOLE_RELEASE must be a full commit SHA (got ${JSON.stringify(release)}).`);
  for (const file of ["server.mjs", "config.json", "migrations", "assets/manifest.json"]) {
    if (!existsSync(path.join(dist, file))) throw new Error(`${dist} has no ${file}. Build first: npm run build -w frapp-console`);
  }
  const config = JSON.parse(readFileSync(path.join(dist, "config.json"), "utf8"));
  if (config.release !== release) {
    throw new Error(`${dist} was built as ${JSON.stringify(config.release)}, not ${release}. Build with CONSOLE_RELEASE set.`);
  }
}

/** The pointer the machine reads. */
export function pointerFor({ release, sha256, now = new Date() }) {
  return { sha: release, sha256, publishedAt: now.toISOString() };
}

/** Packs the build, uploads it, then moves the pointer. Returns the pointer. */
export async function publish({ dist, release, bucket, gcloud, exec = run, now = new Date(), log = console.log }) {
  checkBuild(dist, release);
  const work = mkdtempSync(path.join(tmpdir(), "console-publish-"));
  try {
    const archive = path.join(work, `${release}.tar.gz`);
    await exec("tar", ["-czf", archive, "-C", dist, "."]);
    const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
    const pointer = pointerFor({ release, sha256, now });
    const pointerFile = path.join(work, "current.json");
    writeFileSync(pointerFile, `${JSON.stringify(pointer, null, 2)}\n`);

    await gcloud(["cp", archive, `gs://${bucket}/releases/${release}.tar.gz`]);
    log(`Uploaded releases/${release}.tar.gz (SHA-256 ${sha256}).`);
    await gcloud(["cp", pointerFile, `gs://${bucket}/current.json`]);
    log(`current.json now names ${release}. The machine picks it up within a minute.`);
    return pointer;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  const release = requireEnv("CONSOLE_RELEASE");
  const dist = process.env.CONSOLE_DIST || "apps/console/dist";
  const ids = consoleIds();
  checkBuild(dist, release);
  const token = await deployerAccessToken({ provider: ids.consoleProvider, serviceAccount: ids.consoleDeployer });
  await publish({ dist, release, bucket: ids.consoleReleasesBucket, gcloud: gcloudFor({ token }) });
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
