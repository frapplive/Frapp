#!/usr/bin/env node

/**
 * Architectural boundary gate (dependency-cruiser).
 *
 * Runs depcruise once per workspace, normalises every reported path back to
 * repo-root-relative, and fails on any violation not present in the committed
 * baseline.
 *
 * One check is this script's own rather than a depcruise rule: the chain half of
 * the UI cutover's fence, walked over each app's cruised graph. See
 * `fenceChainViolations`.
 *
 * ## Why per-workspace, and why this script exists at all
 *
 * `apps/web` and `apps/mobile` each map `@/*` to their OWN root, so no single
 * alias table resolves both, and a tsconfig's `include` globs resolve relative
 * to the cwd rather than to the tsconfig — so passing `--ts-config
 * apps/web/tsconfig.json` from the repo root fails outright with TS18003. The
 * only correct resolution is one run per workspace with that workspace as cwd.
 *
 * The failure this avoids is silent rather than loud: cruising everything from
 * the repo root "worked" and reported **792 unresolvable-module violations**
 * that were purely `@/*` failing to resolve. Baselining that run would have
 * grandfathered 792 phantoms and left the real rules asleep underneath them.
 * Resolved correctly, `apps/web` cruises clean.
 *
 * ## Why the baseline is ours rather than `--ignore-known`
 *
 * depcruise's native `--ignore-known` compares the paths a run reports, which
 * here are workspace-relative — so `src/index.ts` would be ambiguous across 17
 * workspaces, and one shared file could not express which one it meant. Paths
 * are normalised to repo-root-relative first and matched here instead, which
 * keeps a single greppable baseline and makes the matching unit-testable
 * (scripts/ci/__tests__/check-dep-cruiser.test.mjs). The rollout posture is the
 * one `--ignore-known` is for: hard gate immediately, existing violations
 * grandfathered.
 *
 * Usage:
 *   node scripts/check-dep-cruiser.mjs                  # check (CI + local)
 *   node scripts/check-dep-cruiser.mjs --update-baseline # re-record
 *   node scripts/check-dep-cruiser.mjs --workspace apps/api
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE_PATH = path.join(REPO_ROOT, "scripts/dependency-cruiser-known-violations.json");
const CONFIG_PATH = path.join(REPO_ROOT, "scripts/dependency-cruiser.cjs");
const { uiFence } = createRequire(import.meta.url)("./ui-fence.cjs");

/** The chain half of the UI cutover's fence; see `fenceChainViolations`. */
export const FENCE_CHAIN_RULE = "new-ui-no-legacy-reachable";

/** Workspace globs, matching the root package.json `workspaces` field. */
const WORKSPACE_ROOTS = ["apps", "packages"];

/** Extensions depcruise reports for resolved source modules. */
const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".vue",
  ".svelte",
]);

/**
 * A violation's identity for baseline purposes: the rule plus the edge it
 * fired on. Deliberately NOT line numbers — a baseline keyed on lines churns on
 * every unrelated edit above the import, which is how a grandfather file turns
 * into noise nobody re-records.
 */
export function violationKey({ rule, from, to }) {
  return `${rule}\u0000${from}\u0000${to}`;
}

/**
 * Rewrite a workspace-relative path to repo-root-relative.
 *
 * depcruise reports paths relative to its cwd, so an import that leaves the
 * workspace comes back as `../../packages/hooks/src/x.ts`. Resolving against
 * the workspace and re-relativising against the repo root collapses both forms
 * to one canonical spelling, which is what makes a single baseline possible.
 */
export function toRepoRelative(workspace, filePath) {
  if (!filePath) return filePath;

  // Anything not explicitly relative or absolute is ambiguous by shape:
  // depcruise reports a local file as bare `src/domain/user.ts`, which is
  // structurally identical to the bare specifier `fs/promises`. The
  // distinguishing feature is the extension — depcruise reports resolved
  // source files with one, and bare specifiers almost never carry one.
  //
  // Worth spelling out because two more obvious rules are both wrong. Matching
  // on "has a slash" turns `fs/promises` into `apps/api/fs/promises`, writing a
  // fabricated path into the baseline key. Testing existence on disk is
  // accurate but makes normalisation filesystem-dependent, so the same input
  // normalises differently depending on what happens to be checked out.
  if (!filePath.startsWith(".") && !filePath.startsWith("/")) {
    // Not workspace-owned: node_modules resolves against the hoisted root, and
    // a scope or an unresolved `@/…` alias is a specifier, not a path.
    if (filePath.startsWith("node_modules/") || filePath.startsWith("@")) return filePath;
    if (!SOURCE_EXTENSIONS.has(path.extname(filePath))) return filePath;
  }

  const absolute = path.resolve(REPO_ROOT, workspace, filePath);
  return path.relative(REPO_ROOT, absolute).split(path.sep).join("/");
}

