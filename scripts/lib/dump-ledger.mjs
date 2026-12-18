#!/usr/bin/env node
//
// Whether a target has applied exactly the migrations a dump was taken under.
// One judgement, two readers:
//   - `db-restore.sh --data-only` refuses to load when it has not, because rows
//     go only into the schema they were dumped from;
//   - `chapter-move-run.mjs plan` says so first, read-only, which is how move
//     day learns that production still has to be deployed to staging's commit.
// `plan` saying the two match and the load then refusing is the failure this
// file exists to rule out, so neither reader compares the lists itself.
//
//   node scripts/lib/dump-ledger.mjs --dump <versions-file> --target <versions-file>
//
// Each file is one version a line: the dump's from
// scripts/lib/dump-ledger-versions.awk, the target's from
// `select version from supabase_migrations.schema_migrations`. Exits 0 and
// prints the count when they match; exits 1 and prints the difference on
// stderr when they do not. The lines it prints are the ones
// `safeLoadLines` (scripts/chapter-move.mjs) lets a public log show.
//
// Unit tests: scripts/ci/__tests__/dump-ledger.test.mjs.

import { readFileSync } from "node:fs";

import { isInvokedDirectly } from "../ci/lib/invoked-directly.mjs";

/**
 * @param {Iterable<string>} dumpVersions
 * @param {Iterable<string>} targetVersions
 * @returns {{ same: boolean, dumpEmpty: boolean, matched: number, onlyDump: string[], onlyTarget: string[] }}
 *   `same` is false for a dump that names no migration at all: there is then
 *   nothing to say the schema it came from is the target's.
 */
export function compareLedgers(dumpVersions, targetVersions) {
  const clean = (versions) => new Set([...versions].map((version) => version.trim()).filter((version) => version !== ""));
  const dump = clean(dumpVersions);
  const target = clean(targetVersions);
  const onlyDump = [...dump].filter((version) => !target.has(version)).sort();
  const onlyTarget = [...target].filter((version) => !dump.has(version)).sort();
  return {
    same: dump.size > 0 && onlyDump.length === 0 && onlyTarget.length === 0,
    dumpEmpty: dump.size === 0,
    matched: dump.size - onlyDump.length,
    onlyDump,
    onlyTarget,
  };
}

const USAGE = "Usage: dump-ledger.mjs --dump <versions-file> --target <versions-file>";

function main(argv) {
  const paths = {};
  for (let i = 0; i < argv.length; i += 2) {
    if ((argv[i] !== "--dump" && argv[i] !== "--target") || !argv[i + 1]) {
      console.error(USAGE);
      return 2;
    }
    paths[argv[i].slice(2)] = argv[i + 1];
  }
  if (!paths.dump || !paths.target) {
    console.error(USAGE);
    return 2;
  }
  const files = {};
  for (const side of ["dump", "target"]) {
    try {
      files[side] = readFileSync(paths[side], "utf8").split("\n");
    } catch {
      console.error(`Error: the ${side}'s list of applied migrations could not be read.`);
      return 2;
    }
  }
  const result = compareLedgers(files.dump, files.target);
  if (result.dumpEmpty) {
    console.error("Error: the dump carries no supabase_migrations.schema_migrations rows, so the schema it was taken from cannot be checked against the target. Use the full restore.");
    return 1;
  }
  if (!result.same) {
    console.error("Error: the target's applied migrations differ from the ones the dump was taken under.");
    console.error(`  only in dump:   ${result.onlyDump.map((version) => `${version} `).join("")}`);
    console.error(`  only in target: ${result.onlyTarget.map((version) => `${version} `).join("")}`);
    console.error("Run 'supabase db push' at the commit that produced the dump, then retry. Loading rows into a schema they were not dumped from is not a restore.");
    return 1;
  }
  console.log(`    ledger matches: ${result.matched} migrations on both sides`);
  return 0;
}

if (isInvokedDirectly(import.meta.url)) process.exit(main(process.argv.slice(2)));
