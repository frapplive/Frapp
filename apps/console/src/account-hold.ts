/**
 * An account out of usage by its own meter (#7769), read by every reader that asks whether what runs in it is paused:
 * the running tiles and paused builds (queue.ts `toRunning`, `stoppedAtLimit`) and Work's paused claims (stalls.ts).
 *
 * Two facts say it. `console.account_limits` keeps what an agent, a 429 or a person said (usage.ts), and the account's own
 * usage meter, read within METER_FRESH_MINUTES, says it is out when a 5-hour or weekly window is at 100% (meter.ts
 * `outUntil`; past the stop line but under 100%, what runs there still works). An account the meter alone calls out has no
 * `account_limits` row at all: an agent cut off mid-run never checks in `limit_hit`, so only the meter knows (#7769).
 *
 * A limit someone said is read beside it, from each reader's own join on `account_limits`. A meter hold is what stopped a silent agent only when that agent was at work around the time the account ran out
 * (`meterStopped`, the one rule the paused builds and the stall rule share): an agent abandoned days before is not
 * revived as paused because its account ran out since on other work.
 */

import type { MeterLimit } from "./claude-cli.js";
import type { Db } from "./db.js";
import { outUntil } from "./meter.js";
import { METER_FRESH_MINUTES } from "./starts.js";

/** The key both maps use for an account: its person's GitHub id and its label. */
export const holdKey = (githubId: number | string, label: string) => `${Number(githubId)}:${label}`;

/** The later of two times, either of which may be missing. */
export const laterOf = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : (a ?? b));

/** An account its own fresh meter calls out: when it comes back, and since when its usage history has read it at 100% (null when it has no such reading). */
export interface MeterHold {
  until: Date;
  since: Date | null;
}

/** Each account its own fresh meter reading calls out now (meter.ts `outUntil`). */
export async function meterHolds(db: Db, at: Date): Promise<Map<string, MeterHold>> {
  const [{ rows }, { rows: runs }] = await Promise.all([
    db.query<{ github_id: string | number; label: string; limits: MeterLimit[] }>("select github_id, label, limits from console.account_meters where read_at > $1", [
      new Date(at.getTime() - METER_FRESH_MINUTES * 60_000),
    ]),
    // The first reading of the run at 100% the history ends with: after the newest reading with use left in both windows.
    db.query<{ github_id: string | number; label: string; since: Date | string }>(
      "select r.github_id, r.label, min(r.read_at) as since from console.account_meter_readings r where (r.session_percent >= 100 or r.weekly_percent >= 100) " +
        "and r.read_at > coalesce((select max(b.read_at) from console.account_meter_readings b where b.github_id = r.github_id and b.label = r.label and b.session_percent < 100 and b.weekly_percent < 100), '-infinity'::timestamptz) " +
        "group by r.github_id, r.label",
    ),
  ]);
  const sinceOf = new Map(runs.map((run) => [holdKey(run.github_id, run.label), new Date(run.since)]));
  const held = new Map<string, MeterHold>();
  for (const row of rows) {
    const until = outUntil(row.limits, at);
    const key = holdKey(row.github_id, row.label);
    if (until) held.set(key, { until, since: sinceOf.get(key) ?? null });
  }
  return held;
}

/**
 * Whether a meter hold is what stopped an agent whose last activity was at `agentAt`: it was at work within `flagHours`
 * before the account first read out, or, with no history of that, within `flagHours` of now.
 */
export const meterStopped = (hold: MeterHold, agentAt: Date | null, flagHours: number, now: Date) =>
  agentAt !== null && agentAt.getTime() >= (hold.since ?? now).getTime() - flagHours * 3_600_000;
