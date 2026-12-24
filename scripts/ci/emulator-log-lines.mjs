#!/usr/bin/env node
// The phone's own warnings and errors during a walk, so the job log alone
// shows what the app and Android said about a failure (#9010).
//
//   node scripts/ci/emulator-log-lines.mjs <logcat.txt> <lines to skip> [pid ...]
//
// Reads `adb logcat -v time`: `12-24 06:48:53.392 W/Tag(15061): message`.
// Keeps the app's console and any crash, and everything from the pids given.
// A message said again is counted, not repeated: one deprecation warning came
// 60 times in a nine-walk run and pushed everything else out.
import { readFileSync } from "node:fs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const LINE = /^(\d\d-\d\d [\d:.]+) ([WEF])\/(.*?)\(\s*(\d+)\): (.*)$/;
const ALWAYS = new Set(["ReactNativeJS", "AndroidRuntime"]);
const MOST = 150;

/** The last {@link MOST} different messages, each at the time it was last said. */
export function logLines(log, pids = []) {
  const said = new Map();
  for (const row of log.split(/\r?\n/)) {
    const [, at, level, padded, pid, message] = LINE.exec(row) ?? [];
    const tag = padded?.trim();
    if (!message?.trim() || !(ALWAYS.has(tag) || pids.includes(pid))) continue;
    const line = `${level}/${tag}: ${message}`;
    const times = (said.get(line)?.times ?? 0) + 1;
    said.delete(line);
    said.set(line, { at, times });
  }
  return [...said].slice(-MOST).map(([line, { at, times }]) => `${at} ${line}${times > 1 ? ` (${times} times)` : ""}`);
}

if (isInvokedDirectly(import.meta.url)) {
  const [path, skip, ...pids] = process.argv.slice(2);
  const log = readFileSync(path, "utf8").split("\n").slice(Number(skip)).join("\n");
  const lines = logLines(log, pids);
  console.log(lines.length > 0 ? lines.join("\n") : "No warnings or errors.");
}
