#!/usr/bin/env node

// React pin gate (#8511): every place this repo names a version of `react`,
// `react-dom` or `react-test-renderer` names the same exact one, and the
// lockfile installs only that one.
//
// Why a gate. React Native bundles its renderer, and that renderer needs
// exactly the `react` it was built against at runtime. React Native's own peer
// range is a caret, so when one workspace widens its React to a caret, or moves
// alone, npm can hoist a newer React without complaint. `apps/mobile` then
// dies on first render ("Invalid hook call" / "Incompatible React versions"),
// and nothing else in CI renders the phone app, so every other check stays
// green. Until this check, the only guard was a paragraph in AGENTS.md.
//
// Three checks, all offline:
//
// 1. Every `react`, `react-dom` and `react-test-renderer` entry in the
//    `dependencies`, `devDependencies` or `optionalDependencies` of the root or
//    a workspace, and in the root `overrides`, is an exact version (no caret, tilde, range or tag), and they
//    are all the same one. `peerDependencies` are not read: a range is what a
//    peer is for. The root `overrides` must name `react`, and must name
//    `react-dom` when any workspace declares it, because the override is what
//    stops a transitive copy from resolving to something newer.
// 2. Every copy of those packages in package-lock.json, hoisted or nested, is
//    that version. A second copy is the failure this gate exists for.
// 3. When the installed `expo` carries its `bundledNativeModules.json`, the pin
//    equals the `react` that map names: the SDK's own statement of the React it
//    ships against. Without node_modules this part is skipped, and says so;
//    `--require-expo-map` makes a missing map a failure, for the CI job that
//    has run `npm ci` (`mobile-validate`).
//
// The always-on run is scripts/ci/__tests__/check-react-pin.test.mjs, in the
// required `ci-scripts-tests` job, which needs no install.
//
// What a green run does NOT prove: that the app renders. It proves the versions
// agree, which is the cause of the one failure described above.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { installedPackageDir, lockfileCopies } from "./check-expo-sdk-line.mjs";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

/** The packages that must all sit on one exact version. */
export const PINNED_PACKAGES = ["react", "react-dom", "react-test-renderer"];

const WORKSPACE_PARENTS = ["apps", "packages"];
const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"];
const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Whether `value` is one exact version, the only form the pin may take. */
export function isExactVersion(value) {
  return typeof value === "string" && EXACT.test(value);
}

/**
 * Every place a manifest names one of the pinned packages:
 * `[{ site, name, value }]`, where `site` reads like
 * `apps/web/package.json dependencies`. `rootManifest` contributes its
 * `overrides`; it and each workspace contribute their dependency sections.
 */
export function pinSites({ rootManifest, workspaces }) {
  const sites = [];
  for (const name of PINNED_PACKAGES) {
    const value = rootManifest?.overrides?.[name];
    if (value !== undefined) sites.push({ site: "package.json overrides", name, value });
  }
  for (const { path, manifest } of [{ path: "package.json", manifest: rootManifest }, ...workspaces]) {
    for (const section of SECTIONS) {
      for (const name of PINNED_PACKAGES) {
        const value = manifest?.[section]?.[name];
        if (value !== undefined) sites.push({ site: `${path} ${section}`, name, value });
      }
    }
  }
  return sites;
}

/** Every copy of a pinned package package-lock.json installs: `[{ path, name, version }]`. */
export function lockfileReactCopies(lock) {
  return lockfileCopies(lock).filter((copy) => PINNED_PACKAGES.includes(copy.name));
}

/**
 * What is wrong with the pin, as lines a person can act on. Empty when every
 * site, every lockfile copy and (when given) the Expo map agree.
 *
 * `bundledReact` is the `react` entry of Expo's bundled map: undefined when the
 * map isn't installed, null when it is installed and names no `react`.
 */