function discoverWorkspaces() {
  const found = [];
  for (const root of WORKSPACE_ROOTS) {
    const dir = path.join(REPO_ROOT, root);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const workspace = `${root}/${entry.name}`;
      if (!existsSync(path.join(REPO_ROOT, workspace, "package.json"))) continue;
      found.push(workspace);
    }
  }
  return found.sort();
}

/**
 * Whether the workspace has any source worth cruising.
 *
 * A workspace with no JS/TS at all (`packages/brand-assets`, `packages/typescript-config`)
 * must be skipped, because depcruise errors on an empty input set rather than
 * reporting nothing. But the test has to be "does it contain source", not "does
 * it have a src/ directory": `packages/eslint-config` keeps real JavaScript at
 * its package root (`base.js`, `next.js`), which every app's flat config
 * imports. A directory-name check skipped it, and because each cruise drops
 * violations from outside its own workspace, its files were then covered by
 * nothing at all.
 */
function hasCruisableSource(workspace) {
  const dir = path.join(REPO_ROOT, workspace);
  const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".next", ".expo", ".turbo"]);

  const walk = (current, depth) => {
    if (depth > 3) return false;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (walk(path.join(current, entry.name), depth + 1)) return true;
      } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
        return true;
      }
    }
    return false;
  };

  return walk(dir, 0);
}

/**
 * The chain half of the UI cutover's fence (`spec/ui/cutover.md` § The fence): nothing fenced
 * is reachable from the new tree through any chain of imports, so an open `lib/` module or a
 * shared package cannot carry legacy UI across.
 *
 * One breadth-first pass over the graph the cruise already built, from every checked new-tree
 * file at once. dependency-cruiser's own `reachable` rule gave the same verdict by searching
 * from each new-tree file to each legacy file, whose cost grew steeply with the new tree
 * (#6516; the numbers are in docs/ci-cd/quality-gates.md), and it printed one line per legacy
 * module a bad import led to, for every new-tree file that reached it.
 *
 * A violation is one import that crosses the fence: an edge from a module the new tree
 * reaches into a fenced one. It is reported once, as the shortest chain to it, and
 * `alsoFrom` names the other new-tree files that lead to the same import. The walk stops at
 * the fenced module, so what legacy itself imports is never listed. An import written in a
 * checked new-tree file is left to `new-ui-no-legacy`, which reports exactly those.
 *
 * A chain is never grandfathered (`newViolations`, `fenceChainRefusal`): the file it is named
 * by is whichever new-tree file is nearest, which another file can change, so a baseline entry
 * for one could neither stay matched nor tell two imports to one module apart.
 *
 * `modules` is the cruise report's `modules`; `fence` is `uiFence(workspace)`. Paths in and
 * out are relative to the app.
 */
