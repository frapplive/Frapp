#!/usr/bin/env node
// Reads what the emulator proof's Maestro runs left (#8066) and gives the
// verdict: each channel open's time from tap to its messages, every run's
// exit, and whether any open crossed the line.
//
//   node scripts/ci/emulator-open-times.mjs <results dir> <limit ms> <opens per run> [idle CPU line %]
//
// <results dir> holds one folder per repeat (`run-1`, `run-2`, ...), each with
// `exit` (Maestro's exit code) and whatever Maestro wrote (its stdout as
// `maestro.out`, its debug output beside it). The flow
// (apps/mobile/.maestro/proof/channel-hang.yaml) logs one line per open:
//
//   FRAPP_OPEN_MS <channel> <ms>
//
// The first channel opened after a launch is far slower than the next (#9195).
// The flow logs it as FRAPP_FIRST_OPEN_MS, and the table shows it without
// judging it.
//
// The flow waits up to 30 s for each open rather than asserting the 5 s line
// itself: Maestro's own reads take time on an emulator, so the healthy
// tree's spread is measured first and the line is this script's input,
// set from that data (Paul's review note on #8066). The default is the
// stall alarm's MOVE_STALL_MS (packages/observability/src/move-timer.ts).
//
// Each run also leaves an idle sample: the app's threads' CPU ticks read
// twice, 10 s apart, while it sits on Chat home (`threads-before.txt`,
// `threads-after.txt`), and whether that was proven to be Chat home in the
// foreground (`FRAPP_IDLE_ON home|unknown`). The 2026-12-15 loop kept the JS
// thread busy there; a healthy tree rests (#8066).
//
// Writes verdict.json beside the runs: whether they passed, and which runs
// count as a catch (reached Chat home, then lost an open to the line or to
// the wait for messages, or sat busy on Chat home over the CPU line).
//
// Fails when a run's Maestro exited non-zero, when a run logged fewer opens
// than the flow makes (a run that measured nothing proves nothing), when the
// server doesn't hold the message and the photos the flow sent
// (walk-arrived.mjs's `arrived.json`), when
// any open took longer than the line, or when the idle sample was over the
// CPU line, read nothing, or was not proven to be on Chat home. Writes a Markdown table to
// $GITHUB_STEP_SUMMARY when set, and to stdout.
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

// The flow's console line ends its log line. Maestro also echoes it inside
// each command's metadata (`logMessages=[FRAPP_OPEN_MS general 3158]`),
// which the end-of-line anchor leaves out, so each open counts once.
const LINE = /FRAPP_OPEN_MS[ \t]+(\S+)[ \t]+(\d+)[ \t]*$/gm;
const FIRST_LINE = /FRAPP_FIRST_OPEN_MS[ \t]+\S+[ \t]+(\d+)[ \t]*$/m;

/** Every open a run's files logged, deduplicated by its order in the run. */
export function opensIn(texts) {
  // Maestro may print a console.log in more than one file (stdout and its
  // own log): keep the longest sequence any single file holds.
  let best = [];
  for (const text of texts) {
    const found = [...text.matchAll(LINE)].map((m) => ({ channel: m[1], ms: Number(m[2]) }));
    if (found.length > best.length) best = found;
  }
  return best;
}

/** The first open after the launch, in ms, or null when none was logged. */
export function firstOpenIn(texts) {
  for (const text of texts) {
    const m = text.match(FIRST_LINE);
    if (m) return Number(m[1]);
  }
  return null;
}

function filesUnder(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) out.push(...filesUnder(path));
    else if (stat.size < 20_000_000 && /\.(out|log|txt)$|^maestro/.test(name)) out.push(path);
  }
  return out;
}

/**
 * A failed wait for a channel's newest message (open-channel.yaml's NEWEST):
 * the line Maestro writes when an `extendedWaitUntil: visible` on one of the
 * seeded messages runs out.
 */
const OPEN_WAIT_FAILED = /(trunk already|412 runners|Undefeated season)[^\n]*(is visible|visible)|(is visible|visible)[^\n]*(trunk already|412 runners|Undefeated season)/;

/**
 * Every thread's CPU ticks from one snapshot mobile-emulator-proof.sh takes
 * on the device: one line per thread, `<tid> <contents of /proc/<pid>/task/<tid>/stat>`.
 * The name sits in parentheses and may hold spaces, so the fields are read
 * after its closing one: state, then utime and stime as the 12th and 13th
 * (proc(5)'s fields 14 and 15). Returns tid -> { name, ticks }.
 */
export function threadTicks(text) {
  const threads = new Map();
  for (const line of text.split("\n")) {
    const open = line.indexOf("(");
    const close = line.lastIndexOf(")");
    if (open < 0 || close < open) continue;
    const tid = line.slice(0, open).trim().split(/\s+/)[0];
    const rest = line.slice(close + 1).trim().split(/\s+/);
    const utime = Number(rest[11]);
    const stime = Number(rest[12]);
    if (!tid || !Number.isFinite(utime) || !Number.isFinite(stime)) continue;
    threads.set(tid, { name: line.slice(open + 1, close), ticks: utime + stime });
  }
  return threads;
}

