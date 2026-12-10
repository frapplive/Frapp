/**
 * The record of the owner's hold (#7035, console.holds, 0046) that holding and releasing from the console write
 * (github-act.ts `park`, `unpark`). Reads and writes the database only: telling the agents is the sweep's (holds.ts).
 */

import type { Db } from "./db.js";
import { NO_REASON } from "./hold-words.js";

/** Who holds or releases: the person, by login and by the name the tracker knows them by. */
export interface Holder {
  login: string;
  name: string;
}

/**
 * Writes the hold `park` sets (github-act.ts), before the label goes on, untold, and returns how to take it back if the
 * label then fails. On an issue already held (`already`), it names the new holder and reason and keeps whether its
 * agents were told: they were told of the hold, which goes on.
 */
export async function recordHold(db: Db, issue: number, by: Holder, reason: string | null, now: Date, already = false): Promise<() => Promise<void>> {
  const keep = (column: string) => `${column} = case when $6 and console.holds.released_at is null then console.holds.${column} else excluded.${column} end`;
  await db.query(
    "insert into console.holds (issue, reason, held_by_login, held_by_name, held_at) values ($1, $2, $3, $4, $5) " +
      "on conflict (issue) do update set reason = excluded.reason, held_by_login = excluded.held_by_login, held_by_name = excluded.held_by_name, " +
      `${keep("held_at")}, ${keep("told_at")}, ${keep("message_id")}, released_by_login = null, released_by_name = null, released_at = null`,
    [issue, reason ?? NO_REASON, by.login, by.name, now, already],
  );
  return async () => {
    await db.query("delete from console.holds where issue = $1 and held_at = $2 and released_at is null", [issue, now]);
  };
}

/**
 * Records a release from the console (`unpark`), after the label came off. A release the sweep recorded first is written
 * over. The agents that were told of the hold are told it is over by the next sweep (holds.ts), which the label's
 * change starts.
 */
export async function recordRelease(db: Db, issue: number, by: Holder, now: Date): Promise<void> {
  await db.query("update console.holds set released_by_login = $2, released_by_name = $3, released_at = $4 where issue = $1", [issue, by.login, by.name, now]);
}
