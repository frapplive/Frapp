#!/usr/bin/env node
// Put a release ring's phones on a commit (#7341). A ring is an update channel, and an update stays
// on it until another is published, so moving a ring republishes one it already had. Nothing is
// bundled: Deploy production published it to `beta` through the guard (`scripts/eas-update.mjs`).
//
//   promote          stable gets, from beta, the newest update that commit includes.
//   back (FROM = TO) a ring gets the newest update the commit includes from its own history, or,
//                    when it has none that old, the JavaScript inside the store build.
//
// Phones only take updates made for their own version, so this runs once for each version and
// platform the store ever shipped (`shipped-builds.json`), and "newest" is the last one published:
// a rollback counts, so Promote never gives stable an update that was taken back from beta.
//
// Every message starts with the commit, which is how the next move reads what it is looking at.
//
// Env: FROM and TO (channels), SHA, EXPO_TOKEN, GITHUB_STEP_SUMMARY.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { isAncestor } from "./lib/release-rings.mjs";
import { REGISTRY_PATH, parseRegistry } from "./lib/shipped-builds-registry.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PAGE = 50;
/** About a month of deploys. */
const MAX_PAGES = 12;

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

/** A channel's updates for one app version, newest first, read a page at a time. */
function* updates({ run, channel, runtime }) {
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const output = run([
      "update:list", "--branch", channel, "--runtime-version", runtime,
      "--limit", String(PAGE), "--offset", String(page * PAGE), "--json", "--non-interactive",
    ]);
    const start = output.indexOf("{");
    if (start === -1) throw new Error("eas update:list printed no JSON.");
    const groups = JSON.parse(output.slice(start)).currentPage ?? [];
    for (const group of groups) {
      yield {
        id: group.group,
        platforms: String(group.platforms).split(", "),
        embedded: group.isRollBackToEmbedded === true,
        sha: /\b[0-9a-f]{40}\b/.exec(group.message ?? "")?.[0] ?? null,
      };
    }
    if (groups.length < PAGE) return;
  }
}

/** Move `to` to `sha` for each `{ version, platform }`. Returns a line for each; throws after trying them all. */
export function movePhoneRing({ from, to, sha, builds, git, run = eas }) {
  const back = from === to;
  const lines = [];
  const failed = [];
  for (const { version, platform } of builds) {
    const name = `${platform} ${version}`;
    try {
      const on = (channel) => ({ [Symbol.iterator]: () => updates({ run, channel, runtime: version }) });
      const first = (list, test) => {
        for (const update of list) if (update.platforms.includes(platform) && test(update)) return update;
        return null;
      };
      const newest = first(on(from), () => true);
      if (newest && !newest.sha && !back) throw new Error(`the newest update on ${from} names no commit, so it was published by hand`);
      const pick = newest && first(on(from), (u) => u.sha && isAncestor({ git, sha: u.sha, of: sha }));
      const now = back ? newest : first(on(to), () => true);
      if (!pick && !back) {
        lines.push(`${name}: beta has no update for it, so it stays as it is.`);
        continue;
      }
      if (!pick && !now) {
        lines.push(`${name}: already on its store build; ${to} never had an update for it.`);
        continue;
      }
      if (pick && now?.sha === pick.sha && now.embedded === pick.embedded) {
        lines.push(`${name}: already on ${pick.sha.slice(0, 9)}.`);
        continue;
      }
      const embedded = !pick || pick.embedded;
      const message = `${pick?.sha ?? sha} on ${to}, moved to ${sha}`;
      run([
        ...(embedded
          ? ["update:roll-back-to-embedded", "--channel", to, "--runtime-version", version]
          : ["update:republish", "--group", pick.id, "--destination-channel", to]),
        "--platform", platform, "--message", message, "--non-interactive",
      ]);
      lines.push(embedded ? `${name}: back on its store build's own JavaScript.` : `${name}: on ${pick.sha.slice(0, 9)}'s update.`);
    } catch (error) {
      // One version's failure must not keep a good build from the others.
      failed.push(name);
      lines.push(`${name}: **not moved**, ${error.message}`);
    }
  }
  return { lines, failed };
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const { builds } = parseRegistry(readFileSync(path.join(ROOT, REGISTRY_PATH), "utf8"));
    const targets = [...new Map(builds.map((b) => [`${b.platform} ${b.version}`, b])).values()];
    const { lines, failed } = movePhoneRing({ from: requireEnv("FROM"), to: requireEnv("TO"), sha: requireEnv("SHA"), builds: targets, git });
    const text = `### Phones\n\n${lines.map((l) => `- ${l}`).join("\n")}\n\nA phone downloads it on its next launch or return to the app, and runs it on the launch after, or on a return after ten minutes away.\n`;
    console.log(text);
    appendFileSync(requireEnv("GITHUB_STEP_SUMMARY"), text);
    if (failed.length > 0) throw new Error(`Not moved: ${failed.join(", ")}.`);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
