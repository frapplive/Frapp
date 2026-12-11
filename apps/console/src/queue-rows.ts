/**
 * The rows of the start queue (queue.ts) that starts.ts writes in its own
 * transactions: a plan's build row when the plan is posted, and a build given
 * back. Apart from queue.ts so starts.ts can call them without importing it.
 */

import type { Db } from "./db.js";

/** Where a new row goes: under every row in line, or above them all. */
export async function edge(tx: Db, top: boolean): Promise<number> {
  const { rows } = await tx.query<{ at: number | string | null }>(
    `select ${top ? "min(position) - 1" : "max(position) + 1"} as at from console.agent_queue where state in ('needs_yes', 'waiting', 'held', 'starting')`,
  );
  const at = rows[0]?.at;
  if (at !== null && at !== undefined) return Number(at);
  // An empty line: after every row there has been, so a new line still reads oldest first.
  const { rows: all } = await tx.query<{ at: number | string | null }>("select max(position) + 1 as at from console.agent_queue");
  return all[0]?.at === null || all[0]?.at === undefined ? 0 : Number(all[0].at);
}

/**
 * The build row a plan gets when it is posted (#7018): `needs_yes`, right
 * under the plan start's own row when the plan came from the queue, else at
 * the top of the line, where it waits for a person's yes. A yes turns it
 * waiting (`add`). Any row for an earlier plan on the issue is removed: that
 * plan was replaced. Called in planPosted's transaction (starts.ts).
 */
export async function lineUpBuild(tx: Db, plan: number, issue: number, by: { githubId: number; login: string; label: string }, now: Date): Promise<void> {
  await tx.query(
    "update console.agent_queue set state = 'removed', reason = 'A newer plan was posted.', changed_at = $2 where kind = 'build' and issue = $1 and state in ('needs_yes', 'waiting', 'held')",
    [issue, now],
  );
  const { rows } = await tx.query<{ at: number | string }>(
    "select position as at from console.agent_queue where kind = 'plan' and issue = $1 and state = 'started' order by changed_at desc, id desc limit 1",
    [issue],
  );
  const under = rows[0] ? Number(rows[0].at) : null;
  let position: number;
  if (under === null) position = await edge(tx, true);
  else {
    const { rows: next } = await tx.query<{ at: number | string | null }>("select min(position) as at from console.agent_queue where position > $1", [under]);
    const after = next[0]?.at;
    position = after === null || after === undefined ? under + 1 : (under + Number(after)) / 2;
  }
  await tx.query(
    "insert into console.agent_queue (kind, issue, plan_id, prefer_github_id, prefer_label, by_github_id, by_login, position, state, reason, created_at, changed_at) " +
      "values ('build', $1, $2, $3, $4, $3, $5, $6, 'needs_yes', 'Needs your yes.', $7, $7)",
    [issue, plan, by.githubId, by.label, by.login, position, now],
  );
}

/** A build given back for never checking in (#7087): its row waits for a yes again, as its plan does. Called in giveBack's transaction (starts.ts). */
export async function lineUpGivenBack(tx: Db, start: number, now: Date): Promise<void> {
  await tx.query("update console.agent_queue set state = 'needs_yes', start_id = null, reason = 'Its start never checked in, so it needs a yes again.', changed_at = $2 where start_id = $1", [start, now]);
}

/**
 * Opens a plan's card again when a yes given on it did not become a build (refused when it reached the top of the line, or
 * cancelled): the card was answered by that yes, and the plan waits for one again. Only a card whose answer was a yes (an
 * option that builds, or none: the yes from the issue's page or a tool), as `giveBack` does (starts.ts).
 */
export async function reopenCard(tx: Db, plan: number): Promise<void> {
  await tx.query(
    "update console.agent_cards set state = 'open', answer_option = null, answer_text = null, answered_by_github_id = null, answered_by_login = null, answered_at = null, " +
      "answer_said = null, relayed_by_connection_id = null, relayed_by_label = null " +
      "where id = (select id from console.agent_cards where plan_id = $1 order by id desc limit 1) and state = 'answered' " +
      "and ((answer_option is null and answer_text is null) or coalesce((options -> answer_option::int ->> 'builds')::boolean, false))",
    [plan],
  );
}
