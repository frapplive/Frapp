/**
 * The owner's hold on an issue (#7035): the `parked` label (#7109), and what the label cannot say, kept in
 * `console.holds` (0048): who held it, when, and one line of why.
 *
 * Every path that refuses work on a held issue reads the label (starts.ts `notStartable`, github-act.ts, the CI guard
 * scripts/ci/pr-hold-guard.mjs). The words a hold is said in are hold-words.ts's, and the record holding and releasing
 * from the console write is hold-record.ts's. This file is the sweep, run on every change to the console's copy of
 * GitHub (main.ts):
 *
 * - A hold set by hand on GitHub is recorded, and one taken off there is recorded as released.
 * - Each new hold is told once to every agent on the issue and on the pull requests that close it, as a console message
 *   they get on their next call. The start queue's rows on the issue that have not started say it is on hold.
 * - A told hold that is released is told once more, that it is over: a message to an issue still reaches a session that
 *   starts on it two weeks later (agent-talk.ts).
 *
 * Nothing here stops a running agent: none can be stopped from the console. It hears the hold on its next call to
 * the console, and the CI guard keeps its pull request out of the merge queue whatever it does.
 */

import { sendMessage, type Writer } from "./agent-talk.js";
import type { Db } from "./db.js";
import { clearQueueHold } from "./hold-record.js";
import { ON_GITHUB, pauseWords, queueHoldReason, releasedWords } from "./hold-words.js";

/** A label set on GitHub longer ago than this, when the sweep first sees it, is recorded without telling anyone. */
export const FRESH_HOURS = 1;

/** The open issue and the open pull requests that say they close it: where a message about its hold goes. */
async function addressesOf(db: Db, issue: number): Promise<number[]> {
  const { rows } = await db.query<{ number: number }>("select number from console.github_items where is_pull and state = 'open' and closes @> $1::jsonb order by number", [JSON.stringify([issue])]);
  return [issue, ...rows.map((row) => row.number)];
}

/** Tells the issue a hold that was told is over. Nothing is sent for one that never sent a pause message. */
async function tellReleased(db: Db, issue: number, by: string, writer: Writer, now: Date): Promise<void> {
  for (const number of await addressesOf(db, issue)) await sendMessage(db, writer, { issue: number }, { text: releasedWords(issue, by), about: issue }, now);
}

interface HoldRecord {
  issue: number;
  reason: string | null;
  held_by_name: string | null;
  held_at: Date | string;
}

/** What one sweep did. */
export interface HoldSweep {
  /** Holds set by hand on GitHub, now recorded. */
  found: number[];
  /** Holds whose label was taken off on GitHub, now recorded as released. */
  released: number[];
  /** Holds whose agents were told. */
  told: number[];
}

/** Who a message about a hold set on GitHub comes from. */
const CONSOLE_WRITER: Writer = { login: "frapp-console", connectionId: null, label: null, sessionId: null };

/**
 * The sweep (see the header). Each hold is told once: the row is taken (`told_at` set) before the messages go, so two
 * sweeps at once cannot both send, and a send that fails gives it back for the next sweep.
 *
 * A label seen in the copy is only trusted against a hold row when the copy's read of the issue is newer than the row's
 * last change: the console's own `park` writes its row before the label goes on, and `unpark` takes the label off
 * before it writes the release, so a copy one step behind is not taken for a change made on GitHub.
 */
