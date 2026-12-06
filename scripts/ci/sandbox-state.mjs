#!/usr/bin/env node

// Prints the cloud sandbox's bringup state as one word a routine copies into
// its run record (docs/ci-cd/routines.md § Run record), so the record states
// what the sentinel says rather than the model's verdict on it (#5600):
//
//   done              bringup finished: .cloud-sandbox-up.done exists, or
//                     .cloud-sandbox-up.failed says `(dependencies)` and
//                     turbo runs now, so the session's `npm ci` repaired it
//   failed:<class>    .cloud-sandbox-up.failed names a class, such as
//                     `failed:policy`, or `failed:dependencies` when turbo
//                     still doesn't run
//   failed            .cloud-sandbox-up.failed names no class
//   none              no sentinel in a cloud sandbox: bringup never finished
//   off               no sentinel outside one (no /etc/frapp-cloud-sandbox
//                     and no FRAPP_CLOUD_SANDBOX=1): bringup never runs there
//
// The class is the first parenthesized lowercase word on the sentinel's first
// line, which is where scripts/cloud-sandbox-up.sh's fail() puts it
// ("'supabase start' failed (policy) — ..."). From 2026-10-05 to 2026-10-28
// Hygiene Scan, now a Weekly Upkeep phase, recorded `outcome=done` at least 12
// times with the sandbox down and only prose saying so, and nothing alerted.
// routine-heartbeat.mjs reads this value and owns which ones count as down.
// Tests: scripts/ci/__tests__/sandbox-state.test.mjs.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const DONE_SENTINEL = ".cloud-sandbox-up.done";
export const FAILED_SENTINEL = ".cloud-sandbox-up.failed";
// The gate .claude/hooks/session-start.sh launches bringup on.
export const CLOUD_MARKER = "/etc/frapp-cloud-sandbox";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLASS = /\(([a-z][a-z-]*)\)/;

function inCloudSandbox() {
  return existsSync(CLOUD_MARKER) || process.env.FRAPP_CLOUD_SANDBOX === "1";
}

// The check bringup's `(dependencies)` comes from: does turbo run?
function turboRuns(root) {
  const turbo = join(root, "node_modules", ".bin", "turbo");
  if (!existsSync(turbo)) return false;
  return (
    spawnSync(turbo, ["--version"], { stdio: "ignore", timeout: 30_000 })
      .status === 0
  );
}

/** The bringup state of the checkout at `root`. */
export function readSandboxState(
  root = REPO_ROOT,
  { cloud = inCloudSandbox, turbo = turboRuns } = {},
) {
  // bringup removes both sentinels before it starts, so at most one should
  // exist; if both do, the failure is the one to report.
  const failed = join(root, FAILED_SENTINEL);
  if (existsSync(failed)) {
    const firstLine = readFileSync(failed, "utf8").split("\n")[0] ?? "";
    const match = firstLine.match(CLASS);
    if (!match) return "failed";
    if (match[1] === "dependencies" && turbo(root)) return "done";
    return `failed:${match[1]}`;
  }
  if (existsSync(join(root, DONE_SENTINEL))) return "done";
  return cloud() ? "none" : "off";
}

if (isInvokedDirectly(import.meta.url)) {
  console.log(readSandboxState());
}
