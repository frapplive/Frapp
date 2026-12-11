/**
 * When an account is out of usage now, read one way for every reader that asks whether what runs in it is paused (#7769):
 * the running tiles and paused builds (queue.ts `toRunning`, `stoppedAtLimit`) and Work's paused claims (stalls.ts).
 *
 * Two facts say it. `console.account_limits` keeps what an agent, a 429 or a person said (usage.ts), and the account's own
 * usage meter, read within METER_FRESH_MINUTES, says it is out when a 5-hour or weekly window is at 100% (meter.ts
 * `outUntil`; past the stop line but under 100%, what runs there still works). An account the meter alone calls out has no
 * `account_limits` row at all: an agent cut off mid-run never checks in `limit_hit`, so only the meter knows (#7769).
 */

import type { MeterLimit } from "./claude-cli.js";
import type { Db } from "./db.js";
import { outUntil } from "./meter.js";
import { METER_FRESH_MINUTES } from "./starts.js";

/** The key both maps use for an account: its person's GitHub id and its label. */
export const holdKey = (githubId: number | string, label: string) => `${Number(githubId)}:${label}`;

/** The later of two times, either of which may be missing. */
export const laterOf = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : (a ?? b));

/** Each account its own fresh meter reading calls out now, with when it comes back (meter.ts `outUntil`). */
export async function meterHolds(db: Db, at: Date): Promise<Map<string, Date>> {
  const { rows } = await db.query<{ github_id: string | number; label: string; limits: MeterLimit[] }>(
    "select github_id, label, limits from console.account_meters where read_at > $1",
    [new Date(at.getTime() - METER_FRESH_MINUTES * 60_000)],
  );
  const held = new Map<string, Date>();
  for (const row of rows) {
    const until = outUntil(row.limits, at);
    if (until) held.set(holdKey(row.github_id, row.label), until);
  }
  return held;
}

/** Each account out of usage now, said (`account_limits`, still ahead) or by its fresh meter, with the later of the two. */
export async function accountHolds(db: Db, at: Date): Promise<Map<string, Date>> {
  const [meter, { rows: said }] = await Promise.all([
    meterHolds(db, at),
    db.query<{ github_id: string | number; label: string; until: Date | string }>("select github_id, label, until from console.account_limits where until > $1", [at]),
  ]);
  const held = new Map(meter);
  for (const row of said) {
    const key = holdKey(row.github_id, row.label);
    held.set(key, laterOf(held.get(key) ?? null, new Date(row.until)) as Date);
  }
  return held;
}
