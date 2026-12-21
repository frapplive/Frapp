#!/usr/bin/env node
/**
 * The pictures the phone picture check's walk takes (#8381): the names of
 * the `takeScreenshot` steps in apps/mobile/pictures/flow.yaml.
 *
 *   node scripts/phone-pictures/walk-pictures.mjs <flow.yaml>
 *
 * prints one name a line. walk-on-mac.sh compares only these, because Maestro
 * leaves other pictures beside them: one of each step that failed, even a
 * step inside a `retry` that the next try got past
 * (`step-012-assertCondition-….png`, run 50860849582: all six pictures the
 * same, and the check red for a seventh that nobody approves, #8446).
 */
import { readFileSync } from "node:fs";
import { isInvokedDirectly } from "../ci/lib/invoked-directly.mjs";

/** The names after `- takeScreenshot:`, in the walk's order. */
export function walkPictures(flow) {
  const names = [];
  for (const line of flow.split("\n")) {
    const step = line.match(/^\s*-\s*takeScreenshot:\s*["']?([\w.~-]+)["']?\s*(?:#.*)?$/);
    if (step) names.push(step[1]);
  }
  return names;
}

if (isInvokedDirectly(import.meta.url)) {
  const [flow] = process.argv.slice(2);
  if (!flow) {
    console.error("usage: walk-pictures.mjs <flow.yaml>");
    process.exit(2);
  }
  const names = walkPictures(readFileSync(flow, "utf8"));
  if (!names.length) {
    console.error(`${flow} has no takeScreenshot step`);
    process.exit(1);
  }
  console.log(names.join("\n"));
}
