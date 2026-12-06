#!/usr/bin/env node

// Prints the cloud sandbox's bringup state as one word a routine copies into
// its run record (docs/ci-cd/routines.md § Run record), so the record states
// what the sentinel says rather than the model's verdict on it (#5600):
//
//   done              .cloud-sandbox-up.done exists: bringup finished
//   failed:<class>    .cloud-sandbox-up.failed names a class, such as
//                     `failed:policy` or `failed:dependencies`
//   failed            .cloud-sandbox-up.failed names no class
//   none              no sentinel: bringup never finished, or never ran
//
// The class is the first parenthesized lowercase word on the sentinel's first
// line, which is where scripts/cloud-sandbox-up.sh's fail() puts it
// ("'supabase start' failed (policy) — ..."). From 2026-10-05 to 2026-10-28
// Weekly Upkeep recorded `outcome=done` at least 12 times with the sandbox
// down and only prose saying so, and nothing alerted. routine-heartbeat.mjs
// reads this value. Tests: scripts/ci/__tests__/sandbox-state.test.mjs.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const DONE_SENTINEL = ".cloud-sandbox-up.done";
export const FAILED_SENTINEL = ".cloud-sandbox-up.failed";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLASS = /\(([a-z][a-z-]*)\)/;

/** The bringup state of the checkout at `root`. */
export function readSandboxState(root = REPO_ROOT) {
  // bringup removes both sentinels before it starts, so at most one should
  // exist; if both do, the failure is the one to report.
  const failed = join(root, FAILED_SENTINEL);
  if (existsSync(failed)) {
    const firstLine = readFileSync(failed, "utf8").split("\n")[0] ?? "";
    const match = firstLine.match(CLASS);
    return match ? `failed:${match[1]}` : "failed";
  }
  return existsSync(join(root, DONE_SENTINEL)) ? "done" : "none";
}

if (isInvokedDirectly(import.meta.url)) {
  console.log(readSandboxState());
}