/**
 * React Native's JS thread: a message-queue thread named for JS
 * (`mqt_js`, or `mqt_v_js` in the bridgeless runtime).
 */
const JS_THREAD = /^mqt_(v_)?js$/;

/**
 * The app's CPU over the idle sample, in percent of one core (Android's
 * clock ticks 100 times a second): the JS thread's, and the whole
 * process's from every thread alive in both snapshots. `js` is null when
 * no JS thread was found; both are null when the snapshots are missing.
 */
export function idleCpu(before, after, seconds = 10) {
  const a = threadTicks(before ?? "");
  const b = threadTicks(after ?? "");
  if (a.size === 0 || b.size === 0) return { js: null, total: null };
  let total = 0;
  let js = null;
  for (const [tid, end] of b) {
    const start = a.get(tid);
    if (!start) continue;
    const ticks = Math.max(0, end.ticks - start.ticks);
    total += ticks;
    if (JS_THREAD.test(end.name)) js = (js ?? 0) + ticks;
  }
  const pct = (ticks) => Math.round((ticks * 100) / (100 * seconds));
  return { js: js === null ? null : pct(js), total: pct(total) };
}

/**
 * Where the idle sample was taken (mobile-emulator-proof.sh's
 * `FRAPP_IDLE_ON home|unknown`): "home" only when it was proven to be Chat
 * home in the foreground; anything else, a missing line included, is
 * "unknown".
 */
export function idleOnIn(texts) {
  for (const text of texts) {
    const m = text.match(/^FRAPP_IDLE_ON[ \t]+(\S+)[ \t]*$/m);
    if (m) return m[1] === "home" ? "home" : "unknown";
  }
  return "unknown";
}

/**
 * Whether the screen at the failure (mobile-emulator-proof.sh's
 * `hierarchy.csv`) was still Chat home, by the button in its bar. A wait for a
 * channel's messages that ran out there means the tap never opened the
 * channel (it missed, or something covered the row), not that the channel
 * hung: a hang leaves the channel's own loading screen up.
 */
const CHAT_HOME_MARK = /New message(?!s)/;
function onChatHome(dir) {
  const file = join(dir, "hierarchy.csv");
  return existsSync(file) && CHAT_HOME_MARK.test(readFileSync(file, "utf8"));
}

function readIf(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

function hasFile(dir, pattern) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory() ? hasFile(path, pattern) : pattern.test(name)) return true;
  }
  return false;
}

