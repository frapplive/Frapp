#!/usr/bin/env node

// The build number `eas build --local` set, read from its log (#6628).
//
// eas-cli takes the next build number from EAS (`appVersionSource: remote`,
// `autoIncrement`) and prints it as "Incremented buildNumber from N to M"
// (iOS) or "Incremented versionCode from N to M" (Android), or "Initialized
// buildNumber with M" for an app's first build. That line is the only place a
// local build reports the number, so every build step that records one reads
// it here: the store builds in `.github/workflows/_mobile-build.yml` and the
// staging builds in `.github/workflows/staging-app.yml`. One reader keeps them
// on one pattern when eas-cli changes its wording.
//
// It prints the number, or exits 1 with what it found on stderr, unless the
// log holds exactly one: two would mean it can't tell which the binary
// carries. What a miss means is each caller's call, and they differ on
// purpose: a store build refuses to upload a binary it can't record, while a
// staging build warns and ships it unrecorded.
//
// Node built-ins only: the store build runs it in a job that holds
// EXPO_TOKEN. Every caller runs it from a sparse checkout of the trusted ref
// (the commit the workflow file came from), never from the commit it is
// building, which may predate this file: a rollback, or a staging deploy that
// finished after a newer merge.
//
// Usage: node scripts/ci/eas-build-number.mjs <log>
// Unit tests: scripts/ci/__tests__/eas-build-number.test.mjs.

import { readFileSync } from "node:fs";

import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const LINE = /(?:Incremented (?:buildNumber|versionCode) from \d+ to|Initialized (?:buildNumber|versionCode) with) (\d+)/g;

/** Every build number eas-cli reports setting in `log`, colour codes ignored. */
export function buildNumbers(log) {
  return [...log.replace(ANSI, "").matchAll(LINE)].map((m) => m[1]);
}

export function main(argv = process.argv.slice(2)) {
  if (argv.length !== 1) {
    process.stderr.write("usage: node scripts/ci/eas-build-number.mjs <log>\n");
    return 2;
  }
  const found = buildNumbers(readFileSync(argv[0], "utf8"));
  if (found.length !== 1) {
    process.stderr.write(`found ${found.length ? found.join(", ") : "none"}\n`);
    return 1;
  }
  process.stdout.write(`${found[0]}\n`);
  return 0;
}

if (isInvokedDirectly(import.meta.url)) process.exitCode = main();
