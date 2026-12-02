import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path, { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { BUNDLED, FILES, WORKSPACE_SOURCES, bundledClosure, fingerprint, packageWithoutVersion, packedImages, resolveLocked } from "../desktop-fingerprint.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const LOCK = {
  packages: {
    "": {},
    "apps/desktop": { version: "0.1.0" },
    "node_modules/electron-updater": { version: "6.8.11", integrity: "sha512-eu", dependencies: { semver: "^7", "lazy-val": "^1" } },
    "node_modules/electron-updater/node_modules/semver": { version: "7.7.4", integrity: "sha512-s7" },
    "node_modules/semver": { version: "6.3.1", integrity: "sha512-s6" },
    "node_modules/lazy-val": { version: "1.0.5", integrity: "sha512-lv" },
    "node_modules/react": { version: "19.2.3", integrity: "sha512-r" },
  },
};

/** A small tree in memory: the files fingerprint() reads. */
function tree(overrides = {}) {
  const files = {
    "apps/desktop/package.json": JSON.stringify({ name: "desktop", version: "0.1.0", devDependencies: { electron: "45.4.1" } }),
    "apps/desktop/src/main/index.ts": "export const a = 1;\n",
    "apps/desktop/src/shared/variant.spec.ts": "test\n",
    "apps/desktop/electron-builder.base.yml": "icon: ../../packages/brand-assets/assets/e.png\n",
    "tools/desktop-release/package-lock.json": "{}",
    "packages/brand-assets/assets/e.png": "png",
    "packages/typescript-config/base.json": "{}",
    "packages/theme/src/tokens.ts": "export const color = {};\n",
    ".github/workflows/desktop-release.yml": "name: Desktop release\n",
    "package-lock.json": JSON.stringify(LOCK),
    ...overrides,
  };
  const tracked = Object.keys(files).filter((f) => f.startsWith("apps/desktop/") || f.startsWith("tools/desktop-release/"));
  return fingerprint({
    root: "/x",
    list: () => tracked,
    read: (file) => {
      if (!(file in files)) throw new Error(`no ${file}`);
      return Buffer.from(files[file]);
    },
  });
}

const BASE = tree();

test("the version in package.json and the unit tests don't move the fingerprint", () => {
  assert.match(BASE, /^[0-9a-f]{16}$/);
  assert.equal(tree({ "apps/desktop/package.json": JSON.stringify({ name: "desktop", version: "0.1.1", devDependencies: { electron: "45.4.1" } }) }), BASE);
  assert.equal(tree({ "apps/desktop/src/shared/variant.spec.ts": "other\n" }), BASE);
  assert.equal(packageWithoutVersion('{"version":"1.0.0","name":"d"}'), '{"name":"d"}');
});

test("the shell's code, Electron, packaging, images, tokens, tools and this workflow all move it", () => {
  for (const change of [
    { "apps/desktop/src/main/index.ts": "export const a = 2;\n" },
    { "apps/desktop/package.json": JSON.stringify({ name: "desktop", version: "0.1.0", devDependencies: { electron: "45.4.2" } }) },
    { "apps/desktop/electron-builder.base.yml": "icon: ../../packages/brand-assets/assets/e.png\nasar: false\n" },
    { "packages/brand-assets/assets/e.png": "other png" },
    { "tools/desktop-release/package-lock.json": '{"v":2}' },
    { "packages/typescript-config/base.json": '{"strict":true}' },
    { "packages/theme/src/tokens.ts": "export const color = { ground: \"#000000\" };\n" },
    { ".github/workflows/desktop-release.yml": "name: Desktop release\n# changed\n" },
  ]) {
    assert.notEqual(tree(change), BASE, Object.keys(change)[0]);
  }
});