export function fenceChainViolations(modules, fence) {
  const newTree = new RegExp(fence.newTree);
  const tests = new RegExp(fence.newTreeTests);
  const fencedPath = new RegExp(fence.fenced);
  const open = fence.open.map((pattern) => new RegExp(pattern));
  const isChecked = (file) => newTree.test(file) && !tests.test(file);
  const isFenced = (file) => fencedPath.test(file) && !open.some((pattern) => pattern.test(file));

  // Sorted throughout, so the chain reported for an import is the same on every run.
  const imports = new Map();
  for (const module of modules) {
    const resolved = (module.dependencies ?? []).filter((d) => !d.couldNotResolve).map((d) => d.resolved);
    imports.set(module.source, [...new Set(resolved)].sort());
  }
  const checked = [...imports.keys()].filter(isChecked).sort();

  const parent = new Map(checked.map((file) => [file, null]));
  const chainTo = (file) => {
    const chain = [];
    for (let at = file; at !== null; at = parent.get(at)) chain.unshift(at);
    return chain;
  };
  const crossings = [];
  const queue = [...checked];
  for (let head = 0; head < queue.length; head += 1) {
    const file = queue[head];
    for (const imported of imports.get(file) ?? []) {
      if (isFenced(imported)) {
        if (!isChecked(file)) crossings.push({ file, imported });
      } else if (!parent.has(imported)) {
        parent.set(imported, file);
        queue.push(imported);
      }
    }
  }
  if (crossings.length === 0) return [];

  // Who else leads to each crossing: walk the same graph backwards from the importing module.
  const importers = new Map();
  for (const [file, list] of imports) {
    if (!parent.has(file)) continue;
    for (const imported of list) {
      if (!importers.has(imported)) importers.set(imported, []);
      importers.get(imported).push(file);
    }
  }
  return crossings.map(({ file, imported }) => {
    const via = [...chainTo(file), imported];
    const seen = new Set([file]);
    const stack = [file];
    while (stack.length > 0) {
      for (const importer of importers.get(stack.pop()) ?? []) {
        if (seen.has(importer)) continue;
        seen.add(importer);
        stack.push(importer);
      }
    }
    const alsoFrom = checked.filter((source) => seen.has(source) && source !== via[0]);
    return { rule: FENCE_CHAIN_RULE, from: via[0], to: imported, via, alsoFrom };
  });
}

function cruise(workspace, allWorkspaces) {
  const cwd = path.join(REPO_ROOT, workspace);
  const args = [".", "--config", CONFIG_PATH, "--output-type", "json"];

  const siblingApps = workspace.startsWith("apps/")
    ? allWorkspaces
        .filter((w) => w.startsWith("apps/") && w !== workspace)
        .map((w) => w.slice("apps/".length))
    : [];

  // Only pass a tsconfig when the workspace has one; depcruise resolves its
  // `include` globs against the cwd, which is exactly why cwd is the workspace.
  if (existsSync(path.join(cwd, "tsconfig.json"))) {
    args.push("--ts-config", "tsconfig.json");
  }

  let stdout;
  try {
    stdout = execFileSync("npx", ["depcruise", ...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      env: {
        ...process.env,
        DEPCRUISE_WORKSPACE: workspace,
        DEPCRUISE_SIBLING_APPS: siblingApps.join(","),
      },
    });
  } catch (error) {
    // depcruise exits non-zero when it finds violations — that is the normal
    // path here, and stdout still holds the JSON report.
    stdout = error.stdout;
    if (!stdout || !stdout.trim().startsWith("{")) {
      const detail = (error.stderr || error.stdout || error.message || "").toString().trim();
      throw new Error(`depcruise failed in ${workspace}:\n${detail}`);
    }
  }

  return reportViolations(JSON.parse(stdout), workspace);
}

/**
 * One workspace's violations from its cruise report, paths repo-root-relative: what
 * dependency-cruiser's rules found in the workspace's own files, then the fence's chains.
 */
export function reportViolations(report, workspace) {
  const fence = uiFence(workspace);
  const chains = fence
    ? fenceChainViolations(report.modules ?? [], fence).map((v) => ({
        rule: v.rule,
        severity: "error",
        workspace,
        from: toRepoRelative(workspace, v.from),
        to: toRepoRelative(workspace, v.to),
        via: v.via.map((step) => toRepoRelative(workspace, step)),
        alsoFrom: v.alsoFrom.map((file) => toRepoRelative(workspace, file)),
      }))
    : [];
  return [
    ...(report.summary?.violations ?? [])
      .map((v) => ({
        rule: v.rule.name,
        severity: v.rule.severity,
        workspace,
        from: toRepoRelative(workspace, v.from),
        to: toRepoRelative(workspace, v.to),
        // A cycle's value is the loop it names, which from/to alone does not show.
        cycle: v.cycle
          ? v.cycle.map((step) => (typeof step === "string" ? step : step.name))
          : undefined,
      }))
      // Each workspace answers only for its OWN files. depcruise follows imports
      // into `packages/*`, so cruising apps/web also evaluates every rule against
      // packages/hooks — reporting the same violation once per consuming app,
      // under whichever rule set that app happened to enable. Owning only what
      // lives here removes the duplicates at the source instead of dedup'ing
      // them afterwards, and keeps a package's violations attributed to the
      // package rather than to whoever imported it. Nothing is lost: every
      // workspace gets its own cruise.
      .filter((v) => v.from.startsWith(`${workspace}/`)),
    // A chain starts at one of this app's new-tree files, wherever it ends.
    ...chains,
  ];
}

