#!/usr/bin/env node
// Reads what the emulator proof's Maestro runs left (#8066) and gives the
// verdict: each channel open's time from tap to its messages, every run's
// exit, and whether any open crossed the line.
//
//   node scripts/ci/emulator-open-times.mjs <results dir> <limit ms> <opens per run>
//
// <results dir> holds one folder per repeat (`run-1`, `run-2`, ...), each with
// `exit` (Maestro's exit code) and whatever Maestro wrote (its stdout as
// `maestro.out`, its debug output beside it). The flow
// (apps/mobile/.maestro/proof/channel-hang.yaml) logs one line per open:
//
//   FRAPP_OPEN_MS <channel> <ms>
//
// The flow waits up to 30 s for each open rather than asserting the 5 s line
// itself: Maestro's own reads take time on an emulator, so the healthy
// tree's spread is measured first and the line is this script's input,
// set from that data (Paul's review note on #8066). The default is the
// stall alarm's MOVE_STALL_MS (packages/observability/src/move-timer.ts).
//
// Writes verdict.json beside the runs: whether they passed, and which runs
// count as a catch (reached Chat home, then lost an open to the line or to
// the wait for messages).
//
// Fails when a run's Maestro exited non-zero, when a run logged fewer opens
// than the flow makes (a run that measured nothing proves nothing), or when
// any open took longer than the line. Writes a Markdown table to
// $GITHUB_STEP_SUMMARY when set, and to stdout.
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

// The flow's console line ends its log line. Maestro also echoes it inside
// each command's metadata (`logMessages=[FRAPP_OPEN_MS general 3158]`),
// which the end-of-line anchor leaves out, so each open counts once.
const LINE = /FRAPP_OPEN_MS[ \t]+(\S+)[ \t]+(\d+)[ \t]*$/gm;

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
 * The app's CPU, in percent of one core, over 10 s idle on Chat home after
 * the run (mobile-emulator-proof.sh's `FRAPP_IDLE_CPU <pct>`); null when not
 * read. Reported beside the open times, not judged: whether it tells a
 * hanging tree from a healthy one is what the proof is measuring (#8066).
 */
export function idleCpuIn(texts) {
  for (const text of texts) {
    const m = text.match(/^FRAPP_IDLE_CPU[ \t]+(\d+)[ \t]*$/m);
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * Whether the screen at the failure (mobile-emulator-proof.sh's
 * `hierarchy.csv`) was still Chat home, by its channel filter. A wait for a
 * channel's messages that ran out there means the tap never opened the
 * channel (it missed, or something covered the row), not that the channel
 * hung: a hang leaves the channel's own loading screen up.
 */
const CHAT_HOME_MARK = /Filter channels/;
function onChatHome(dir) {
  const file = join(dir, "hierarchy.csv");
  return existsSync(file) && CHAT_HOME_MARK.test(readFileSync(file, "utf8"));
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
      return {
        name,
        exit,
        opens: opensIn(texts),
        reachedChatHome: hasFile(dir, /^proof-02-chat-home.*\.png$/),
        openTimedOut: texts.some((text) => OPEN_WAIT_FAILED.test(text)),
        leftOnChatHome: onChatHome(dir),
        idleCpu: idleCpuIn(texts),
      };
    });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

/** The verdict and its table, from runs as readRuns gives them. */
export function judge(runs, limitMs, opensPerRun) {
  if (!(Number.isFinite(limitMs) && limitMs > 0) || !(Number.isInteger(opensPerRun) && opensPerRun > 0)) {
    throw new Error(`the line and opens per run must be positive numbers (got ${limitMs} and ${opensPerRun})`);
  }
  const problems = [];
  if (runs.length === 0) problems.push("no runs were recorded");
  for (const run of runs) {
    if (run.exit !== 0) problems.push(`${run.name}: Maestro exited ${Number.isNaN(run.exit) ? "without an exit code" : run.exit}`);
    if (run.opens.length < opensPerRun) {
      problems.push(`${run.name}: logged ${run.opens.length} of ${opensPerRun} opens`);
    }
    for (const [i, open] of run.opens.entries()) {
      if (open.ms > limitMs) problems.push(`${run.name}: open ${i + 1} (${open.channel}) took ${open.ms} ms, over ${limitMs} ms`);
    }
  }
  // What an expected failure needs to count as a catch: a run that got to
  // Chat home, so sign-in and the stack worked, and then lost an open to the
  // line, or to the wait for messages with the channel itself on screen. Any
  // other failure caught nothing: a tap that never opened the channel left
  // Chat home up, and the healthy tree fails that way too.
  const catches = runs
    .filter(
      (run) =>
        run.reachedChatHome &&
        (run.opens.some((o) => o.ms > limitMs) || (run.exit !== 0 && run.openTimedOut && !run.leftOnChatHome)),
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
    `### Channel opens, tap to messages (line ${limitMs} ms)`,
    "",
    "| Run | Maestro exit | Opens (ms) | Idle CPU on Chat home |",
    "| --- | --- | --- | --- |",
    ...runs.map(
      (run) =>
        `| ${run.name} | ${run.exit} | ${run.opens.map((o) => `${o.channel} ${o.ms}`).join(", ") || "none logged"} | ${run.idleCpu === null || run.idleCpu === undefined ? "not read" : `${run.idleCpu}%`} |`,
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
  return { ok: problems.length === 0, problems, catches, stats, idleCpu: runs.map((run) => run.idleCpu ?? null), summary: lines.join("\n") };
}

function main([dir, limit = "5000", perRun = "6"]) {
  if (!dir) {
    console.error("usage: emulator-open-times.mjs <results dir> [limit ms] [opens per run]");
    process.exit(2);
  }
  const verdict = judge(readRuns(dir), Number(limit), Number(perRun));
  console.log(verdict.summary);
  // The workflow's Expect step reads this: a leg expected to fail is green
  // only when a run caught the hang, not when anything at all failed.
  writeFileSync(join(dir, "verdict.json"), `${JSON.stringify({ ok: verdict.ok, catches: verdict.catches, problems: verdict.problems, stats: verdict.stats, idleCpu: verdict.idleCpu }, null, 2)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${verdict.summary}\n`);
  if (!verdict.ok) {
    console.error(`::error::emulator proof: ${verdict.problems.length} problem(s); first: ${verdict.problems[0]}`);
    process.exit(1);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  main(process.argv.slice(2));
}
