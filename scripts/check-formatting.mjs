#!/usr/bin/env node

/**
 * Checks or formats `.ts` and `.tsx` files touched by a change using the
 * repository's pinned Prettier installation.
 *
 * By default it operates only on files changed relative to the merge base with
 * `origin/main` (plus uncommitted and untracked files), so formatting never
 * rewrites unrelated files across the monorepo. This is step 1 of #1650 (config,
 * script, and local commands only; CI/hook enforcement is step 2 and any
 * repo-wide reformat is step 3).
 *
 * Modes:
 *   (default)                  files changed against merge-base with origin/main,
 *                              plus uncommitted and untracked files
 *   --base <sha> --head <sha>  files changed in the commit range (ACMR only)
 *   --staged                   staged files only (ACMR only; exits 2 if any target file
 *                              also has unstaged working-tree changes)
 *   --all                      every tracked .ts/.tsx file (with --write,
 *                              requires --yes to prevent accidental whole-tree rewrites)
 *
 * Options:
 *   --write                    format files in place instead of checking
 *   --yes                      confirm whole-tree formatting with --all --write
 *
 * Exit codes:
 *   0  all checked files are formatted, nothing to check, or --write succeeded
 *   1  one or more files are not formatted (check mode only)
 *   2  invalid arguments, git failure, or Prettier itself failed
 */

import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

export const DEFAULT_BATCH_SIZE = 100;
const TARGET_EXTENSION = /\.tsx?$/;

/**
 * Parses CLI arguments into a normalized options object.
 * Pure helper exported for unit tests.
 *
 * @param {string[]} argv
 * @returns {{ mode: "default" | "range" | "staged" | "all", base?: string, head?: string, write: boolean, yes: boolean }}
 */
export function parseArgs(argv) {
  let base;
  let head;
  let staged = false;
  let all = false;
  let write = false;
  let yes = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new Error("Flag --base requires a commit or ref value.");
      }
      base = value;
      i += 1;
    } else if (arg === "--head") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new Error("Flag --head requires a commit or ref value.");
      }
      head = value;
      i += 1;
    } else if (arg === "--staged") {
      staged = true;
    } else if (arg === "--all") {
      all = true;
    } else if (arg === "--write") {
      write = true;
    } else if (arg === "--yes") {
      yes = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if ((base && !head) || (!base && head)) {
    throw new Error("Flags --base and --head must be provided together.");
  }

  const modeCount = Number(Boolean(base)) + Number(staged) + Number(all);
  if (modeCount > 1) {
    throw new Error("Specify at most one mode: --base/--head, --staged, or --all.");
  }

  const mode = base ? "range" : staged ? "staged" : all ? "all" : "default";
  return { mode, base, head, write, yes };
}

/**
 * Returns true if `filePath` is a `.ts` or `.tsx` file.
 *
 * @param {string} filePath
 * @returns {boolean}
 */
export function isTargetFile(filePath) {
  return TARGET_EXTENSION.test(filePath);
}

/**
 * Filters a list of paths to unique, sorted `.ts` and `.tsx` files.
 *
 * @param {string[]} files
 * @returns {string[]}
 */
export function filterTargetFiles(files) {
  return [...new Set(files.filter((file) => Boolean(file) && isTargetFile(file)))].sort();
}

/**
 * Splits a list of files into batches of at most `batchSize` entries.
 *
 * @param {string[]} files
 * @param {number} [batchSize]
 * @returns {string[][]}
 */
export function chunkFiles(files, batchSize = DEFAULT_BATCH_SIZE) {
  if (!Number.isInteger(batchSize) || batchSize <= 0) {
    throw new Error(`Batch size must be a positive integer, got: ${batchSize}`);
  }
  const chunks = [];
  for (let i = 0; i < files.length; i += batchSize) {
    chunks.push(files.slice(i, i + batchSize));
  }
  return chunks;
}

