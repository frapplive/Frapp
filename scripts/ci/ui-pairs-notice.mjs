#!/usr/bin/env node
/**
 * Advisory (#7629; Paul, 2026-12-13: "No, flag it, size checks block"): when a
 * pull request changes a registered pair's shell on one app and leaves the
 * other app's shells, the shared model, the states and both contract specs
 * alone, name the twin as a notice on the run and in its summary. It never
 * fails: a one-app fix (a phone keyboard fix) is real, and the contract specs
 * and the pair's lint rules are what block drift
 * (`packages/eslint-config/ui-pairs.js`).
 *
 *   node scripts/ci/ui-pairs-notice.mjs --base <sha> --head <sha>
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { UI_PAIRS } from "../../packages/eslint-config/ui-pairs.js";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/**
 * The notices for `changed` (repository paths), one per pair changed on one
 * side only.
 *
 * @param {readonly string[]} changed
 * @param {typeof UI_PAIRS} pairs
 */
export function pairNotices(changed, pairs = UI_PAIRS) {
  const touched = new Set(changed);
  const any = (files) => files.some((file) => touched.has(file));
  return pairs.flatMap((pair) => {
    const web = any(pair.web.shells);
    const phone = any(pair.phone.shells);
    const shared = any([
      pair.model,
      pair.states,
      pair.web.contract,
      pair.phone.contract,
      pair.web.glyphMap,
    ]);
    if (web === phone || shared) return [];
    const [changedSide, otherSide, other] = web
      ? ["web", "the phone", pair.phone.shells]
      : ["the phone", "web", pair.web.shells];
    return [
      `${pair.name}: this changes ${changedSide}'s shell and not ${otherSide}'s (${other.join(", ")}). If ${otherSide} should match, change it here too; the shared contract and anatomy checks still run either way.`,
    ];
  });
}

function main() {
  const args = process.argv.slice(2);
  const arg = (name) =>
    args.includes(name) ? args[args.indexOf(name) + 1] : "";
  const base = arg("--base");
  const head = arg("--head");
  // A push to main has no base to diff against, and nothing to say.
  if (!base || !head) return;
  let notices;
  try {
    const out = execFileSync(
      "git",
      ["diff", "--name-only", `${base}...${head}`],
      { encoding: "utf8" },
    );
    notices = pairNotices(out.split("\n").filter(Boolean));
  } catch (error) {
    // Advisory: a diff it can't read is said, never a red step.
    console.log(
      `::notice title=UI pairs::Could not read the diff (${error.message.split("\n")[0]}).`,
    );
    return;
  }
  for (const notice of notices)
    console.log(`::notice title=UI pairs::${notice}`);
  if (process.env.GITHUB_STEP_SUMMARY && notices.length) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### UI pairs (advisory)\n\n${notices.map((notice) => `- ${notice}`).join("\n")}\n`,
    );
  }
  if (!notices.length)
    console.log("UI pairs: no registered pair changed on one side only.");
}

if (isInvokedDirectly(import.meta.url)) main();
