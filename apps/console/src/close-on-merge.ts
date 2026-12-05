/**
 * A merged pull request closes its issue (#6875 item 5). GitHub does it
 * when the pull request says "Fixes #N" and merges into main. Where that did
 * not happen, the console does it, once, for an issue that is plainly done:
 *
 * - the issue is open and in review;
 * - the merged pull request is the only one that says it closes it;
 * - its body does not say "Part of #N", which is a pull request doing only
 *   some of the issue;
 * - it merged at least `MERGE_GRACE_MINUTES` ago, so GitHub's own close has
 *   had its turn first.
 *
 * The act reads the issue from GitHub again before it closes anything
 * (github-act.ts `closeForMerge`), so a second pass, or GitHub closing it in
 * the meantime, closes nothing twice. Anything else stays open, and its page
 * says "#N merged, issue still open" with a "Close issue" control.
 */

import type { Acts } from "./github-act.js";
import type { Db } from "./db.js";
import { partOfIn } from "./work.js";

/** How long after a merge the console leaves the close to GitHub. */
export const MERGE_GRACE_MINUTES = 5;
/** The most issues one pass closes: a pass runs every few minutes, so a backlog clears without a burst of writes. */
const PASS_MOST = 10;

export interface ToClose {
  issue: number;
  pull: number;
}

/** The issues the rule above says to close, from the console's copy of GitHub. */
export async function mergedToClose(db: Db, now: Date): Promise<ToClose[]> {
  const { rows } = await db.query<{ issue: number; pull: number; body: string | null }>(
    "select i.number as issue, p.number as pull, p.body from console.github_items i " +
      "join console.github_items p on p.is_pull and p.closes @> to_jsonb(array[i.number]) " +
      "where not i.is_pull and i.state = 'open' and i.labels @> '[{\"name\": \"in-review\"}]'::jsonb " +
      "and p.merged_at is not null and p.merged_at <= $1 " +
      "and (select count(*) from console.github_items x where x.is_pull and x.closes @> to_jsonb(array[i.number])) = 1 " +
      `order by p.merged_at limit ${PASS_MOST * 2}`,
    [new Date(now.getTime() - MERGE_GRACE_MINUTES * 60_000)],
  );
  return rows.filter((row) => !partOfIn(row.body).includes(row.issue)).slice(0, PASS_MOST).map(({ issue, pull }) => ({ issue, pull }));
}

/** One pass: closes what `mergedToClose` names. Returns the issues it closed. One that fails is logged and left for the next pass. */
export async function closeOnMerge({ db, acts, now = new Date(), log = () => {} }: { db: Db; acts: Pick<Acts, "closeForMerge">; now?: Date; log?: (line: string) => void }): Promise<number[]> {
  const closed: number[] = [];
  for (const { issue, pull } of await mergedToClose(db, now)) {
    try {
      if (await acts.closeForMerge(issue, pull)) closed.push(issue);
    } catch (error) {
      log(JSON.stringify({ event: "close_on_merge_failed", issue, pull, reason: error instanceof Error ? error.message : String(error) }));
    }
  }
  return closed;
}