export function reactPinViolations({ sites, copies, bundledReact }) {
  const violations = [];
  const reactOverride = sites.find((s) => s.site === "package.json overrides" && s.name === "react");
  if (!reactOverride) {
    return [
      "package.json overrides: no `react` entry. The override is what keeps a transitive React on the pin; add it back at the version the workspaces declare.",
    ];
  }
  if (!isExactVersion(reactOverride.value)) {
    return [
      `package.json overrides: react is ${JSON.stringify(reactOverride.value)}, not one exact version. Write it as x.y.z with no caret, tilde or range.`,
    ];
  }
  const pin = reactOverride.value;

  for (const { site, name, value } of sites) {
    if (site === reactOverride.site && name === "react") continue;
    if (!isExactVersion(value)) {
      violations.push(`${site}: ${name} is ${JSON.stringify(value)}, not an exact version. Set it to ${pin}.`);
    } else if (value !== pin) {
      violations.push(`${site}: ${name} is ${value}, but the root override pins react to ${pin}. Set it to ${pin}.`);
    }
  }
  const declaresDom = sites.some((s) => s.name === "react-dom" && s.site !== "package.json overrides");
  const overridesDom = sites.some((s) => s.name === "react-dom" && s.site === "package.json overrides");
  if (declaresDom && !overridesDom) {
    violations.push(`package.json overrides: no \`react-dom\` entry, though a workspace declares it. Add "react-dom": "${pin}".`);
  }

  for (const { path, name, version } of copies) {
    if (version !== pin) {
      violations.push(
        `package-lock.json ${path}: installs ${name}@${version}, not ${pin}. A second React is what breaks the phone app; re-resolve only the React entries (never a full lockfile rebuild).`,
      );
    }
  }
  if (!copies.some((c) => c.path === "node_modules/react")) {
    violations.push("package-lock.json: no hoisted node_modules/react entry, so there is nothing to compare the pin with.");
  }

  if (bundledReact === null) {
    violations.push(
      "node_modules/expo/bundledNativeModules.json: no `react` entry, so the pin can't be compared with the SDK. Expo moved or renamed it; find where the SDK now states its React and update scripts/check-react-pin.mjs.",
    );
  } else if (bundledReact !== undefined && bundledReact !== pin) {
    violations.push(
      `node_modules/expo/bundledNativeModules.json: the installed Expo SDK ships against react ${JSON.stringify(bundledReact)}, but the pin is ${pin}. Move the pin with the SDK, not ahead of or behind it.`,
    );
  }
  return violations;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** The workspace manifests under apps/ and packages/: `[{ path, manifest }]`. */
export function readWorkspaces(root) {
  const workspaces = [];
  for (const parent of WORKSPACE_PARENTS) {
    const dir = join(root, parent);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name, "package.json");
      if (existsSync(path)) workspaces.push({ path: `${parent}/${name}/package.json`, manifest: readJson(path) });
    }
  }
  return workspaces;
}

export function main(root = process.cwd(), { requireExpoMap = false } = {}) {
  const sites = pinSites({ rootManifest: readJson(join(root, "package.json")), workspaces: readWorkspaces(root) });
  const copies = lockfileReactCopies(readJson(join(root, "package-lock.json")));

  // The copy of expo that apps/mobile resolves, as check-expo-sdk-line.mjs reads it.
  const expoDir = installedPackageDir(root, "expo");
  const mapPath = expoDir && existsSync(join(expoDir, "bundledNativeModules.json")) ? join(expoDir, "bundledNativeModules.json") : null;
  const bundledReact = mapPath ? (readJson(mapPath).react ?? null) : undefined;

  const violations = reactPinViolations({ sites, copies, bundledReact });
  if (!mapPath && requireExpoMap) {
    violations.push("expo's bundledNativeModules.json is not installed, so the pin can't be compared with the SDK (run npm ci).");
  }
  const pin = sites.find((s) => s.site === "package.json overrides" && s.name === "react")?.value ?? null;
  return { pin, sites: sites.length, copies: copies.length, expoMapChecked: Boolean(mapPath), violations };
}

if (isInvokedDirectly(import.meta.url)) {
  const { pin, sites, copies, expoMapChecked, violations } = main(process.cwd(), {
    requireExpoMap: process.argv.includes("--require-expo-map"),
  });
  if (violations.length === 0) {
    console.log(
      `✓ react ${pin}: ${sites} declarations and ${copies} lockfile copies agree` +
        (expoMapChecked ? ", and it is the React the installed Expo SDK ships against" : " (Expo's map is not installed, so the SDK comparison was skipped)"),
    );
    process.exit(0);
  }
  console.error("\n✗ React pin check failed.\n");
  for (const v of violations) console.error(`  ${v}`);
  console.error(
    "\n  React is pinned to one exact version everywhere, because React Native's bundled renderer\n" +
      "  needs exactly that React at runtime and nothing else in CI renders the phone app.\n" +
      "  Fix: set every site above to the same x.y.z in one commit. The target is the `react` entry of\n" +
      "  node_modules/expo/bundledNativeModules.json, and it moves only with an Expo SDK upgrade.\n",
  );
  process.exit(1);
}