// Most merges bump some dependency; only what the shell bundles counts.
test("the lockfile counts only for what the shell bundles", () => {
  const lock = (edit) => {
    const next = structuredClone(LOCK);
    edit(next.packages);
    return { "package-lock.json": JSON.stringify(next) };
  };
  assert.equal(tree(lock((p) => (p["node_modules/react"].version = "19.3.0"))), BASE);
  // The root semver is shadowed by electron-updater's own copy.
  assert.equal(tree(lock((p) => (p["node_modules/semver"].version = "6.3.2"))), BASE);
  assert.notEqual(tree(lock((p) => (p["node_modules/electron-updater/node_modules/semver"].integrity = "sha512-x"))), BASE);
  assert.notEqual(tree(lock((p) => (p["node_modules/lazy-val"].version = "1.0.6"))), BASE);
  assert.throws(() => tree(lock((p) => delete p["node_modules/lazy-val"])), /no entry for lazy-val/);
});

test("a dependency resolves where npm installs it: nested first, then each parent", () => {
  assert.equal(resolveLocked(LOCK.packages, "node_modules/electron-updater", "semver"), "node_modules/electron-updater/node_modules/semver");
  assert.equal(resolveLocked(LOCK.packages, "node_modules/electron-updater", "lazy-val"), "node_modules/lazy-val");
  assert.equal(resolveLocked(LOCK.packages, "apps/desktop", "electron-updater"), "node_modules/electron-updater");
  assert.equal(resolveLocked(LOCK.packages, "apps/desktop", "nope"), null);
  assert.deepEqual(bundledClosure(LOCK, "apps/desktop", ["electron-updater"]).length, 3);
});

test("packaging files name their images relative to themselves", () => {
  assert.deepEqual(packedImages("apps/desktop/electron-builder.yml", "a: ../../packages/x/a.png\nb: ../../packages/x/a.png\n"), [
    "packages/x/a.png",
  ]);
});

// BUNDLED must be everything scripts/bundle.mjs compiles in: a library the
// shell imports and the list misses would change the app without changing
// the fingerprint.
test("BUNDLED is every library the shell imports, and the bundle keeps only electron outside", () => {
  const src = join(REPO, "apps/desktop/src");
  const imports = new Set();
  for (const entry of readdirSync(src, { recursive: true })) {
    if (!/\.ts$/.test(entry) || /\.spec\.ts$/.test(entry)) continue;
    for (const match of readFileSync(join(src, entry), "utf8").matchAll(/^(?:import|export|\})[^\n]*?(?:from\s+|import\s+)["']([^"'.][^"']*)["'];?\s*$/gm)) {
      imports.add(match[1]);
    }
  }
  const libraries = [...imports].filter((name) => name !== "electron" && !name.startsWith("node:")).sort();
  assert.deepEqual(libraries, [...BUNDLED, ...Object.keys(WORKSPACE_SOURCES)].sort());
  // Each workspace module is the one file its package exports it as, and
  // that file imports nothing, so the file alone is the whole input.
  for (const [specifier, file] of Object.entries(WORKSPACE_SOURCES)) {
    const [scope, name, ...rest] = specifier.split("/");
    const pkg = JSON.parse(readFileSync(join(REPO, path.dirname(path.dirname(file)), "package.json"), "utf8"));
    assert.equal(pkg.name, `${scope}/${name}`);
    assert.equal(path.join(path.dirname(path.dirname(file)), pkg.exports[`./${rest.join("/")}`]), path.normalize(file));
    assert.doesNotMatch(readFileSync(join(REPO, file), "utf8"), /^\s*(?:import|export)\b[^\n]*\bfrom\s/m);
    assert.ok(FILES.includes(file));
  }
  assert.match(readFileSync(join(REPO, "apps/desktop/scripts/bundle.mjs"), "utf8"), /external: \["electron"\]/);
  const tsconfig = JSON.parse(readFileSync(join(REPO, "apps/desktop/tsconfig.json"), "utf8"));
  assert.equal(tsconfig.extends, "@repo/typescript-config/base.json");
});

test("the real tree fingerprints", () => {
  assert.match(fingerprint({ root: REPO }), /^[0-9a-f]{16}$/);
});
