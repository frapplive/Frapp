#!/usr/bin/env node

/**
 * API breaking-change detection (oasdiff), in two modes with two postures.
 *
 * `--base <ref>` compares the committed `apps/api/openapi.json` against the
 * same file at `ref` (CI passes the PR's base) and reports every breaking
 * change between them. ADVISORY.
 *
 * `--shipped <registry>` compares it against the contract each shipped mobile
 * binary was built from, one `git show <sha>:apps/api/openapi.json` per SHA in
 * `apps/mobile/store/shipped-builds.json`, and against what stable
 * runs, by its `stable/v*` tags. BLOCKING (#2619, #7341).
 *
 * ## Why this is separate from `check:api-contract`
 *
 * They answer different questions, and only one of them was already answered.
 * `check-api-contract-drift.mjs` asks *"is the committed contract stale?"* — it
 * regenerates both artifacts and diffs them. It says nothing about whether a
 * change is **compatible**: deleting an endpoint, removing a response field, or
 * making an optional request parameter required all regenerate perfectly
 * cleanly and pass that check while breaking every existing client.
 *
 * Worth stating plainly, because the plan this implements assumed otherwise:
 * a "regenerate the SDK and `git diff --exit-code`" gate would have been
 * **entirely redundant** — that is exactly what `check:api-contract` already
 * does, for both `openapi.json` and `packages/api-sdk/src/types.ts`, and it is
 * already a required check. Breaking-change detection is the part that was
 * genuinely missing.
 *
 * ## Why the base comparison reports rather than blocks
 *
 * `apps/web` regenerates from this repo and reaches the beta ring with the
 * change, so there a breaking change ships with the web client that adapts to
 * it (stable's older one is the shipped comparison's). The
 * project is also mid-rebuild (legacy Frapp → Signet design system), where
 * removing endpoints is the intended work, not an accident. A hard gate on the
 * base diff would fire constantly on correct changes.
 *
 * ## Why the shipped comparison blocks
 *
 * A store binary is the independently deployed consumer the base comparison's
 * posture was waiting for. Every install keeps the API calls it was built with
 * until its owner updates from the store, so a PR that removes a route it
 * calls merges green and breaks every install. The base diff can't see that: a
 * route deleted in one PR and its replacement renamed in the next each look
 * fine against their own base. Comparing against the contract **as shipped**
 * can.
 *
 * What stable runs is the same kind of consumer: the API moves at every merge,
 * and stable's web app and phone update only at Promote. The release it runs is
 * compared, and the one Roll back would put it on. A route removed before any
 * stable release called it passes here, so Promote and Roll back ask the same
 * of the release they would give out (`contractBreaks`, #8990).
 *
 * With nothing to compare it passes and says it compared against nothing, and
 * needs no oasdiff. With builds listed, nothing reads as a skipped green
 * check: a missing oasdiff, an invalid registry, a SHA whose contract can't be
 * read, or oasdiff failing to run each fail it.
 *
 * It fails on oasdiff's ERR level: a removed route, a removed required
 * response field, a parameter made required. WARN-level changes, such as a
 * removed optional response field (which the generated SDK types as possibly
 * absent), are printed as a `::warning::` and don't block.
 *
 * A break to a route no shipped binary calls (a web-only route) is waived by a
 * line in `apps/mobile/store/api-breaking-ignore.txt`, handed to oasdiff's
 * `--err-ignore` with its `#` comment lines removed first: oasdiff has no
 * comment syntax, so a commented-out entry would otherwise still waive. A break
 * to a route stable's apps don't call is waived by a line that starts with
 * `[stable]`, and neither kind waives the other. When a
 * SHA may be dropped from the registry, and the ignore file's format:
 * apps/mobile/store/README.md § Shipped builds and the API contract.
 *
 * Usage:
 *   node scripts/check-api-breaking-changes.mjs --base <ref>
 *   node scripts/check-api-breaking-changes.mjs --shipped apps/mobile/store/shipped-builds.json [--registry-base <ref>]
 *
 * `--registry-base` (CI passes the PR's base) also fails the shipped check when
 * the registry lost or rewrote an entry the base has (`compareRegistries`).
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";
import { stableReleases } from "./ci/lib/release-rings.mjs";
import { compareRegistries, parseRegistry } from "./ci/lib/shipped-builds-registry.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SPEC_PATH = "apps/api/openapi.json";
const OASDIFF_BIN = path.join(REPO_ROOT, ".cache", "oasdiff", "oasdiff");
export const IGNORE_PATH = "apps/mobile/store/api-breaking-ignore.txt";
export const STABLE = "[stable]";
/** The level `--fail-on ERR` fails on, as oasdiff's JSON has it. */
const OASDIFF_ERR = 3;

