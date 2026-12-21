/**
 * Runs a Maestro command for the phone picture check (#8381) and makes sure
 * it ends.
 *
 *   node run-that-ends.mjs <limit in seconds> <command> [args...]
 *
 * Maestro can crash without exiting. When its driver on the simulator answers
 * with an error it didn't expect, its main thread throws and its other
 * threads keep the process up. The walk then waited for the job's 90-minute
 * limit, its second go never started, and one of the few Macs GitHub lends at
 * a time was held until then (runs 50848675882 and 50874990632, 2026-12-21:
 * the merge queue stood still behind them).
 *
 * So the command is ended, with everything it started, once it has crashed or
 * has run past its limit. Either exits 1, a failed go like any other; a
 * command that ends by itself exits as it did. Its output passes through.
 */
import { spawn } from "node:child_process";

import { isInvokedDirectly } from "../ci/lib/invoked-directly.mjs";

/** How the JVM reports a main thread that threw. */
const CRASHED = 'Exception in thread "main"';
/** How long a crashed command gets to exit by itself, and to print its stack. */
const GRACE_MS = 5000;

/** Resolves with `{ code, ended }`: `ended` says why it was stopped, or is null. */
export function runThatEnds(
  command,
  args,
  { limitMs, graceMs = GRACE_MS, write = (chunk) => process.stdout.write(chunk) },
) {
  return new Promise((resolve, reject) => {
    // Its own process group, so what it started ends with it.
    const child = spawn(command, args, { detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let ended = null;
    let grace = null;
    const stop = (why) => {
      ended = why;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // Gone already.
      }
    };
    const limit = setTimeout(() => stop(`still running after ${Math.round(limitMs / 1000)} s`), limitMs);
    const reader = () => {
      // A crash line can arrive in two pieces.
      let tail = "";
      return (chunk) => {
        write(chunk);
        const text = tail + chunk.toString("utf8");
        if (grace === null && text.includes(CRASHED)) {
          grace = setTimeout(() => stop("it crashed and didn't exit"), graceMs);
        }
        tail = text.slice(-CRASHED.length);
      };
    };
    child.stdout.on("data", reader());
    child.stderr.on("data", reader());
    const settle = (done) => {
      clearTimeout(limit);
      clearTimeout(grace);
      done();
    };
    child.on("error", (error) => settle(() => reject(error)));
    child.on("close", (code) => settle(() => resolve({ code: ended ? 1 : (code ?? 1), ended })));
  });
}

if (isInvokedDirectly(import.meta.url)) {
  const [seconds, command, ...args] = process.argv.slice(2);
  if (!(Number(seconds) > 0) || !command) {
    console.error("usage: run-that-ends.mjs <limit in seconds> <command> [args...]");
    process.exit(2);
  }
  const { code, ended } = await runThatEnds(command, args, { limitMs: Number(seconds) * 1000 });
  if (ended) console.log(`\nStopped ${command}: ${ended}.`);
  process.exitCode = code;
}
