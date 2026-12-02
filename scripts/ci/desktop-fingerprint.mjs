#!/usr/bin/env node

// The desktop wrapper's fingerprint: one hash of everything that goes into a
// signed desktop build (#6409). Two commits with the same fingerprint package
// the same app, so a release is needed only when it changes. Web changes never
// move it: the app is a window on the web app.
//
// What it covers, read from the tree at `root` (a checkout of the commit, never
// run, only read):
//   - every tracked file under apps/desktop except its unit tests, and
//     apps/desktop/package.json without its `version` (the release assigns the
//     version, so it must not count as a change);
//   - tools/desktop-release, the pinned packaging tools;
//   - the brand images the packaging files point at (`../../packages/...`);
//   - the TypeScript base config apps/desktop/tsconfig.json extends;
//   - the root lockfile's entries for what the shell bundles (BUNDLED and
//     everything they depend on): their versions and checksums, nothing else
//     of the lockfile, so an unrelated dependency bump starts no build;
//   - the release workflow itself, which decides how the app is signed.
//
// A missed input is a change that ships no build, so the list errs wide: a lint
// config edit releases an identical app under a new version, which costs one
// build and nothing else.
//
// Usage: node scripts/ci/desktop-fingerprint.mjs [root]   (prints the fingerprint)
// Unit tests: scripts/ci/__tests__/desktop-fingerprint.test.mjs.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/** Packages scripts/bundle.mjs compiles into the shell; a test holds this to its imports. */
export const BUNDLED = ["electron-updater"];

/** Tracked paths whose every file counts, except TESTS. */
export const TREES = ["apps/desktop", "tools/desktop-release"];

/**
 * Workspace modules scripts/bundle.mjs compiles into the shell, each with the
 * one source file it is (#6447: the frame draws from the new Frapp's tokens).
 * The file counts, so a token change builds a new app. A test holds this, with
 * BUNDLED, to the shell's imports and to the package's own exports.
 */
export const WORKSPACE_SOURCES = { "@repo/theme/tokens": "packages/theme/src/tokens.ts" };

/** Single files that count. */
export const FILES = [
  "packages/typescript-config/base.json",
  ".github/workflows/desktop-release.yml",
  ...Object.values(WORKSPACE_SOURCES),
];

/** Unit tests are not in the app. */
const TESTS = /\.(spec|test)\.[cm]?[jt]sx?$/;

/** The packaging files, whose `../../` paths name the images packed into the app. */
const PACKAGING = /^apps\/desktop\/electron-builder[^/]*\.yml$/;
const PACKED_PATH = /(?:\.\.\/)+[\w@./-]+\.(?:png|ico|icns|svg)/g;

/** Fingerprints are this many hex digits: short enough for an artifact name. */
export const LENGTH = 16;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** apps/desktop/package.json as it counts: without `version`. */
export function packageWithoutVersion(text) {
  const { version: _version, ...rest } = JSON.parse(text);
  return JSON.stringify(rest);
}

/** The images a packaging file packs, as paths from the repository root. */
export function packedImages(configPath, text) {
  const from = path.posix.dirname(configPath);
  return [...new Set(text.match(PACKED_PATH) ?? [])].map((rel) => path.posix.normalize(path.posix.join(from, rel)));
}

/**
 * Where npm installs `name` for the package at `from` (a lockfile key, "" for
 * the root): its own node_modules, then each enclosing one, then the root's.
 */
export function resolveLocked(packages, from, name) {
  let at = from;
  for (;;) {
    const key = `${at ? `${at}/` : ""}node_modules/${name}`;
    if (packages[key]) return key;
    if (!at) return null;
    const cut = at.lastIndexOf("/node_modules/");
    at = cut === -1 ? "" : at.slice(0, cut);
  }
}

/**
 * `name@version integrity` for every lockfile entry the bundled packages pull
 * in, starting from the workspace at `workspace`. Throws on a dependency the
 * lockfile can't resolve, because a fingerprint that skipped it would miss
 * its changes.
 */
export function bundledClosure(lock, workspace, roots) {
  const packages = lock.packages ?? {};
  const seen = new Set();
  const lines = [];
  const visit = (from, name, optional) => {
    let key = resolveLocked(packages, from, name);
    if (!key) {
      if (optional) return;
      throw new Error(`The lockfile has no entry for ${name} (needed by ${from || "the root"}).`);
    }
    if (packages[key].link) key = packages[key].resolved;
    if (seen.has(key)) return;
    seen.add(key);
    const entry = packages[key] ?? {};
    lines.push(`${key}@${entry.version ?? ""} ${entry.integrity ?? ""}`);
    for (const dep of Object.keys(entry.dependencies ?? {})) visit(key, dep, false);
    for (const dep of Object.keys(entry.optionalDependencies ?? {})) visit(key, dep, true);
  };
  for (const name of roots) visit(workspace, name, false);
  return lines.sort();
}

/** The tracked files of `root` under `trees`, from git. */
function trackedFiles(root, trees) {
  return execFileSync("git", ["ls-files", "-z", "--", ...trees], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

/**
 * The fingerprint of the tree at `root`. `list` and `read` are git and the
 * file system unless a test passes others.
 */
export function fingerprint({
  root,
  list = (trees) => trackedFiles(root, trees),
  read = (file) => readFileSync(path.join(root, file)),
} = {}) {
  const files = list(TREES).filter((file) => !TESTS.test(file));
  if (!files.includes("apps/desktop/package.json")) throw new Error(`${root} has no apps/desktop/package.json.`);
  const images = files.filter((file) => PACKAGING.test(file)).flatMap((file) => packedImages(file, read(file).toString("utf8")));
  const entries = new Map();
  for (const file of [...files, ...images, ...FILES]) {
    const content = file === "apps/desktop/package.json" ? packageWithoutVersion(read(file).toString("utf8")) : read(file);
    entries.set(file, sha256(content));
  }
  const lock = JSON.parse(read("package-lock.json").toString("utf8"));
  entries.set("package-lock.json#bundled", sha256(bundledClosure(lock, "apps/desktop", BUNDLED).join("\n")));
  const lines = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([file, hash]) => `${file} ${hash}`);
  return sha256(lines.join("\n")).slice(0, LENGTH);
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    console.log(fingerprint({ root: path.resolve(process.argv[2] ?? ".") }));
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