/** How many of the other new-tree files behind one chain are named before the rest are counted. */
const ALSO_FROM_SHOWN = 5;

/** The lines under a fence chain's violation: the chain, then who else leads to the same import. */
export function chainLines({ via, alsoFrom = [] }) {
  if (!via) return [];
  const lines = [`through: ${via.join(" → ")}`];
  if (alsoFrom.length > 0) {
    const rest = alsoFrom.length - ALSO_FROM_SHOWN;
    lines.push(
      `also reached from ${alsoFrom.length} other new-tree file(s): ` +
        alsoFrom.slice(0, ALSO_FROM_SHOWN).join(", ") +
        (rest > 0 ? `, and ${rest} more` : ""),
    );
  }
  return lines;
}

function loadBaseline() {
  if (!existsSync(BASELINE_PATH)) return [];
  try {
    const parsed = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    // Fail loudly. A malformed baseline read as "empty" would fail every
    // grandfathered violation at once and look like a mass regression; read as
    // "everything known" it would disarm the gate. Neither guess is safe.
    throw new Error(`Could not parse ${path.relative(REPO_ROOT, BASELINE_PATH)}: ${error.message}`);
  }
}

/**
 * Violations not covered by the baseline — the ones that fail the gate. A fence chain always
 * is one, whatever the baseline holds (see `fenceChainViolations`).
 */
export function newViolations(violations, baseline) {
  const known = new Set(baseline.map(violationKey));
  return violations.filter((v) => v.rule === FENCE_CHAIN_RULE || !known.has(violationKey(v)));
}

/**
 * A violation's identity within one run. A chain's includes its hops: two imports can cross
 * the fence to one module from one new-tree file, and each is its own chain.
 */
export function runKey(v) {
  return v.via ? `${violationKey(v)}\u0000${v.via.join("\u0000")}` : violationKey(v);
}

/** Why `--update-baseline` must not record this run because of the fence, or null when it may. */
export function fenceChainRefusal(violations) {
  const chains = violations.filter((v) => v.rule === FENCE_CHAIN_RULE);
  if (chains.length === 0) return null;
  return (
    `check-dep-cruiser: refusing to record the baseline — ${chains.length} ${FENCE_CHAIN_RULE} ` +
    "violation(s) stand, and the UI cutover's fence is never grandfathered. Fix them first " +
    "(`npm run check:dep-cruiser` lists each with its chain)."
  );
}

/** Baseline entries that no longer match anything, so the file can shrink. */
export function staleBaselineEntries(violations, baseline) {
  const current = new Set(violations.map(violationKey));
  return baseline.filter((entry) => !current.has(violationKey(entry)));
}

/** The package a bare specifier names: `@repo/x/sub` → `@repo/x`, `lodash/fp` → `lodash`. */
export function packageNameOf(specifier) {
  const [first, second] = specifier.split("/");
  return first.startsWith("@") && second ? `${first}/${second}` : first;
}

/** The command that builds every workspace package's `dist/`, quoted so zsh does not glob it. */
export const BUILD_PACKAGES_COMMAND = "npx turbo run build --filter='./packages/*'";

/**
 * The `./dist/` files a workspace manifest maps an import subpath to, under any condition.
 *
 * `subpath` is `"."` for the bare package name, otherwise `"./rest"`. A key with one `*` is
 * expanded, and `main`/`types` count for `"."`. Only `dist/` targets are returned: the other
 * conditions (the `import` condition maps to `./src/` in every package that has one) are not
 * build outputs, so a missing one is a real defect rather than a missing build.
 */
