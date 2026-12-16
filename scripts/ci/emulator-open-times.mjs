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
// Fails when a run's Maestro exited non-zero, when a run logged fewer opens
// than the flow makes (a run that measured nothing proves nothing), or when
// any open took longer than the line. Writes a Markdown table to
// $GITHUB_STEP_SUMMARY when set, and to stdout.
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const LINE = /FRAPP_OPEN_MS\s+(\S+)\s+(\d+)/g;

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

export function readRuns(resultsDir) {
  return readdirSync(resultsDir)
    .filter((name) => /^run-\d+$/.test(name))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
    .map((name) => {
      const dir = join(resultsDir, name);
      const exitFile = join(dir, "exit");
      const exit = existsSync(exitFile) ? Number(readFileSync(exitFile, "utf8").trim()) : NaN;
      const opens = opensIn(filesUnder(dir).map((f) => readFileSync(f, "utf8")));
      return { name, exit, opens };
    });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

/** The verdict and its table, from runs as readRuns gives them. */
export function judge(runs, limitMs, opensPerRun) {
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
    "| Run | Maestro exit | Opens (ms) |",
    "| --- | --- | --- |",
    ...runs.map((run) => `| ${run.name} | ${run.exit} | ${run.opens.map((o) => `${o.channel} ${o.ms}`).join(", ") || "none logged"} |`),
    "",
    `Opens: ${stats.opens}. Min ${stats.min} ms, median ${stats.median} ms, p90 ${stats.p90} ms, max ${stats.max} ms.`,
    "",
    problems.length === 0
      ? `**Pass**: ${runs.length} of ${runs.length} runs passed.`
      : `**Fail**: ${runs.filter((r) => r.exit === 0).length} of ${runs.length} runs passed Maestro.\n\n${problems.map((p) => `- ${p}`).join("\n")}`,
  ];
  return { ok: problems.length === 0, problems, stats, summary: lines.join("\n") };
}

function main([dir, limit = "5000", perRun = "6"]) {
  if (!dir) {
    console.error("usage: emulator-open-times.mjs <results dir> [limit ms] [opens per run]");
    process.exit(2);
  }
  const verdict = judge(readRuns(dir), Number(limit), Number(perRun));
  console.log(verdict.summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${verdict.summary}\n`);
  if (!verdict.ok) {
    console.error(`::error::emulator proof: ${verdict.problems.length} problem(s); first: ${verdict.problems[0]}`);
    process.exit(1);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  main(process.argv.slice(2));
}
