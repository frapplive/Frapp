#!/usr/bin/env node
// Copy an over-the-air update from one release ring to another (#7340). A ring is an update channel
// (`spec/behavior/release-rings.md` § On the phone), and both rings run the same bundle, so an
// update is published once, through the guard (`scripts/eas-update.mjs`), and copied from there
// with eas-cli's `update:republish`, which bundles nothing.
//
// The copy is of the newest update on FROM for this app version, and only when its message carries
// EXPECT, the commit it was published from: another publish may have landed since.
//
// Usage: FROM=production TO=beta EXPECT=<sha> EXPO_TOKEN=... node scripts/ci/copy-app-update.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { requireEnv } from "./lib/env.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** `eas <args>` from this checkout. Resolves to its stdout, or throws. */
function eas(args) {
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts", "eas.mjs"), ...args], {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`eas ${args[0]} exited ${result.status ?? result.signal}.`);
  return result.stdout;
}

/** The newest update group `eas update:list --json` printed, or `undefined`. */
export function newestGroup(output) {
  const start = output.indexOf("{");
  if (start === -1) throw new Error("eas update:list printed no JSON.");
  return JSON.parse(output.slice(start)).currentPage?.[0];
}

/** Copy `from`'s newest update for `runtime` to `to`. Returns the group it copied. */
export function copyAppUpdate({ from, to, expect, runtime, run = eas }) {
  if (from === to) throw new Error(`An update is copied to another ring, not from ${from} to itself.`);
  const group = newestGroup(
    run(["update:list", "--branch", from, "--runtime-version", runtime, "--limit", "1", "--json", "--non-interactive"]),
  );
  if (!group?.group) throw new Error(`${from} has no update for version ${runtime}.`);
  if (!String(group.message).includes(expect)) {
    throw new Error(`${from}'s newest update for version ${runtime} is not ${expect}'s: ${group.message}. Nothing was copied.`);
  }
  run(["update:republish", "--group", group.group, "--destination-channel", to, "--message", `${expect} from ${from}`, "--non-interactive"]);
  return group.group;
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    const from = requireEnv("FROM");
    const to = requireEnv("TO");
    const runtime = JSON.parse(readFileSync(path.join(ROOT, "apps/mobile/app.json"), "utf8")).expo.version;
    const group = copyAppUpdate({ from, to, expect: requireEnv("EXPECT"), runtime });
    console.log(`Copied update group ${group} (version ${runtime}) from ${from} to ${to}.`);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