export function distTargets(manifest, subpath) {
  const found = [];
  const collect = (value, star) => {
    if (typeof value === "string") {
      const target = star === undefined ? value : value.replaceAll("*", star);
      if (target.startsWith("./dist/")) found.push(target);
    } else if (value && typeof value === "object") {
      for (const inner of Object.values(value)) collect(inner, star);
    }
  };
  const { exports } = manifest;
  const keyed = exports && typeof exports === "object" && Object.keys(exports).some((k) => k.startsWith("."));
  if (keyed) {
    if (Object.hasOwn(exports, subpath)) {
      collect(exports[subpath]);
    } else {
      for (const [key, value] of Object.entries(exports)) {
        const star = key.indexOf("*");
        if (star === -1) continue;
        const [prefix, suffix] = [key.slice(0, star), key.slice(star + 1)];
        if (subpath.length >= prefix.length + suffix.length && subpath.startsWith(prefix) && subpath.endsWith(suffix)) {
          collect(value, subpath.slice(prefix.length, subpath.length - suffix.length));
        }
      }
    }
  } else if (subpath === ".") {
    collect(exports); // `exports` given as the "." entry itself, a string or a conditions object
  }
  if (subpath === ".") {
    collect(manifest.main);
    collect(manifest.types);
  }
  return [...new Set(found)];
}

/**
 * The `dist/` files an `@repo/*` import needs that this checkout does not have.
 *
 * `manifests` maps a package name to `{ dir, manifest }`; `exists` is the file test. Checked
 * per import rather than per package: a `dist/` built before a new subpath export existed, or
 * by a build that died halfway, leaves the directory in place and the file missing, and a
 * directory test called that package built.
 */
export function missingDistTargets(specifier, manifests, exists) {
  const name = packageNameOf(specifier);
  const entry = manifests.get(name);
  if (!entry) return [];
  const subpath = specifier === name ? "." : `.${specifier.slice(name.length)}`;
  return distTargets(entry.manifest, subpath).filter((target) => !exists(path.join(entry.dir, target)));
}

/**
 * The `not-to-unresolvable` violations that are really an unbuilt workspace package (#2516).
 *
 * The API, and the `require`/`types` conditions of each package whose manifest points into
 * `dist/`, resolve `@repo/*` through that gitignored `dist/`. So on a checkout where nothing
 * has built it, those imports are unresolvable, and this gate reported each one as a new
 * boundary violation "this change introduced", on a branch that touched none of them. That
 * message is an instruction to go and change working imports. These are reported apart, with
 * the build that clears them, and still fail the run: an unresolvable import cannot be passed
 * over, whatever its cause. `isUnbuilt` takes the imported specifier.
 */
export function unbuiltPackageViolations(violations, isUnbuilt) {
  return violations.filter((v) => v.rule === "not-to-unresolvable" && v.to.startsWith("@repo/") && isUnbuilt(v.to));
}

/**
 * Why `--update-baseline` must not record this run, or null when it may. Recording an unbuilt
 * checkout would write its `@repo/*` imports into the baseline as known violations, silently
 * waiving the real unresolvable imports they would later hide.
 */
export function baselineRefusal(violations, isUnbuilt) {
  const unbuilt = unbuiltPackageViolations(violations, isUnbuilt);
  if (unbuilt.length === 0) return null;
  return (
    `check-dep-cruiser: refusing to record the baseline — ${unbuilt.length} violation(s) come from ` +
    `unbuilt workspace packages. Run \`${BUILD_PACKAGES_COMMAND}\` first.`
  );
}

/** The new violations split into those an unbuilt package explains and the genuine rest. */
export function splitIntroduced(introduced, isUnbuilt) {
  const unbuilt = unbuiltPackageViolations(introduced, isUnbuilt);
  const genuine = introduced.filter((v) => !unbuilt.includes(v));
  return { unbuilt, genuine };
}

/** Whether an import misses a build output, against the workspace manifests on disk. */
function unbuiltImportCheck() {
  const manifests = new Map();
  for (const workspace of discoverWorkspaces()) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(REPO_ROOT, workspace, "package.json"), "utf8"));
      if (manifest.name) manifests.set(manifest.name, { dir: path.join(REPO_ROOT, workspace), manifest });
    } catch {
      // An unreadable manifest explains nothing; its imports stay in the genuine list.
    }
  }
  return (specifier) => missingDistTargets(specifier, manifests, existsSync).length > 0;
}

