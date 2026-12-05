#!/usr/bin/env node

// Runs the Infisical CLI for `npm run dev:*` and `npm run infisical -- <args>`.
//
// This replaces the `@infisical/cli` npm package (#6569). That package's
// preinstall unpacked its release archive with the `tar` npm package, which
// pinned the whole repo to tar 7 and its twenty-odd advisories, and a tar 8
// override crashes the preinstall. Being optional, the crash was silent: npm
// dropped the package, exited 0, and every `dev:*` script broke later.
//
// So this script does what that preinstall did, without an npm dependency:
// it downloads the pinned release from GitHub, checks its SHA-256 against the
// table below, extracts only the binary with the system `tar` (bsdtar on
// macOS; GNU tar on Linux and WSL; on Windows, System32's tar.exe by full
// path, because it reads zip and Git Bash puts its own GNU tar, which reads
// neither zip nor a `C:\` path, first on PATH), caches it under the
// gitignored .cache/ beside the other pinned tools (so `npm ci` keeps it),
// and runs it with the caller's arguments. Any failure prints one line and
// exits non-zero.
//
// CI never runs this: it injects secrets through .github/actions/infisical-secrets.
//
// To bump: change VERSION and replace every hash. Linux and Windows hashes
// come from the release's checksums.txt; the macOS assets are not listed
// there, so hash the downloaded archives (`shasum -a 256 cli_<v>_darwin_*`).

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { constants } from "node:os";
import { join, win32 } from "node:path";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

export const VERSION = "0.45.19";

/** SHA-256 of every release asset this script will run, by asset name. */
export const CHECKSUMS = {
  [`cli_${VERSION}_darwin_amd64.tar.gz`]:
    "d2234c99e42981cbaa5b12240595b12840a8bafb38fe0562f1ef5e2ec41b903c",
  [`cli_${VERSION}_darwin_arm64.tar.gz`]:
    "7dd4751a7a0fba1c7961b61094cdcac745d92588d93f5efc2e0648a5e475941d",
  [`cli_${VERSION}_linux_amd64.tar.gz`]:
    "e0838b649e3cbf61a991e6eac4d9877ecadcbdbf233e4b5e988a1e9063482848",
  [`cli_${VERSION}_linux_arm64.tar.gz`]:
    "cd0f3f84d6275edb05418156856fc3f2a1bf68e8a13ae15c5fd3a7e39a82a35f",
  [`cli_${VERSION}_windows_amd64.zip`]:
    "5c4fff71b550efa4ffac0cef3a101038735368a55c0a5a7e0f9abc32d46399d0",
  [`cli_${VERSION}_windows_arm64.zip`]:
    "cbe9a7bdb31ac7ce95c8324f64fde738f325b2d2f1e95e70db5335aadc073793",
};

const PLATFORMS = { darwin: "darwin", linux: "linux", win32: "windows" };
const ARCHES = { x64: "amd64", arm64: "arm64" };

const REPO_ROOT = join(import.meta.dirname, "..");
export const DEFAULT_CACHE = join(REPO_ROOT, ".cache", "infisical", VERSION);

/**
 * The release asset and binary name for a Node platform and arch.
 * Throws with a readable message for a combination we pin no hash for.
 */
export function assetFor(platform, arch, checksums = CHECKSUMS) {
  const os = PLATFORMS[platform];
  const cpu = ARCHES[arch];
  if (!os || !cpu) {
    throw new Error(
      `no pinned Infisical CLI build for ${platform}/${arch}; install it yourself (https://infisical.com/docs/cli/overview) and run \`infisical\` directly`,
    );
  }
  const ext = os === "windows" ? "zip" : "tar.gz";
  const name = `cli_${VERSION}_${os}_${cpu}.${ext}`;
  return {
    name,
    url: `https://github.com/Infisical/cli/releases/download/v${VERSION}/${name}`,
    binary: os === "windows" ? "infisical.exe" : "infisical",
    sha256: checksums[name],
  };
}

/** Throws unless `bytes` hashes to `expected`. */
export function verifySha256(bytes, expected, name) {
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) {
    throw new Error(
      `${name} failed its checksum (expected ${expected}, got ${actual}); refusing to run it`,
    );
  }
}

/**
 * The cached binary's path, downloading, verifying and extracting it first if
 * it isn't cached. `checksums`, `fetchImpl` and `extract` are injectable for tests.
 */
export async function ensureBinary({
  platform = process.platform,
  arch = process.arch,
  cacheDir = DEFAULT_CACHE,
  fetchImpl = fetch,
  checksums = CHECKSUMS,
  extract = extractWithSystemTar,
} = {}) {
  const asset = assetFor(platform, arch, checksums);
  const target = join(cacheDir, asset.binary);
  if (existsSync(target)) return target;

  let response;
  try {
    response = await fetchImpl(asset.url, {
      headers: { Accept: "application/octet-stream" },
    });
  } catch (err) {
    throw new Error(`could not download ${asset.url}: ${err.message}`);
  }
  if (!response.ok)
    throw new Error(`could not download ${asset.url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  verifySha256(bytes, asset.sha256, asset.name);

  mkdirSync(cacheDir, { recursive: true });
  const work = mkdtempSync(join(cacheDir, ".download-"));
  try {
    const archive = join(work, asset.name);
    writeFileSync(archive, bytes);
    extract(archive, work, asset.binary);
    const extracted = join(work, asset.binary);
    if (!existsSync(extracted))
      throw new Error(`${asset.name} did not contain ${asset.binary}`);
    if (platform !== "win32") chmodSync(extracted, 0o755);
    // Rename last, so an interrupted run never leaves a half-written binary in the cache.
    renameSync(extracted, target);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return target;
}

/**
 * The `tar` to run. On Windows it is System32's bsdtar by full path, never a
 * PATH lookup: under Git Bash that finds Git's GNU tar, which can't read zip.
 */
export function systemTar(platform = process.platform, env = process.env) {
  if (platform !== "win32") return "tar";
  return win32.join(
    env.SystemRoot || env.windir || "C:\\Windows",
    "System32",
    "tar.exe",
  );
}

/** Extracts one member of a .tar.gz or .zip with the system `tar`. */
export function extractWithSystemTar(archive, dir, member) {
  const flags = archive.endsWith(".zip") ? "-xf" : "-xzf";
  const result = spawnSync(systemTar(), [flags, archive, "-C", dir, member], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  if (result.error)
    throw new Error(`could not run the system tar: ${result.error.message}`);
  if (result.status !== 0)
    throw new Error(
      `tar could not extract ${member}: ${String(result.stderr).trim().split("\n")[0]}`,
    );
}

async function main() {
  let binary;
  try {
    binary = await ensureBinary();
  } catch (err) {
    console.error(`infisical: ${err.message}`);
    process.exit(1);
  }
  const child = spawn(binary, process.argv.slice(2), { stdio: "inherit" });
  // Pass SIGINT and SIGTERM on, as npm itself does for its script child: a
  // signal sent to this process alone (`kill -INT`, an IDE's stop button, npm
  // forwarding one) must still reach the CLI. Ctrl-C in a terminal then
  // reaches the child twice, which at worst makes it stop sooner.
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => child.kill(sig));
  }
  child.on("error", (err) => {
    console.error(`infisical: could not start ${binary}: ${err.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => {
    process.exit(code ?? 128 + (constants.signals[signal] ?? 0));
  });
}

if (isInvokedDirectly(import.meta.url)) await main();
