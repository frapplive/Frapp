#!/usr/bin/env node
// The phone's own warnings and errors during a walk, so the job log alone
// shows what the app and Android said about a failure (#9010).
//
//   node scripts/ci/emulator-log-lines.mjs <logcat.txt>
//     the app's console, and any crash
//   node scripts/ci/emulator-log-lines.mjs <logcat.txt> <lines to skip> [pid ...]
//     those, all that the app and Android's photo library said after the lines
//     skipped, and what Android says it did to the app: a process it kills says
//     nothing itself, so the walk is on the home screen with no reason given.
//     The log names each of their processes that started during it, ones since
//     gone included; the pids are for any that were up before.
//
// Reads `adb logcat -v time`: `12-24 06:48:53.392 W/Tag(15061): message`.
// A message said again is counted, not repeated: one deprecation warning came
// 60 times in a nine-walk run and pushed everything else out.
import { readFileSync } from "node:fs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const LINE = /^(\d\d-\d\d [\d:.]+) ([A-Z])\/(.*?)\(\s*(\d+)\): (.*)$/;
const WARNS = new Set(["W", "E", "F"]);
/** The app's console, a crash in Kotlin, and one in native code. */
const ALWAYS = new Set(["ReactNativeJS", "AndroidRuntime", "DEBUG"]);
/** ActivityManager's line for a process it started: `Start proc 16456:live.frapp.mobile/u0a190 for ...`. */
const STARTED = /Start proc (\d+):(?:live\.frapp\.mobile|[\w.]*(?:providers\.media|photopicker)[\w.:]*)\//g;
/** Who starts, shows, kills and updates apps, at any level: most of it is said as information. */
const SYSTEM = /^(ActivityManager|ActivityTaskManager|WindowManager|PackageManager|lowmemorykiller|WebViewUpdate\w*)$/;
/** The app, and the WebView Android closes it over when that is updated. */
const ABOUT_THE_APP = /live\.frapp\.mobile|webview|trichrome/i;
const MOST = 300;

/** The pids of every process of the app's and the photo library's that `log` saw start. */
export function startedPids(log) {
  return [...log.matchAll(STARTED)].map(([, pid]) => pid);
}

/** The last {@link MOST} different messages, each at the time it was last said. */
export function logLines(log, pids = [], { system = false } = {}) {
  const said = new Map();
  for (const row of log.split(/\r?\n/)) {
    const [, at, level, padded, pid, message] = LINE.exec(row) ?? [];
    const tag = padded?.trim();
    if (!message?.trim()) continue;
    const warns = WARNS.has(level) && (ALWAYS.has(tag) || pids.includes(pid));
    const done = system && SYSTEM.test(tag) && ABOUT_THE_APP.test(message);
    if (!warns && !done) continue;
    const line = `${level}/${tag}: ${message}`;
    const times = (said.get(line)?.times ?? 0) + 1;
    said.delete(line);
    said.set(line, { at, times });
  }
  return [...said].slice(-MOST).map(([line, { at, times }]) => `${at} ${line}${times > 1 ? ` (${times} times)` : ""}`);
}

if (isInvokedDirectly(import.meta.url)) {
  const [path, skip, ...pids] = process.argv.slice(2);
  const log = readFileSync(path, "utf8");
  const lines =
    skip === undefined
      ? logLines(log)
      : logLines(log.split("\n").slice(Number(skip)).join("\n"), [...startedPids(log), ...pids], { system: true });
  console.log(lines.length > 0 ? lines.join("\n") : "No warnings or errors.");
}
