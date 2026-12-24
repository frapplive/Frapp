#!/usr/bin/env node
// What the app's screen said when a walk failed, one line for each thing on
// it, so the job log alone shows where the flow was (#9010).
//
//   node scripts/ci/emulator-screen-text.mjs <hierarchy.csv>
//
// Reads what `maestro hierarchy --compact` writes: a row for each element,
// `number,depth,"key=value; key=value",parent's number`, with quotes doubled
// and empty values left out (Maestro 2.9.0, PrintHierarchyCommand.kt).
import { readFileSync } from "node:fs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const ROW = /^(\d+),\d+,"((?:[^"]|"")*)",(\d*)$/gm;
const SHOWN = ["text", "accessibilityText", "resource-id"];
/** The keyboard and the status bar: once they are up, most of what is on screen. */
const NOT_THE_APP = /^(com\.google\.android\.inputmethod|com\.android\.systemui)\b/;

/** Everything the app shows, in the order it is drawn: a toast comes last. */
export function screenText(csv) {
  const left = new Set();
  const lines = [];
  for (const [, id, quoted, parent] of csv.matchAll(ROW)) {
    const pairs = quoted.replaceAll('""', '"').split(/; (?=[A-Za-z][\w-]*=)/);
    const said = Object.fromEntries(pairs.map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)]));
    if (left.has(parent) || NOT_THE_APP.test(said["resource-id"] ?? "")) {
      left.add(id);
      continue;
    }
    const line = SHOWN.filter((key) => said[key]?.trim()).map((key) => `${key}=${said[key].replace(/\s+/g, " ").trim()}`);
    if (line.length > 0) lines.push(line.join("; "));
  }
  return lines;
}

if (isInvokedDirectly(import.meta.url)) {
  const lines = screenText(readFileSync(process.argv[2], "utf8"));
  console.log(lines.length > 0 ? lines.join("\n") : "Maestro read nothing of the app on screen.");
}