/**
 * Resolves the repository's pinned Prettier CLI entry point relative to this script.
 *
 * Internal test seam: `FRAPP_PRETTIER_BIN` exists only so dependency-free CI script
 * tests (`ci-scripts-tests`, which runs without `node_modules`) can inject a stub
 * binary. It is not a supported user-facing option for overriding Prettier.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function resolvePrettierBin(env = process.env) {
  if (env?.FRAPP_PRETTIER_BIN) {
    return env.FRAPP_PRETTIER_BIN;
  }
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve("prettier/package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const binRel = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.prettier;
  if (!binRel) {
    throw new Error(`Unable to locate Prettier bin in ${pkgPath}`);
  }
  return resolve(dirname(pkgPath), binRel);
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function splitNul(output) {
  return output.split("\0").filter(Boolean);
}

function resolveDefaultMergeBase(repoRoot, baseRef = "origin/main") {
  const branchName = baseRef.replace(/^origin\//, "");
  try {
    git(["fetch", "origin", branchName], repoRoot);
  } catch {
    // Offline or no origin remote (e.g. local test repos): fall back to local refs.
  }

  try {
    return git(["merge-base", baseRef, "HEAD"], repoRoot).trim();
  } catch {
    return git(["merge-base", branchName, "HEAD"], repoRoot).trim();
  }
}

function collectFiles(options, repoRoot) {
  if (options.mode === "range") {
    const output = git(
      ["diff", "-z", "--name-only", "--diff-filter=ACMR", `${options.base}...${options.head}`],
      repoRoot,
    );
    return filterTargetFiles(splitNul(output));
  }

  if (options.mode === "staged") {
    const output = git(["diff", "-z", "--cached", "--name-only", "--diff-filter=ACMR"], repoRoot);
    const stagedFiles = filterTargetFiles(splitNul(output));
    if (stagedFiles.length > 0) {
      const unstagedFiles = new Set(splitNul(git(["diff", "-z", "--name-only"], repoRoot)));
      const partiallyStaged = stagedFiles.filter((file) => unstagedFiles.has(file));
      if (partiallyStaged.length > 0) {
        throw new Error(
          `Cannot run --staged because staged file(s) also have unstaged working-tree changes (Prettier reads files on disk):\n` +
            partiallyStaged.map((file) => `  - ${file}`).join("\n") +
            `\nStage or stash those changes before running --staged.`,
        );
      }
    }
    return stagedFiles;
  }

  if (options.mode === "all") {
    const output = git(["ls-files", "-z"], repoRoot);
    return filterTargetFiles(splitNul(output));
  }

  // Default mode: files changed against merge-base with origin/main (committed,
  // staged, and unstaged working-tree edits) plus untracked files.
  const mergeBase = resolveDefaultMergeBase(repoRoot);
  const diffFiles = splitNul(
    git(["diff", "-z", "--name-only", "--diff-filter=ACMR", mergeBase], repoRoot),
  );
  const untrackedFiles = splitNul(
    git(["ls-files", "-z", "--others", "--exclude-standard"], repoRoot),
  );
  return filterTargetFiles([...diffFiles, ...untrackedFiles]);
}

function extractUnformattedFiles(stderr) {
  const unformatted = [];
  for (const line of stderr.split(/\r?\n/)) {
    const match = /^\[warn\]\s+(.+)$/.exec(line);
    if (!match) continue;
    const entry = match[1].trim();
    if (!entry || entry.startsWith("Code style issues found")) continue;
    unformatted.push(entry);
  }
  return unformatted;
}

function runPrettierBatches(prettierBin, files, { write, repoRoot }) {
  const modeFlag = write ? "--write" : "--check";
  const batches = chunkFiles(files);
  const unformatted = [];
  let hadUnformatted = false;
  let hadToolError = false;
  const errorOutputs = [];

  for (const batch of batches) {
    const result = spawnSync(
      process.execPath,
      [prettierBin, modeFlag, "--no-error-on-unmatched-pattern", ...batch],
      {
        cwd: repoRoot,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    );

    if (result.error) {
      hadToolError = true;
      errorOutputs.push(result.error.message);
      continue;
    }

    if (result.signal) {
      hadToolError = true;
      errorOutputs.push(`Prettier terminated by signal ${result.signal}`);
      continue;
    }

    if (result.status === 0) {
      continue;
    }

    if (!write && result.status === 1) {
      hadUnformatted = true;
      const parsed = extractUnformattedFiles(result.stderr || "");
      if (parsed.length > 0) {
        unformatted.push(...parsed);
      } else if (result.stderr) {
        unformatted.push(result.stderr.trim());
      }
      continue;
    }

    hadToolError = true;
    const detail = [result.stderr, result.stdout].filter(Boolean).join("\n").trim();
    errorOutputs.push(detail || `Prettier exited with status ${result.status}`);
  }

  return { hadUnformatted, unformatted, hadToolError, errorOutputs };
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Formatting script error: ${message}`);
    process.exit(2);
  }

  let repoRoot;
  let files;
  try {
    repoRoot = git(["rev-parse", "--show-toplevel"], process.cwd()).trim();
    files = collectFiles(options, repoRoot);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Formatting script error: ${message}`);
    process.exit(2);
  }

  if (options.mode === "all") {
    console.log(`Found ${files.length} tracked .ts/.tsx file(s).`);
    if (options.write && !options.yes) {
      console.error(
        "Refusing to run --all --write without --yes. Pass --yes to confirm formatting the entire repository.",
      );
      process.exit(2);
    }
  }

  if (files.length === 0) {
    if (options.write) {
      console.log("Formatting: nothing to format (0 .ts/.tsx files).");
    } else {
      console.log("Formatting check passed: nothing to check (0 .ts/.tsx files).");
    }
    process.exit(0);
  }

  let prettierBin;
  try {
    prettierBin = resolvePrettierBin();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Formatting script error: ${message}`);
    process.exit(2);
  }

  const { hadUnformatted, unformatted, hadToolError, errorOutputs } = runPrettierBatches(
    prettierBin,
    files,
    { write: options.write, repoRoot },
  );

  if (hadToolError) {
    console.error("Formatting failed: Prettier encountered an error.");
    for (const detail of errorOutputs) {
      console.error(detail);
    }
    process.exit(2);
  }

  if (options.write) {
    console.log(`Formatted ${files.length} .ts/.tsx file(s).`);
    process.exit(0);
  }

  if (hadUnformatted) {
    console.error(`Formatting check failed: ${unformatted.length} file(s) need formatting:`);
    for (const file of unformatted) {
      console.error(`  - ${file}`);
    }
    console.error("Run `npm run format` to fix.");
    process.exit(1);
  }

  console.log(`Formatting check passed: ${files.length} .ts/.tsx file(s) checked.`);
  process.exit(0);
}

if (isInvokedDirectly(import.meta.url)) {
  main();
}