export function readRuns(resultsDir) {
  return readdirSync(resultsDir)
    .filter((name) => /^run-\d+$/.test(name))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
    .map((name) => {
      const dir = join(resultsDir, name);
      const exitFile = join(dir, "exit");
      const exit = existsSync(exitFile) ? Number(readFileSync(exitFile, "utf8").trim()) : NaN;
      const texts = filesUnder(dir).map((f) => readFileSync(f, "utf8"));
      const arrived = readIf(join(dir, "arrived.json"));
      return {
        name,
        exit,
        opens: opensIn(texts),
        firstOpenMs: firstOpenIn(texts),
        reachedChatHome: hasFile(dir, /^proof-02-chat-home.*\.png$/),
        missing: arrived === null ? ["nothing recorded what the server got"] : JSON.parse(arrived).missing,
        openTimedOut: texts.some((text) => OPEN_WAIT_FAILED.test(text)),
        leftOnChatHome: onChatHome(dir),
        idleOn: idleOnIn(texts),
        idleCpu: idleCpu(readIf(join(dir, "threads-before.txt")), readIf(join(dir, "threads-after.txt"))),
      };
    });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

/** The verdict and its table, from runs as readRuns gives them. */
export function judge(runs, limitMs, opensPerRun, cpuLimit = 30) {
  if (
    !(Number.isFinite(limitMs) && limitMs > 0) ||
    !(Number.isInteger(opensPerRun) && opensPerRun > 0) ||
    !(Number.isFinite(cpuLimit) && cpuLimit > 0)
  ) {
    throw new Error(
      `the line, opens per run and CPU line must be positive numbers (got ${limitMs}, ${opensPerRun} and ${cpuLimit})`,
    );
  }
  // The idle sample's reading: the JS thread's share where it was found,
  // else the whole process's. A run built by hand without an idle sample
  // (no idleOn) is judged on its opens alone.
  const cpuOf = (run) => run.idleCpu?.js ?? run.idleCpu?.total ?? null;
  const busyAtHome = (run) => run.idleOn === "home" && cpuOf(run) !== null && cpuOf(run) > cpuLimit;
  const problems = [];
  if (runs.length === 0) problems.push("no runs were recorded");
  for (const run of runs) {
    if (run.exit !== 0) problems.push(`${run.name}: Maestro exited ${Number.isNaN(run.exit) ? "without an exit code" : run.exit}`);
    for (const what of run.missing ?? []) problems.push(`${run.name}: ${what}`);
    if (run.opens.length < opensPerRun) {
      problems.push(`${run.name}: logged ${run.opens.length} of ${opensPerRun} opens`);
    }
    for (const [i, open] of run.opens.entries()) {
      if (open.ms > limitMs) problems.push(`${run.name}: open ${i + 1} (${open.channel}) took ${open.ms} ms, over ${limitMs} ms`);
    }
    if (run.idleOn !== undefined) {
      // A sample not proven to be on Chat home says nothing either way, so it
      // never counts as a pass.
      if (run.idleOn !== "home") problems.push(`${run.name}: idle sample not proven on Chat home (unknown)`);
      else if (cpuOf(run) === null) problems.push(`${run.name}: idle sample on Chat home read no CPU`);
      else if (busyAtHome(run)) problems.push(`${run.name}: idle on Chat home at ${cpuOf(run)}% of a core, over ${cpuLimit}%`);
    }
  }
  // What an expected failure needs to count as a catch: a run that got to
  // Chat home, so sign-in and the stack worked, and then lost an open to the
  // line, or to the wait for messages with the channel itself on screen, or
  // sat busy on Chat home when it should have rested (the loop's own mark).
  // Any other failure caught nothing: a tap that never opened the channel
  // left Chat home up, and the healthy tree fails that way too; an unknown
  // idle sample proves nothing.
  const catches = runs
    .filter(
      (run) =>
        run.reachedChatHome &&
        (run.opens.some((o) => o.ms > limitMs) ||
          (run.exit !== 0 && run.openTimedOut && !run.leftOnChatHome) ||
          busyAtHome(run)),
    )
    .map((run) => run.name);
  const all = runs.flatMap((run) => run.opens.map((o) => o.ms)).sort((a, b) => a - b);
  const stats = {
    opens: all.length,
    min: all[0] ?? NaN,
    median: percentile(all, 50),
    p90: percentile(all, 90),
    max: all.at(-1) ?? NaN,
  };
  const lines = [
    `### Channel opens, tap to messages (line ${limitMs} ms); idle CPU on Chat home (line ${cpuLimit}% of a core)`,
    "",
    "| Run | Maestro exit | First open (ms, not judged) | Opens (ms) | Idle CPU (JS thread / process) |",
    "| --- | --- | --- | --- | --- |",
    ...runs.map(
      (run) =>
        `| ${run.name} | ${run.exit} | ${run.firstOpenMs ?? "none logged"} | ${run.opens.map((o) => `${o.channel} ${o.ms}`).join(", ") || "none logged"} | ${idleCell(run)} |`,
    ),
    "",
    `Opens: ${stats.opens}. Min ${stats.min} ms, median ${stats.median} ms, p90 ${stats.p90} ms, max ${stats.max} ms.`,
    "",
    `Runs that reached Chat home and then lost an open (a catch): ${catches.join(", ") || "none"}.`,
    "",
    problems.length === 0
      ? `**Pass**: ${runs.length} of ${runs.length} runs passed.`
      : `**Fail**: ${runs.filter((r) => r.exit === 0).length} of ${runs.length} runs passed Maestro.\n\n${problems.map((p) => `- ${p}`).join("\n")}`,
  ];
  return {
    ok: problems.length === 0,
    problems,
    catches,
    stats,
    idle: runs.map((run) => ({ run: run.name, on: run.idleOn ?? null, ...(run.idleCpu ?? { js: null, total: null }) })),
    summary: lines.join("\n"),
  };
}

function idleCell(run) {
  if (run.idleOn === undefined) return "not sampled";
  const cpu = run.idleCpu ?? { js: null, total: null };
  const read = `${cpu.js ?? "?"}% / ${cpu.total ?? "?"}%`;
  return run.idleOn === "home" ? read : `unknown (${read}, not proven on Chat home)`;
}

function main([dir, limit = "5000", perRun = "6", cpu = "30"]) {
  if (!dir) {
    console.error("usage: emulator-open-times.mjs <results dir> [limit ms] [opens per run] [idle CPU line %]");
    process.exit(2);
  }
  const verdict = judge(readRuns(dir), Number(limit), Number(perRun), Number(cpu));
  console.log(verdict.summary);
  // The workflow's Expect step reads this: a leg expected to fail is green
  // only when a run caught the hang, not when anything at all failed.
  writeFileSync(join(dir, "verdict.json"), `${JSON.stringify({ ok: verdict.ok, catches: verdict.catches, problems: verdict.problems, stats: verdict.stats, idle: verdict.idle }, null, 2)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${verdict.summary}\n`);
  if (!verdict.ok) {
    console.error(`::error::emulator proof: ${verdict.problems.length} problem(s): ${verdict.problems.join("; ")}`);
    process.exit(1);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  main(process.argv.slice(2));
}
