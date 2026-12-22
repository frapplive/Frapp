import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// check-react-pin.mjs is a gate under scripts/ (a peer of the other
// check-*.mjs gates); its test lives here so the `test:ci-scripts` glob, and
// with it the required `ci-scripts-tests` job, runs it.
import { isExactVersion, lockfileReactCopies, main, pinSites, reactPinViolations } from "../../check-react-pin.mjs";

// The failure this gate exists for is silent everywhere else: one workspace's
// React moves or widens, npm hoists a second React, and the phone app dies on
// first render while every other check stays green (#8511). So most cases here
// are one site slipping alone.

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

const lock = (packages) => ({ packages });
const goodLock = lock({
  "node_modules/react": { version: "19.2.3" },
  "node_modules/react-dom": { version: "19.2.3" },
});

function tree({ override = { react: "19.2.3", "react-dom": "19.2.3" }, web = "19.2.3", mobile = "19.2.3", webDom = "19.2.3" } = {}) {
  return pinSites({
    rootManifest: { overrides: override },
    workspaces: [
      { path: "apps/web/package.json", manifest: { dependencies: { react: web, "react-dom": webDom } } },
      { path: "apps/mobile/package.json", manifest: { dependencies: { react: mobile }, devDependencies: { "react-test-renderer": mobile } } },
      { path: "packages/hooks/package.json", manifest: { devDependencies: { react: "19.2.3" }, peerDependencies: { react: "^19.0.0" } } },
    ],
  });
}

const violations = (sites, copies = lockfileReactCopies(goodLock), bundledReact = "19.2.3") =>
  reactPinViolations({ sites, copies, bundledReact });

test("exact versions only", () => {
  assert.equal(isExactVersion("19.2.3"), true);
  assert.equal(isExactVersion("19.3.0-canary.1"), true);
  for (const loose of ["^19.2.3", "~19.2.3", "19.2", "19.x", ">=19.2.3", "latest", "", undefined, 19]) {
    assert.equal(isExactVersion(loose), false, `${JSON.stringify(loose)} is not an exact version`);
  }
});

test("a tree where every site agrees passes", () => {
  assert.deepEqual(violations(tree()), []);
});

test("a peer range is not a pin site", () => {
  assert.ok(!tree().some((s) => s.site.includes("peerDependencies")));
});

test("one workspace widened to a caret fails, naming the site and the fix", () => {
  const found = violations(tree({ web: "^19.2.3" }));
  assert.equal(found.length, 1);
  assert.match(found[0], /^apps\/web\/package\.json dependencies: react is "\^19\.2\.3", not an exact version\. Set it to 19\.2\.3\.$/);
});

test("one workspace moved alone fails", () => {
  const found = violations(tree({ mobile: "19.2.4" }));
  assert.deepEqual(
    found.map((v) => v.split(":")[0]),
    ["apps/mobile/package.json dependencies", "apps/mobile/package.json devDependencies"],
  );
  assert.match(found[0], /react is 19\.2\.4, but the root override pins react to 19\.2\.3/);
});

test("react-dom is held to the same version as react", () => {
  assert.match(violations(tree({ webDom: "19.2.4" }))[0], /react-dom is 19\.2\.4/);
  assert.match(violations(tree({ override: { react: "19.2.3", "react-dom": "19.2.4" } }))[0], /^package\.json overrides: react-dom is 19\.2\.4/);
});

test("the root override must exist, be exact, and cover react-dom", () => {
  assert.match(violations(tree({ override: {} }))[0], /no `react` entry/);
  assert.match(violations(tree({ override: { react: "^19.2.3" } }))[0], /not one exact version/);
  assert.match(violations(tree({ override: { react: "19.2.3" } }))[0], /no `react-dom` entry/);
});

test("a second React in the lockfile fails, hoisted or nested", () => {
  const nested = lock({ ...goodLock.packages, "apps/mobile/node_modules/react": { version: "19.3.0" } });
  const found = violations(tree(), lockfileReactCopies(nested));
  assert.equal(found.length, 1);
  assert.match(found[0], /package-lock\.json apps\/mobile\/node_modules\/react: installs react@19\.3\.0, not 19\.2\.3/);
  assert.match(found[0], /never a full lockfile rebuild/);

  const hoisted = lock({ "node_modules/react": { version: "19.3.0" }, "node_modules/react-dom": { version: "19.2.3" } });
  assert.match(violations(tree(), lockfileReactCopies(hoisted))[0], /node_modules\/react: installs react@19\.3\.0/);
});

