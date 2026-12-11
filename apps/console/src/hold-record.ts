/**
 * The record of the owner's hold (#7035, console.holds, 0048) that holding and releasing from the console write
 * (github-act.ts `park`, `unpark`). Reads and writes the database only: telling the agents is the sweep's (holds.ts).
 */

import type { Db } from "./db.js";
import { HOLD_REASON_PREFIX, NO_REASON } from "./hold-words.js";

/** Who holds or releases: the person, by login and by the name the tracker knows them by. */
export interface Holder {
  login: string;
  name: string;
}

const COLUMNS = "reason, held_by_login, held_by_name, held_at, told_at, message_id, released_by_login, released_by_name, released_at";

/**
 * Writes the hold `park` sets (github-act.ts), before the label goes on, untold, and returns how to take it back if the
 * label then fails: the row as it was before, or none. On an issue already held (`already`), it names the new holder
 * and reason and keeps whether its agents were told: they were told of the hold, which goes on.
 */
export async function recordHold(db: Db, issue: number, by: Holder, reason: string | null, now: Date, already = false): Promise<() => Promise<void>> {
  const { rows: before } = await db.query<Record<string, unknown>>(`select ${COLUMNS} from console.holds where issue = $1`, [issue]);
  const keep = (column: string) => `${column} = case when $6 and console.holds.released_at is null then console.holds.${column} else excluded.${column} end`;
  await db.query(
    "insert into console.holds (issue, reason, held_by_login, held_by_name, held_at) values ($1, $2, $3, $4, $5) " +
      "on conflict (issue) do update set reason = excluded.reason, held_by_login = excluded.held_by_login, held_by_name = excluded.held_by_name, " +
      `${keep("held_at")}, ${keep("told_at")}, ${keep("message_id")}, released_by_login = null, released_by_name = null, released_at = null`,
    [issue, reason ?? NO_REASON, by.login, by.name, now, already],
  );
  const was = before[0];
  return async () => {
    if (!was) {
      await db.query("delete from console.holds where issue = $1 and held_at = $2 and released_at is null", [issue, now]);
      return;
    }
    // The hold before this one comes back as it was, a release still to be told included.
    await db.query(
      "update console.holds set reason = $2, held_by_login = $3, held_by_name = $4, held_at = $5, told_at = $6, message_id = $7, released_by_login = $8, released_by_name = $9, released_at = $10 where issue = $1",
      [issue, was.reason, was.held_by_login, was.held_by_name, was.held_at, was.told_at, was.message_id, was.released_by_login, was.released_by_name, was.released_at],
    );
  };
}

/**
 * Records a release from the console (`unpark`), after the label came off, and takes the hold's words off the start
 * queue's rows on the issue. A release the sweep recorded first is written over; with `open` only a hold not yet
 * released is. The agents that were told of the hold are told it is over by the next sweep (holds.ts), which the
 * label's change starts.
 */
export async function recordRelease(db: Db, issue: number, by: Holder, now: Date, { open = false }: { open?: boolean } = {}): Promise<void> {
  await db.query(`update console.holds set released_by_login = $2, released_by_name = $3, released_at = $4 where issue = $1${open ? " and released_at is null" : ""}`, [
    issue,
    by.login,
    by.name,
    now,
  ]);
  await clearQueueHold(db, issue);
}

/** Takes the hold's words (holds.ts `sweepHolds`) off the not-started queue rows on an issue whose hold is over. */
export async function clearQueueHold(db: Db, issue: number): Promise<void> {
  await db.query("update console.agent_queue set reason = null where issue = $1 and state in ('needs_yes', 'waiting') and reason like $2", [issue, `${HOLD_REASON_PREFIX}%`]);
}
