/**
 * The meter reader (#7467 steps 1 and 3; Paul, 2026-12-08: "Read the real
 * meter", "Each account's real room"). Every few minutes it reads each signed-in
 * Claude account's own usage meter through the CLI (claude-cli.ts) and writes
 * what it found to `console.account_limits`, the one place `choose()` (starts.ts)
 * already reads to pass an account over:
 *
 *   - an account whose 5-hour use is at `SESSION_FULL` percent or more, or
 *     whose weekly use is at `WEEKLY_FULL` or more, is marked until the latest
 *     reset among the full windows, so no new start goes to it;
 *   - an account with room again has a mark the meter, an agent or the console
 *     left lifted at once, instead of waiting for its time to pass. A person's
 *     own mark is theirs to lift and is kept.
 *
 * A weekly limit scoped to one model (Fable) never blocks: starts run on the
 * default model. An account with no sign-in is left as it is; the old signals
 * (an agent's `limit_hit`, a 429) still mark it.
 */

import { CliProblem, type Cli, type MeterLimit } from "./claude-cli.js";
import type { Db } from "./db.js";
import { markLimit } from "./usage.js";

/** From this much of the 5-hour window, an account takes no new start: what runs needs the rest. */
export const SESSION_FULL = 85;
/** From this much of the week, likewise (Paul, 2026-12-09: Admin at 93% weekly gets no new agents). */
export const WEEKLY_FULL = 90;
/** How often every account's meter is read. */
export const METER_EVERY_MS = 5 * 60_000;
/** The login a mark the meter wrote carries. */
export const METER_LOGIN = "meter";

/** When the account has room again, or null when it has room now. */
export function fullUntil(limits: readonly MeterLimit[], now: Date): Date | null {
  let until: Date | null = null;
  for (const limit of limits) {
    const full = (limit.kind === "session" && limit.percent >= SESSION_FULL) || (limit.kind === "weekly_all" && limit.percent >= WEEKLY_FULL);
    if (!full) continue;
    const reset = limit.resetsAt ? new Date(limit.resetsAt) : null;
    // A full window with no reset time, or one already past, holds for one more read.
    const at = reset && Number.isFinite(reset.getTime()) && reset > now ? reset : new Date(now.getTime() + METER_EVERY_MS);
    if (!until || at > until) until = at;
  }
  return until;
}

export interface MeterRead {
  account: string;
  /** "full" until a time, "room", or why it was not read. */
  state: "full" | "room" | "unread";
  until?: string;
  why?: string;
}

/** Reads every account's meter once and writes what it says. Returns one line per account, for the log. */
export async function readMeters(db: Db, cli: Cli, accounts: readonly { githubId: number; label: string }[], now: Date): Promise<MeterRead[]> {
  if (!cli.installed()) return [];
  const read: MeterRead[] = [];
  for (const account of accounts) {
    let limits: MeterLimit[] | null;
    try {
      limits = await cli.meter(account);
    } catch (error) {
      read.push({ account: account.label, state: "unread", why: error instanceof CliProblem ? error.message : error instanceof Error ? error.message : String(error) });
      continue;
    }
    if (!limits) continue;
    const until = fullUntil(limits, now);
    if (until) {
      // Written as a report, not a person's mark: a later mark of theirs, or a longer one, is kept (usage.ts `markLimit`).
      await markLimit(db, account, { until, by: METER_LOGIN, byAgent: true }, now);
      read.push({ account: account.label, state: "full", until: until.toISOString() });
    } else {
      await db.query(
        "update console.account_limits set until = $3, set_by_login = $4 where github_id = $1 and label = $2 and by_agent and (until is null or until > $3)",
        [account.githubId, account.label, now, METER_LOGIN],
      );
      read.push({ account: account.label, state: "room" });
    }
  }
  return read;
}