test("the root manifest and optionalDependencies are pin sites too", () => {
  const sites = pinSites({
    rootManifest: { overrides: { react: "19.2.3" }, devDependencies: { "react-test-renderer": "^19.2.3" } },
    workspaces: [{ path: "apps/web/package.json", manifest: { optionalDependencies: { react: "~19.2.3" } } }],
  });
  assert.deepEqual(
    violations(sites).map((v) => v.split(":")[0]),
    ["package.json devDependencies", "apps/web/package.json optionalDependencies"],
  );
});

test("lockfile copies: workspace links and look-alike names are not React", () => {
  const copies = lockfileReactCopies(
    lock({
      "node_modules/react": { version: "19.2.3" },
      "node_modules/react-native": { version: "0.86.2" },
      "node_modules/react-is": { version: "18.0.0" },
      "node_modules/@types/react": { version: "19.0.0" },
      "node_modules/preact": { version: "10.0.0" },
      "node_modules/@frapp/hooks": { link: true },
    }),
  );
  assert.deepEqual(copies, [{ path: "node_modules/react", name: "react", version: "19.2.3" }]);
});

test("a lockfile with no React at all fails rather than passing on nothing", () => {
  assert.match(violations(tree(), []).at(-1), /no hoisted node_modules\/react entry/);
});

test("the pin must be the React the installed Expo SDK ships against", () => {
  assert.match(violations(tree(), lockfileReactCopies(goodLock), "19.3.0").at(-1), /ships against react "19\.3\.0", but the pin is 19\.2\.3/);
  // No map installed: nothing to compare, and no failure from the pure check.
  assert.deepEqual(violations(tree(), lockfileReactCopies(goodLock), undefined), []);
  // A map that no longer names react compared nothing, so it must not read as a pass.
  assert.match(violations(tree(), lockfileReactCopies(goodLock), null).at(-1), /no `react` entry/);
});

function scratchRepo(t, { webReact = "19.2.3" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "react-pin-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "apps/web"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ overrides: { react: "19.2.3", "react-dom": "19.2.3" } }));
  writeFileSync(join(root, "apps/web/package.json"), JSON.stringify({ dependencies: { react: webReact, "react-dom": "19.2.3" } }));
  writeFileSync(join(root, "package-lock.json"), JSON.stringify(goodLock));
  return root;
}

test("main: without node_modules the SDK comparison is skipped, unless the job requires it", (t) => {
  const root = scratchRepo(t);
  const relaxed = main(root);
  assert.deepEqual(relaxed.violations, []);
  assert.equal(relaxed.expoMapChecked, false);
  const strict = main(root, { requireExpoMap: true });
  assert.match(strict.violations[0], /bundledNativeModules\.json is not installed/);
});

test("main: an installed Expo map with no react entry fails", (t) => {
  const root = scratchRepo(t);
  mkdirSync(join(root, "node_modules/expo"), { recursive: true });
  writeFileSync(join(root, "node_modules/expo/package.json"), "{}");
  writeFileSync(join(root, "node_modules/expo/bundledNativeModules.json"), JSON.stringify({ "expo-font": "~57.0.0" }));
  const result = main(root, { requireExpoMap: true });
  assert.equal(result.expoMapChecked, true);
  assert.match(result.violations[0], /no `react` entry/);
});

test("main: reads the workspace manifests from disk", (t) => {
  const result = main(scratchRepo(t, { webReact: "^19.2.3" }));
  assert.equal(result.pin, "19.2.3");
  assert.match(result.violations[0], /^apps\/web\/package\.json dependencies: react is "\^19\.2\.3"/);
});

// The always-on run. `ci-scripts-tests` is required and runs on every pull
// request and in the merge queue with no install, so this is what stops a
// drifted pin from merging; `mobile-validate` adds the Expo comparison.
test("this repository's React pin holds", () => {
  const { pin, sites, copies, violations: found } = main(REPO_ROOT);
  assert.deepEqual(found, [], `React pin check failed:\n  ${found.join("\n  ")}\nSet every site to the same exact version in one commit.`);
  assert.ok(isExactVersion(pin));
  assert.ok(sites >= 6, `expected the root override and at least five workspaces to declare React, found ${sites} declarations`);
  assert.ok(copies >= 2);
});