export async function sweepHolds({ db, now, log = () => {} }: { db: Db; now: Date; log?: (line: string) => void }): Promise<HoldSweep> {
  const parked = `i.labels @> '[{"name": "parked"}]'::jsonb`;
  // A hold or a release found on GitHub is stamped with GitHub's own time for the change, so it compares with the
  // copy's later reads on one clock. A label older than FRESH_HOURS is recorded as already told: it was there before
  // the console looked (a restored console fills its copy from scratch), and telling every one would page the agents on
  // most of the parked backlog. The required check holds their pull requests either way.
  const { rows: found } = await db.query<{ issue: number }>(
    "insert into console.holds (issue, held_at, told_at) " +
      `select i.number, i.updated_at, case when i.updated_at < $1::timestamptz - interval '${FRESH_HOURS} hours' then $1::timestamptz end ` +
      `from console.github_items i left join console.holds h on h.issue = i.number where not i.is_pull and i.state = 'open' and ${parked} ` +
      "and (h.issue is null or (h.released_at is not null and i.updated_at > h.released_at)) " +
      "on conflict (issue) do update set reason = null, held_by_login = null, held_by_name = null, held_at = excluded.held_at, told_at = excluded.told_at, message_id = null, " +
      "released_by_login = null, released_by_name = null, released_at = null returning issue",
    [now],
  );
  const { rows: released } = await db.query<{ issue: number }>(
    "update console.holds h set released_by_name = $1, released_at = i.updated_at from console.github_items i " +
      `where i.number = h.issue and h.released_at is null and not (${parked}) and i.updated_at > h.held_at returning h.issue`,
    [ON_GITHUB],
  );
  for (const row of released) await clearQueueHold(db, row.issue);
  // A hold that told its agents and has since been released, here or on GitHub, tells them it is over, once.
  const { rows: over } = await db.query<{ issue: number; message_id: string | number; released_by_login: string | null; released_by_name: string }>(
    "select issue, message_id, released_by_login, released_by_name from console.holds where released_at is not null and message_id is not null order by issue",
  );
  for (const row of over) {
    const { rows: took } = await db.query("update console.holds set message_id = null where issue = $1 and message_id = $2 returning issue", [row.issue, row.message_id]);
    if (!took.length) continue;
    const writer: Writer = row.released_by_login ? { login: row.released_by_login, connectionId: null, label: null, sessionId: null } : CONSOLE_WRITER;
    await tellReleased(db, row.issue, row.released_by_name, writer, now).catch(async (error: unknown) => {
      await db.query("update console.holds set message_id = $2 where issue = $1 and message_id is null", [row.issue, row.message_id]).catch(() => {});
      log(JSON.stringify({ event: "hold_release_not_told", issue: row.issue, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
    });
  }

  const told: number[] = [];
  const { rows: untold } = await db.query<{ issue: number }>(
    `select h.issue from console.holds h join console.github_items i on i.number = h.issue where h.told_at is null and h.released_at is null and i.state = 'open' and ${parked} order by h.issue`,
  );
  for (const { issue } of untold) {
    const { rows } = await db.query<HoldRecord & { held_by_login: string | null }>(
      "update console.holds set told_at = $2 where issue = $1 and told_at is null and released_at is null returning issue, reason, held_by_login, held_by_name, held_at",
      [issue, now],
    );
    const row = rows[0];
    if (!row) continue;
    try {
      const hold = { by: row.held_by_name, reason: row.reason };
      const text = pauseWords(issue, hold);
      const writer: Writer = row.held_by_login ? { login: row.held_by_login, connectionId: null, label: null, sessionId: null } : CONSOLE_WRITER;
      // The issue, and every open pull request that says it closes it: an agent babysitting one is checked in on its number.
      let first: number | null = null;
      for (const number of await addressesOf(db, issue)) {
        const sent = await sendMessage(db, writer, { issue: number }, { text, about: issue }, now);
        first ??= sent.id;
      }
      await db.query("update console.holds set message_id = $2 where issue = $1", [issue, first]);
      await db.query("update console.agent_queue set reason = $2, changed_at = $3 where issue = $1 and state in ('needs_yes', 'waiting') and kind in ('plan', 'build', 'resume')", [
        issue,
        queueHoldReason(hold),
        now,
      ]);
      told.push(issue);
    } catch (error) {
      await db.query("update console.holds set told_at = null where issue = $1 and told_at = $2", [issue, now]).catch(() => {});
      log(JSON.stringify({ event: "hold_not_told", issue, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
    }
  }
  return { found: found.map((row) => row.issue), released: released.map((row) => row.issue), told };
}