function getArg(name) {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  const value = process.argv[idx + 1];
  if (value === undefined || value.startsWith("-")) return undefined;
  return value;
}

/** The spec as of `ref`, or null when it could not be read there. */
function specAtRef(ref) {
  try {
    return execFileSync("git", ["show", `${ref}:${SPEC_PATH}`], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

/**
 * Run `oasdiff breaking` and classify the result.
 *
 * `--fail-on ERR` is required, not optional polish. Plain `oasdiff breaking`
 * exits **0** even when it reports breaking changes (measured against 1.11.7:
 * removing an endpoint prints "1 changes: 1 error" and exits 0), so keying off
 * the exit status without it means never detecting anything, and keying off
 * "is stdout non-empty" instead conflates a WARN-level note with a real break.
 * With the flag: 0 = no ERR-level breaking change, 1 = at least one, anything
 * else = oasdiff itself failed (102 for an unloadable spec, 121 for an
 * unreadable `--err-ignore` file).
 *
 * @returns {{ status: "clean" | "breaking" | "error", output: string }}
 */
export function runOasdiff({ bin, basePath, headPath, ignorePath, format = "text" }) {
  const args = ["breaking", basePath, headPath, "--format", format, "--fail-on", "ERR"];
  if (ignorePath) args.push("--err-ignore", ignorePath);
  try {
    const output = execFileSync(bin, args, {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    return { status: "clean", output: output.trim() };
  } catch (error) {
    if (error.status === 1) {
      return { status: "breaking", output: (error.stdout ?? "").toString().trim() };
    }
    return {
      status: "error",
      output: [
        `exit status: ${error.status ?? "unknown"}`,
        (error.stderr || error.message || "").toString().trim(),
      ].join("\n"),
    };
  }
}

/**
 * A registry's entries as written, for comparing against a base this branch's
 * parse refuses: every object in `builds` and `dropped` with a string id, or
 * null when the text isn't a JSON object at all.
 */
export function lenientRegistry(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  const entries = (list) =>
    (Array.isArray(list) ? list : []).filter(
      (e) => e !== null && typeof e === "object" && ["platform", "version", "build", "sha"].every((k) => typeof e[k] === "string"),
    );
  return { builds: entries(data.builds), dropped: entries(data.dropped) };
}

/** One baseline per distinct SHA, naming every build made from it. */
export function baselinesFor(builds) {
  const bySha = new Map();
  for (const b of builds) {
    const label = `${b.platform}/${b.version}+${b.build}`;
    if (!bySha.has(b.sha)) bySha.set(b.sha, []);
    bySha.get(b.sha).push(label);
  }
  return [...bySha].map(([sha, labels]) => ({ sha, labels }));
}

/**
 * The ignore file's entries, without its comments and blank lines.
 *
 * oasdiff's `--err-ignore` has no comment syntax: any line holding
 * `METHOD /path` and the change text waives that change, `#` or not. So the
 * file oasdiff reads is these lines only, and `#` means what it looks like.
 * `[stable]` lines are for what stable runs and the rest for the shipped
 * builds; `onStable` picks which.
 */
export function waiverLines(text, { onStable = false } = {}) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#") && line.startsWith(STABLE) === onStable)
    .map((line) => (onStable ? line.slice(STABLE.length).trim() : line));
}

/** Writes the entries of `text` where oasdiff can read them, and answers the path, or undefined when there are none. */
function writeWaivers({ dir, text, onStable = false }) {
  const waivers = waiverLines(text ?? "", { onStable });
  if (waivers.length === 0) return undefined;
  const file = path.join(dir, onStable ? "err-ignore-stable.txt" : "err-ignore.txt");
  writeFileSync(file, `${waivers.join("\n")}\n`, "utf8");
  return file;
}

/**
 * What the apps built at commit `from` may call that the API at commit `to`
 * dropped or changed, each as the line that would waive it, less what the
 * `[stable]` lines of `waivers` (the ignore file's text) waive. Throws when it
 * can't compare, so that never reads as no break.
 */
export function contractBreaks({ from, to, waivers, bin = OASDIFF_BIN, specAt = specAtRef, oasdiff = runOasdiff }) {
  const dir = mkdtempSync(path.join(tmpdir(), "oasdiff-release-"));
  try {
    const [basePath, headPath] = [from, to].map((ref, i) => {
      const spec = specAt(ref);
      if (spec === null) throw new Error(`Cannot read ${SPEC_PATH} at ${ref}.`);
      const file = path.join(dir, `${i}.json`);
      writeFileSync(file, spec, "utf8");
      return file;
    });
    const ignorePath = writeWaivers({ dir, text: waivers, onStable: true });
    const { status, output } = oasdiff({ bin, basePath, headPath, ignorePath, format: "json" });
    if (status === "error") throw new Error(`oasdiff failed to compare the API of ${from} with that of ${to} (${output.replace(/\s+/g, " ")}).`);
    if (status === "clean") return [];
    return JSON.parse(output)
      .filter(({ level }) => level === OASDIFF_ERR)
      .map(({ operation, path: route, text }) => `${operation} ${route} ${text}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The blocking comparison against every shipped build's contract, and that of
 * each release in `stable` (`[{ tag, sha }]`).
 *
 * Dependencies are injected so the tests can drive every branch without git
 * history or an oasdiff binary.
 *
 * With `baseRegistryText` (the PR base's registry), it first checks that the
 * head keeps every base entry (`compareRegistries`), and a lost or rewritten
 * entry fails it as a break does.
 *
 * @returns {0 | 1 | 2} 0 = compatible with everything shipped (or nothing
 *   listed), 1 = at least one breaking change or lost entry, 2 = the check
 *   could not run
 */
export function checkShipped({
  registryText,
  stable = [],
  registryLabel,
  baseRegistryText,
  baseLabel = "the base branch's registry",
  headPath,
  oasdiffBin,
  ignoreText = null,
  exists = existsSync,
  specAt = specAtRef,
  oasdiff = runOasdiff,
  workDir = () => mkdtempSync(path.join(tmpdir(), "oasdiff-shipped-")),
  log = console.log,
  error = console.error,
}) {
  let registry;
  try {
    registry = parseRegistry(registryText);
  } catch (e) {
    log(`::error::${registryLabel} is invalid, so the shipped-contract check cannot run.`);
    error(e.message);
    return 2;
  }

  // `undefined`: no base was asked for (a push to main). `null`: the base has
  // no registry yet, so there is nothing it could have lost.
  let lost = false;
  if (baseRegistryText === null) {
    log(`${baseLabel} doesn't exist, so there is no earlier registry to compare with.`);
  } else if (baseRegistryText !== undefined) {
    let base = null;
    try {
      base = parseRegistry(baseRegistryText);
    } catch (e) {
      // The PR that fixes a bad base registry, or tightens the parser and
      // migrates the file with it, must be able to pass, and must still not
      // lose an entry doing it: compare against the base's entries as written.
      base = lenientRegistry(baseRegistryText);
      log(
        `::warning::${baseLabel} doesn't pass this branch's parse (${e.message.split("\n", 1)[0]}), ` +
          (base ? "so its entries were compared as written." : "and isn't JSON, so this registry was not compared with it."),
      );
    }
    const problems = base ? compareRegistries(base, registry) : [];
    for (const problem of problems) log(`::error::${registryLabel}: ${problem}`);
    if (problems.length > 0) {
      log(
        `${registryLabel} lost or rewrote ${problems.length} entr${problems.length === 1 ? "y" : "ies"} from ${baseLabel}. ` +
          "That is what a bad conflict resolution looks like, and the contract check below would " +
          "simply compare against fewer builds. An entry leaves `builds` only by moving to `dropped` " +
          "(apps/mobile/store/README.md § Shipped builds and the API contract).",
      );
      lost = true;
    } else if (base) {
      log(`Every entry in ${baseLabel} is still recorded here.`);
    }
  }

  const baselines = [
    ...baselinesFor(registry.builds).map((b) => ({ ...b, onStable: false })),
    ...stable.map(({ tag, sha }) => ({ sha, labels: [tag], onStable: true })),
  ];
  if (baselines.length === 0) {
    log(
      `No shipped mobile builds are listed in ${registryLabel}, so this compared against nothing. ` +
        "It passes until the first binary ships and its SHA is recorded.",
    );
    return lost ? 1 : 0;
  }

  if (!exists(oasdiffBin)) {
    log(
      `::error::oasdiff is not installed, and ${baselines.length} shipped contract(s) need checking. ` +
        "This check does not skip. Run: bash scripts/install-oasdiff.sh",
    );
    return 2;
  }
  if (!exists(headPath)) {
    log(`::error::${SPEC_PATH} not found in the working tree.`);
    return 2;
  }
  const dir = workDir();
  const ignoreBuilds = writeWaivers({ dir, text: ignoreText });
  const ignoreStable = writeWaivers({ dir, text: ignoreText, onStable: true });
  let failed = false;
  const broken = { builds: false, stable: false };
  for (const { sha, labels, onStable } of baselines) {
    const names = labels.join(", ");
    const what = onStable ? "stable's release" : "shipped mobile build(s)";
    const spec = specAt(sha);
    if (spec === null) {
      log(
        `::error::Cannot read ${SPEC_PATH} at ${sha} (${names}). A shallow clone, a SHA that ` +
          "isn't in this repository's history, or a commit before the file existed. " +
          "This check does not skip it: record the main commit the build was made from.",
      );
      failed = true;
      continue;
    }
    const basePath = path.join(dir, `${sha}.json`);
    writeFileSync(basePath, spec, "utf8");

    const result = oasdiff({ bin: oasdiffBin, basePath, headPath, ignorePath: onStable ? ignoreStable : ignoreBuilds });
    if (result.status === "error") {
      log(`::error::oasdiff failed to run against ${sha} (${names}).`);
      error(result.output);
      failed = true;
    } else if (result.status === "breaking") {
      log(
        `::error::Breaking API change(s) against ${what} ${names} (built from ${sha}).`,
      );
      log("");
      log(`Breaking API changes against ${names} (${sha}):`);
      log("");
      log(result.output);
      log("");
      broken[onStable ? "stable" : "builds"] = true;
    } else {
      log(`Compatible with ${names} (${sha}).`);
      // Exit 0 with output means WARN-level changes only (a removed optional
      // response field, say). They don't block, but a reviewer should see them.
      if (result.output !== "" && !/^No breaking changes/i.test(result.output)) {
        log(
          `::warning::Lower-severity API changes against ${what} ${names} (${sha}). ` +
            "Not blocking; check that it tolerates each one.",
        );
        log(result.output);
      }
    }
  }

  if (broken.builds) {
    log(
      "Every install of those builds keeps the API calls it was built with. Keep the route, field or " +
        `parameter, or, if no shipped binary uses it, waive the change in ${IGNORE_PATH}. ` +
        "See apps/mobile/store/README.md § Shipped builds and the API contract.",
    );
  }
  if (broken.stable) {
    log(
      "Members on stable keep that web app, and that update on their phones, until the next Promote, and this API reaches them as soon as it merges. " +
        "Ship the apps without the call first, keep the route, field or parameter until two releases that don't use it " +
        `have been promoted, then remove it. If neither that web app nor that phone app used it, waive the change in ${IGNORE_PATH} on a line ` +
        `that starts with ${STABLE}.`,
    );
  }
  if (failed) return 2;
  return broken.builds || broken.stable || lost ? 1 : 0;
}

function mainBase(base) {
  if (!existsSync(OASDIFF_BIN)) {
    // A workflow command, not just stderr: this step runs under
    // continue-on-error, so without it the skip reads as a green run.
    console.log(
      `::warning::Advisory comparison against ${base} skipped: oasdiff is not installed ` +
        "(its download failed?). Run: bash scripts/install-oasdiff.sh",
    );
    return 2;
  }

  const baseSpec = specAtRef(base);
  if (baseSpec === null) {
    // A base without the spec is not a breaking change — it is a base that
    // predates the file, or a shallow clone. Reporting "everything is new"
    // would be noise. (The shipped mode refuses this case instead.)
    console.log(
      `No ${SPEC_PATH} at ${base} — nothing to compare against. Skipping.`,
    );
    return 0;
  }

  const workDir = mkdtempSync(path.join(tmpdir(), "oasdiff-"));
  const basePath = path.join(workDir, "base-openapi.json");
  writeFileSync(basePath, baseSpec, "utf8");

  const headPath = path.join(REPO_ROOT, SPEC_PATH);
  if (!existsSync(headPath)) {
    console.error(`check-api-breaking-changes: ${SPEC_PATH} not found in the working tree.`);
    return 2;
  }

  const result = runOasdiff({ bin: OASDIFF_BIN, basePath, headPath });

  if (result.status === "error") {
    console.log(`::warning::Advisory comparison against ${base} skipped: oasdiff failed to run.`);
    console.error(result.output);
    return 2;
  }

  if (result.status === "clean") {
    // Exit 0 with output means WARN-level findings only — worth printing, but
    // not the thing this check exists to flag.
    if (result.output !== "" && !/^No breaking changes/i.test(result.output)) {
      console.log(`No ERR-level breaking changes against ${base}. Lower-severity notes:`);
      console.log("");
      console.log(result.output);
      return 0;
    }
    console.log(`No breaking API changes against ${base}.`);
    return 0;
  }

  // `::warning::` puts this in the run summary and the Checks UI. Without it an
  // advisory finding is a green check nobody opens.
  console.log(
    `::warning::Breaking API change(s) detected against ${base} — review before merging.`,
  );
  console.log("");
  console.log(`Breaking API changes against ${base}:`);
  console.log("");
  console.log(result.output);
  console.log("");
  console.log(
    "ADVISORY against the PR base: apps/web regenerates from this repo and deploys with the",
  );
  console.log(
    "change, so confirm it was updated in this change set. Shipped mobile builds are checked",
  );
  console.log(
    "separately, and that check blocks. See docs/ci-cd/quality-gates.md.",
  );

  return 0;
}

/**
 * The registry at `ref`: its text, null when the commit has no such file, or
 * undefined when the commit itself can't be read (a shallow clone).
 */
export function registryAtRef(ref, file, cwd = REPO_ROOT) {
  const git = (args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  try {
    git(["cat-file", "-e", `${ref}^{commit}`]);
  } catch {
    return undefined;
  }
  try {
    return git(["show", `${ref}:${file}`]);
  } catch {
    return null;
  }
}

function main() {
  const base = getArg("--base");
  const shipped = getArg("--shipped");
  const registryBase = getArg("--registry-base");

  if (Boolean(base) === Boolean(shipped)) {
    console.error(
      "check-api-breaking-changes: pass exactly one of --base <ref> or --shipped <registry>.",
    );
    return 2;
  }

  if (base) return mainBase(base);

  let baseRegistryText;
  if (registryBase) {
    const file = path.relative(REPO_ROOT, path.resolve(REPO_ROOT, shipped)).split(path.sep).join("/");
    baseRegistryText = registryAtRef(registryBase, file);
    if (baseRegistryText === undefined) {
      console.log(
        `::error::Cannot read commit ${registryBase}, so ${shipped} can't be compared with the base branch's. ` +
          "Fetch it (the job needs the base commit), then re-run.",
      );
      return 2;
    }
  }

  const registryPath = path.resolve(REPO_ROOT, shipped);
  let registryText;
  try {
    registryText = readFileSync(registryPath, "utf8");
  } catch (e) {
    console.log(`::error::Cannot read ${shipped}: ${e.message}`);
    return 2;
  }
  const git = (args) => execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  // Every Promote leaves a tag, so none at all means they weren't fetched.
  const stable = stableReleases({ git });
  if (stable.length === 0) {
    console.log("::error::This checkout has no stable/v* tags, so what stable runs can't be read. Fetch them (git fetch --tags), then re-run.");
    return 2;
  }
  const ignorePath = path.join(REPO_ROOT, IGNORE_PATH);
  return checkShipped({
    registryText,
    stable,
    registryLabel: shipped,
    baseRegistryText,
    baseLabel: `${shipped} at the base (${registryBase?.slice(0, 12)})`,
    headPath: path.join(REPO_ROOT, SPEC_PATH),
    oasdiffBin: OASDIFF_BIN,
    ignoreText: existsSync(ignorePath) ? readFileSync(ignorePath, "utf8") : null,
  });
}

if (isInvokedDirectly(import.meta.url)) {
  process.exit(main());
}