function main() {
  const updateBaseline = process.argv.includes("--update-baseline");
  const onlyIndex = process.argv.indexOf("--workspace");
  const only = onlyIndex === -1 ? undefined : process.argv[onlyIndex + 1];

  const workspaces = discoverWorkspaces()
    .filter((w) => (only ? w === only : true))
    .filter(hasCruisableSource);

  if (workspaces.length === 0) {
    console.error("check-dep-cruiser: no cruisable workspaces found.");
    return 2;
  }

  const allWorkspaces = discoverWorkspaces();
  const seen = new Set();
  const violations = [];
  for (const workspace of workspaces) {
    for (const v of cruise(workspace, allWorkspaces)) {
      const key = runKey(v);
      if (seen.has(key)) continue;
      seen.add(key);
      violations.push(v);
    }
  }
  violations.sort((a, b) => violationKey(a).localeCompare(violationKey(b)));

  if (updateBaseline) {
    const refusal = baselineRefusal(violations, unbuiltImportCheck()) ?? fenceChainRefusal(violations);
    if (refusal) {
      console.error(refusal);
      return 2;
    }
    const entries = violations.map(({ rule, from, to }) => ({ rule, from, to }));
    writeFileSync(BASELINE_PATH, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
    console.log(
      `Recorded ${entries.length} known violation(s) across ${workspaces.length} workspace(s) ` +
        `to ${path.relative(REPO_ROOT, BASELINE_PATH)}.`,
    );
    return 0;
  }

  const baseline = loadBaseline();
  const introduced = newViolations(violations, baseline);
  const stale = staleBaselineEntries(violations, baseline);

  console.log(
    `Cruised ${workspaces.length} workspace(s): ${violations.length} violation(s), ` +
      `${baseline.length} baselined, ${introduced.length} new.`,
  );

  if (stale.length > 0) {
    // Informational, never a failure: a stale entry means someone FIXED a
    // violation, and failing them for it is precisely backwards.
    console.log("");
    console.log(
      `${stale.length} baseline entry/entries no longer match — run ` +
        `\`npm run check:dep-cruiser -- --update-baseline\` to shrink the baseline.`,
    );
  }

  if (introduced.length === 0) {
    console.log("");
    console.log("Dependency boundary check passed.");
    return 0;
  }

  const { unbuilt, genuine } = splitIntroduced(introduced, unbuiltImportCheck());

  if (unbuilt.length > 0) {
    const packages = [...new Set(unbuilt.map((v) => packageNameOf(v.to)))].sort();
    console.error("");
    console.error(
      `${unbuilt.length} unresolvable import(s) of workspace package(s) that are not built: ${packages.join(", ")}.`,
    );
    console.error("Each maps to a file in the package's gitignored dist/ that this checkout does not have");
    console.error("(never built, or built before that export existed), so these say nothing about your");
    console.error("change. Build the packages and re-run:");
    console.error(`  ${BUILD_PACKAGES_COMMAND}`);
  }

  if (genuine.length > 0) {
    console.error("");
    console.error("Dependency boundary check failed — new violation(s):");
    console.error("");
    for (const v of genuine) {
      console.error(`  ${v.rule}: ${v.from} → ${v.to}`);
      if (v.cycle) console.error(`    cycle: ${v.cycle.join(" → ")}`);
      for (const line of chainLines(v)) console.error(`    ${line}`);
    }
    if (genuine.some((v) => v.rule === FENCE_CHAIN_RULE)) {
      console.error("");
      console.error(`${FENCE_CHAIN_RULE}: the import to fix is the last hop on a \`through:\` line, where an`);
      console.error("open module or a shared package reaches something fenced. Move what the new screen");
      console.error("needs out of that module, or have it take the look from its caller. What is fenced");
      console.error("and open is in scripts/ui-fence.cjs (spec/ui/cutover.md § The fence), not the file below.");
    }
    console.error("");
    console.error("These are NOT in the baseline, so this change introduced them.");
    console.error("Fix the import, or — if the boundary itself is wrong — change the rule in");
    console.error("scripts/dependency-cruiser.cjs and say why. Do not re-record the baseline to grow it:");
    console.error("it exists to shrink. See docs/ci-cd/quality-gates.md.");
  }
  return 1;
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`check-dep-cruiser: ${error.message}`);
    process.exit(2);
  }
}
