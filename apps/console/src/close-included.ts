/**
 * A merge closes the pull requests it already included (#6923 step 1). A
 * chain of stacked pull requests lands as its top one; main squash-merges,
 * so every link under it shows "conflicts with main" although each of its
 * commits is in what merged. The console closes those, in the pass the
 * merge's delivery starts, so no person or chat has to.
 *
 * The rule: for a pull request that merged, every open pull request on the
 * same base is compared with it (`GET /compare/{open head}...{merged head}`).
 * `behind_by` 0 means the merged head holds every commit of the open one. A
 * pull request with no commit of its own beyond its base (`GET
 * /compare/{base}...{open head}` answers `ahead_by` 0) is left alone: the
 * merge included nothing of it. Only then is it closed, with one comment
 * naming the merge (github-act.ts `closeIncluded`, which reads it again and
 * closes nothing whose head moved). One a single commit ahead stays open. A
 * branch is never deleted, and no issue is closed here: the merged pull
 * request's own "Fixes" lines, and the close-on-merge pass, decide those.
 *
 * A merge's sweep is recorded in `console.included_sweeps` once every open
 * pull request on its base has been compared. A read GitHub may answer later
 * (a 5XX, a spent allowance, no answer) leaves no row, and the next pass does
 * the whole merge again; a close happens at most once, so that is safe. A
 * pull request GitHub says is gone, or cannot compare (404, 410, 422), is
 * logged and passed over, so it never holds up a merge. A close GitHub
 * refuses for good ends that merge's sweep: the next pull request would be
 * refused the same way.
 */

import type { Acts } from "./github-act.js";
import type { Db } from "./db.js";
import { GithubRefused, type GithubApp } from "./github-app.js";

/** How long after a merge its sweep is still done: the first deploy sweeps this far back, and a merge nobody heard of is caught within it. */
export const SWEEP_WITHIN_HOURS = 24;
/** The most merges one pass sweeps. */
const MERGES_MOST = 5;

/** `GET /pulls/{n}`, as far as this reads it. */
interface PullNow {
  state?: string | null;
  merged_at?: string | null;
  head?: { sha?: string | null } | null;
  base?: { ref?: string | null } | null;
}

/** `GET /compare/{base}...{head}`, as far as this reads it. */
interface Compared {
  status?: string | null;
  ahead_by?: number | null;
  behind_by?: number | null;
}

/** The merges that have not been swept: merged in the last day, oldest first. */
export async function mergesToSweep(db: Db, now: Date): Promise<number[]> {
  const { rows } = await db.query<{ number: number }>(
    "select i.number from console.github_items i " +
      "where i.is_pull and i.merged_at is not null and i.merged_at >= $1 " +
      "and not exists (select 1 from console.included_sweeps s where s.pull = i.number) " +
      `order by i.merged_at, i.number limit ${MERGES_MOST}`,
    [new Date(now.getTime() - SWEEP_WITHIN_HOURS * 3_600_000)],
  );
  return rows.map((row) => row.number);
}

/**
 * The open pull requests that may be on `base`, from the copy: those whose
 * details say that base, and those not read yet, whose base is read from
 * GitHub before anything is compared.
 */
async function openOn(db: Db, base: string, merged: number): Promise<number[]> {
  const { rows } = await db.query<{ number: number }>(
    "select i.number from console.github_items i left join console.github_pulls p on p.number = i.number " +
      "where i.is_pull and i.state = 'open' and i.number <> $2 and (p.base_ref is null or p.base_ref = $1) " +
      "order by i.number desc",
    [base, merged],
  );
  return rows.map((row) => row.number);
}

/** An answer GitHub will give again: asking every pass would only spend the hour's allowance. */
const refusedForGood = (error: unknown) => error instanceof GithubRefused && !error.retryAt && [403, 404, 410, 422].includes(error.status);
const why = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/** Sweeps one merge. Returns the pull requests it closed; throws when the sweep did not finish. */
async function sweep({ db, app, acts, merged, log }: { db: Db; app: GithubApp; acts: Pick<Acts, "closeIncluded">; merged: number; log: (line: string) => void }) {
  const { body: pull } = await app.get<PullNow>(`/pulls/${merged}`);
  const head = pull.head?.sha;
  const base = pull.base?.ref;
  // Not merged after all, or GitHub said too little to compare with: nothing to close, and nothing to ask again.
  if (!pull.merged_at || !head || !base) return [];
  const closed: number[] = [];
  for (const open of await openOn(db, base, merged)) {
    let openHead: string;
    try {
      const { body: now } = await app.get<PullNow>(`/pulls/${open}`);
      // Closed since the copy saw it, or on another base: never compared.
      if (now.state !== "open" || now.base?.ref !== base || !now.head?.sha) continue;
      openHead = now.head.sha;
      const { body: compared } = await app.get<Compared>(`/compare/${openHead}...${head}?per_page=1`);
      if (compared.behind_by !== 0) continue;
      // Nothing of its own beyond its base: the merge included nothing of it.
      const { body: own } = await app.get<Compared>(`/compare/${encodeURIComponent(base)}...${openHead}?per_page=1`);
      if (!own.ahead_by) continue;
    } catch (error) {
      if (!refusedForGood(error)) throw error;
      log(JSON.stringify({ event: "close_included_unreadable", pull: open, merged, reason: why(error) }));
      continue;
    }
    try {
      if (await acts.closeIncluded(open, merged, openHead, base)) closed.push(open);
    } catch (error) {
      if (!refusedForGood(error)) throw error;
      log(JSON.stringify({ event: "close_included_refused", pull: open, merged, reason: why(error) }));
      break;
    }
  }
  return closed;
}

/** One pass: sweeps what `mergesToSweep` names. Returns the pull requests it closed. A merge whose sweep fails is logged and left for the next pass. */
export async function closeIncluded({
  db,
  app,
  acts,
  now = new Date(),
  log = () => {},
}: {
  db: Db;
  app: GithubApp;
  acts: Pick<Acts, "closeIncluded">;
  now?: Date;
  log?: (line: string) => void;
}): Promise<{ merged: number; closed: number[] }[]> {
  const done: { merged: number; closed: number[] }[] = [];
  for (const merged of await mergesToSweep(db, now)) {
    try {
      const closed = await sweep({ db, app, acts, merged, log });
      await db.query("insert into console.included_sweeps (pull, swept_at, closed) values ($1, $2, $3) on conflict (pull) do nothing", [merged, now, closed]);
      if (closed.length) done.push({ merged, closed });
    } catch (error) {
      log(JSON.stringify({ event: "close_included_failed", merged, reason: why(error) }));
    }
  }
  return done;
}
