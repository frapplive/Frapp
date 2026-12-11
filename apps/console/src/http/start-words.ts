/**
 * A start's words (src/starts.ts): its kind in a word, and the mark its row
 * draws while its session has not checked in. Starting agents' rows
 * (accounts-data.ts) and an issue's Agents section (item-data.ts) both say them.
 */

import { isLive, pastFlagTime, type Symbol } from "../facts.js";
import { NEVER_PICKED_UP, type StartRow } from "../starts.js";

/** Each kind of start in a word: on a start's row, here and on Starting agents (accounts-data.ts). */
export const START_KIND_WORD: Record<StartRow["kind"], string> = { test: "Test", plan: "Plan", build: "Build", answer: "Answer", chore: "Fix", investigate: "Investigate", resume: "Resume", job: "Job" };

/**
 * A start's mark follows the work, not the call (#6875 item 11): Anthropic
 * taking the start is not the plan being done. It spins only while it can
 * still be on its way (#6950): asked, or started with its session not yet
 * checked in, for at most `LIVE_MINUTES`. After that a start no session has
 * answered "Did not check in". Long past the quiet hours, what became of it
 * is no longer known here (its session may have aged off the page), so it is
 * plainly "Started". Once its session checks in, its issue's page shows that
 * session's own row instead. A test start is done when it is started.
 */
export function startState(start: Pick<StartRow, "outcome" | "reason" | "kind" | "at">, now: Date, sessionsKnown = false): { symbol: Symbol; word: string; said: boolean } {
  // A build that never checked in and was given back (#7087): Anthropic did start it, so "Not started" would be wrong.
  if (start.outcome === "failed" && start.reason === NEVER_PICKED_UP) return { symbol: "bad", word: "Never picked up", said: false };
  if (start.outcome === "failed") return { symbol: "bad", word: "Not started", said: false };
  if (start.outcome === "asked") return isLive(start.at, now) ? { symbol: "run", word: "Starting", said: false } : { symbol: "bad", word: "No answer from Anthropic", said: true };
  // A test and an answer have no issue page to say more: once started, that is all there is to show here.
  if (start.kind === "test" || start.kind === "answer") return { symbol: "ok", word: "Started", said: false };
  if (isLive(start.at, now)) return { symbol: "run", word: "Starting", said: false };
  // Only where the page holds the sessions on the issue (its Agents section, where a start with a session is that session's row) is "did not check in" known.
  if (!sessionsKnown || pastFlagTime(start.at, now)) return { symbol: "idle", word: "Started", said: false };
  return { symbol: "bad", word: "Did not check in", said: true };
}
