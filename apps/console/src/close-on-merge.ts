/**
 * A merged pull request closes its issue (#6875 item 5). GitHub does it
 * when the pull request says "Fixes #N" and merges into main. Where that did
 * not happen, the console does it, once, for an issue that is plainly done:
 *
 * - the issue is open and in review, and neither an incident nor parked;
 * - the merged pull request merged into main (one merged into another
 *   branch, as a stacked pull request does, is not on main yet) and is the
 *   only one that says it closes the issue;
 * - its body does not say "Part of #N", which is a pull request doing only
 *   some of the issue;
 * - it merged at least `MERGE_GRACE_MINUTES` ago, so GitHub's own close has
 *   had its turn first.
 *
 * An issue a review filed for a Stitch pull request (#7758, stitch_reviews.issue) counts as one that pull request closes,
 * since Stitch may rewrite the body's "Fixes" line on its next push. Such an issue is filed to triage, so it closes
 * whether or not it is in review.
 *
 * The act reads the issue from GitHub again before it closes anything
 * (github-act.ts `closeForMerge`), so a second pass, or GitHub closing it in
 * the meantime, closes nothing twice. Anything else stays open, and its page
 * says "#N merged, issue still open" with a "Close issue" control.
 */

import type { Acts } from "./github-act.js";
import type { Db } from "./db.js";

/** How long after a merge the console leaves the close to GitHub. */
export const MERGE_GRACE_MINUTES = 5;
/** The most issues one pass closes: a pass runs every few minutes, so a backlog clears without a burst of writes. */
const PASS_MOST = 10;

export interface ToClose {
  issue: number;
  pull: number;
}

/**
 * The issues the rule above says to close, from the console's copy of
 * GitHub. Every part of the rule is in the query, so an issue it leaves out
 * never takes a place in a pass.
 */
export async function mergedToClose(db: Db, now: Date): Promise<ToClose[]> {
  const since = new Date(now.getTime() - MERGE_GRACE_MINUTES * 60_000);
  // Two narrow reads rather than one join that OR's them: each starts from the few rows that can match (issues in review;
  // Stitch reviews that filed an issue), so neither pairs every open issue with every merged pull request.
  const { rows } = await db.query<{ issue: number; pull: number; merged_at: Date | string }>(
    "select i.number as issue, p.number as pull, p.merged_at from console.github_items i " +
      "join console.github_items p on p.is_pull and p.closes @> to_jsonb(array[i.number]) " +
      "join console.github_pulls d on d.number = p.number and d.base_ref = 'main' " +
      "where not i.is_pull and i.state = 'open' and i.labels @> '[{\"name\": \"in-review\"}]'::jsonb " +
      "and not i.labels @> '[{\"name\": \"incident\"}]'::jsonb and not i.labels @> '[{\"name\": \"parked\"}]'::jsonb " +
      "and p.merged_at is not null and p.merged_at <= $1 " +
      // "Part of #12" (and not "part of #123"): the pull request did only some of it.
      "and coalesce(p.body, '') !~* ('\\mpart of\\s+#' || i.number::text || '\\M') " +
      "and (select count(*) from console.github_items x where x.is_pull and x.closes @> to_jsonb(array[i.number])) = 1 " +
      `order by p.merged_at limit ${PASS_MOST}`,
    [since],
  );
  // An issue a Stitch review filed for its pull request (#7758) closes on that merge, in review or not (it was filed to
  // triage), when no other pull request says it closes it.
  const { rows: stitched } = await db.query<{ issue: number; pull: number; merged_at: Date | string }>(
    "select i.number as issue, p.number as pull, p.merged_at from console.stitch_reviews r " +
      "join console.github_items i on i.number = r.issue and not i.is_pull and i.state = 'open' " +
      "join console.github_items p on p.number = r.pull and p.is_pull and p.merged_at is not null and p.merged_at <= $1 " +
      "join console.github_pulls d on d.number = p.number and d.base_ref = 'main' " +
      "where r.issue is not null and r.verdict is distinct from 'issue' " +
      "and not i.labels @> '[{\"name\": \"incident\"}]'::jsonb and not i.labels @> '[{\"name\": \"parked\"}]'::jsonb " +
      "and not exists (select 1 from console.github_items x where x.is_pull and x.number <> p.number and x.closes @> to_jsonb(array[i.number])) " +
      `order by p.merged_at limit ${PASS_MOST}`,
    [since],
  );
  const seen = new Set<number>();
  return [...rows, ...stitched]
    .sort((a, b) => new Date(a.merged_at).getTime() - new Date(b.merged_at).getTime())
    .filter((row) => !seen.has(row.issue) && (seen.add(row.issue), true))
    .slice(0, PASS_MOST)
    .map(({ issue, pull }) => ({ issue, pull }));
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
