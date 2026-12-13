/**
 * What the copy holds about a pull request beyond GitHub's list of issues:
 * its checks, its review, how much it changes, whether it conflicts with its
 * base, and whether it is in the merge queue (table `console.github_pulls`).
 *
 * `GET /issues` says none of it, so each open pull request costs three
 * requests of its own: the pull request, the check runs on its head commit,
 * and its reviews. The merge queue is one request for all of them: GitHub
 * keeps a branch per queued pull request, named with its number.
 *
 * Most of this changes without moving the pull request's `updated_at`: a
 * check finishing, the base branch moving under it, joining the queue. So
 * "what changed since" cannot keep it current, and the rule for what is read
 * again is here (`due`): what the copy says changed, what was still running,
 * what GitHub had not answered, everything after a merge, and all of it once
 * a day. A delivery from GitHub that names a pull request or a commit reads
 * that one at once.
 *
 * As everywhere in the copy, a delivery is a hint and what is stored is
 * GitHub's answer at the moment of reading.
 */

import type { Db } from "./db.js";
import { GithubRefused, isGone, type GithubApp } from "./github-app.js";
import { laneOf, pinOnly, STITCH_LOGIN } from "./stitch-lanes.js";

/** The most pull requests one pass reads. The rest wait for the next, the longest unread first. */
export const DUE_AT_MOST = 40;
/** The most failed checks named on a pull request. */
const FAILED_NAMES_MOST = 10;
/** A commit's check runs, and a pull request's reviews, are read a hundred at a time, this many times at most. */
const PAGES_MOST = 5;
/** The most pull requests whose read failed that are remembered for the next pass. */
const OWED_AT_MOST = 200;
/** A Stitch pull request's files are read a hundred at a time, this many times at most: GitHub lists no more than 3,000. */
const FILE_PAGES_MOST = 30;

/** `GET /pulls/{n}/files`, as far as it is read. */
export interface GithubPullFile {
  filename?: string | null;
  /** A renamed file's old path: moving a held file out of its folder still touches what it was. */
  previous_filename?: string | null;
  /** Left out when the change is too large for GitHub to show. */
  patch?: string | null;
}

/**
 * What the console keeps of a Stitch pull request's files (#7758): its paths, the workflow files whose change only
 * moves pins, and the lane they put it in (stitch-lanes.ts). `partial` when GitHub listed as many files as the
 * console reads, so some may be missing: the lane is then never below Core.
 */
export function stitchFilesOf(files: readonly (GithubPullFile | null)[], partial: boolean) {
  const paths: string[] = [];
  const pins = new Set<string>();
  for (const file of files) {
    const path = typeof file?.filename === "string" ? file.filename.replaceAll("\u0000", "").slice(0, 500) : null;
    if (!path) continue;
    paths.push(path);
    if (pinOnly(file?.patch)) pins.add(path);
    const before = typeof file?.previous_filename === "string" ? file.previous_filename.replaceAll("\u0000", "").slice(0, 500) : null;
    if (before && before !== path) paths.push(before);
  }
  const of = laneOf(paths, pins);
  const lane = partial && of.lane === "fast" ? "core" : of.lane;
  return { paths, pinOnly: [...pins], lane, deciding: of.deciding.slice(0, 50), groups: of.groups, partial };
}

/** `GET /pulls/{n}`, as far as it is read. */
export interface GithubPull {
  head?: { sha?: string | null; ref?: string | null } | null;
  base?: { ref?: string | null } | null;
  additions?: number | null;
  deletions?: number | null;
  changed_files?: number | null;
  /** Null while GitHub has not worked it out; asking is what starts it. */
  mergeable?: boolean | null;
  mergeable_state?: string | null;
  auto_merge?: unknown;
  updated_at?: string | null;
}

export interface GithubCheckRun {
  /** GitHub's id for this one run: a re-run is a new run with a newer id. */
  id?: number | null;
  name?: string | null;
  /** `completed`, or one of the states before it: queued, in_progress, waiting, requested, pending. */
  status?: string | null;
  conclusion?: string | null;
  started_at?: string | null;
  /** Null while the run has not finished. */
  completed_at?: string | null;
  /** The app that made the check: two apps' checks of the same name are two checks. */
  app?: { id?: number | null } | null;
}

export interface GithubReview {
  user?: { login?: string | null } | null;
  /** APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED or PENDING. */
  state?: string | null;
}

export interface Checks {
  total: number;
  passed: number;
  failed: number;
  running: number;
  failedNames: string[];
}

export type Review = "approved" | "changes_requested" | "none";

/** A moment GitHub gave as text, in milliseconds; null when it gave none that reads as one. */
const momentOf = (text: string | null | undefined): number | null => {
  const at = typeof text === "string" ? Date.parse(text) : Number.NaN;
  return Number.isNaN(at) ? null : at;
};

/**
 * True when run `a` is newer than run `b` of the same check: the later start, then a run still going over a finished
 * one, then the later finish, then the higher id (a re-run's id is always higher).
 */
function newer(a: GithubCheckRun, b: GithubCheckRun): boolean {
  const order = [
    [momentOf(a.started_at), momentOf(b.started_at)],
    [a.completed_at ? 0 : 1, b.completed_at ? 0 : 1],
    [momentOf(a.completed_at), momentOf(b.completed_at)],
    [a.id ?? null, b.id ?? null],
  ] as const;
  for (const [left, right] of order) {
    if (left === right || left === null || right === null) continue;
    return left > right;
  }
  return false;
}

/**
 * The newest run of each check (#7777). GitHub's `filter=latest` keeps the newest run of each name only within one
 * check suite, and every workflow run is a suite of its own: a run cancelled because a newer one of the same workflow
 * replaced it (`cancel-in-progress`) is still listed beside the run that replaced it. GitHub's merge box goes by the
 * newest, and so does this. A run without a name, or with nothing to say when it ran (no start, finish or id), is
 * kept as it is, never folded into another. Runs are grouped by name and app, not by workflow: two workflows with a
 * job of the same name would read as one check, and none on this repository's pull requests do today.
 */
function newestRuns(runs: readonly (GithubCheckRun | null)[]): GithubCheckRun[] {
  const kept: GithubCheckRun[] = [];
  const at = new Map<string, number>();
  for (const run of runs) {
    if (!run) continue;
    const name = run.name?.trim();
    const dated = run.started_at != null || run.completed_at != null || run.id != null;
    if (!name || !dated) {
      kept.push(run);
      continue;
    }
    const key = `${run.app?.id ?? ""}\u0000${name}`;
    const index = at.get(key);
    if (index === undefined) {
      at.set(key, kept.length);
      kept.push(run);
    } else if (newer(run, kept[index] as GithubCheckRun)) kept[index] = run;
  }
  return kept;
}

/**
 * A commit's check runs, counted, each check by its newest run (`newestRuns`). A skipped run is left out altogether:
 * it is a job the workflow decided not to run, and "26 of 30" would read as four missing. Anything finished that is
 * neither a success nor neutral counts as failed, a cancelled or timed-out run included, unless a newer run of the
 * same check replaced it: it did not pass.
 */
export function checksOf(runs: readonly (GithubCheckRun | null)[]): Checks {
  let passed = 0;
  let failed = 0;
  let running = 0;
  const names: string[] = [];
  for (const run of newestRuns(runs)) {
    if (!run) continue;
    if (run.status !== "completed") running += 1;
    else if (run.conclusion === "skipped") continue;
    else if (run.conclusion === "success" || run.conclusion === "neutral") passed += 1;
    else {
      failed += 1;
      names.push(run.name?.trim() || "A check without a name");
    }
  }
  return { total: passed + failed + running, passed, failed, running, failedNames: [...new Set(names)].slice(0, FAILED_NAMES_MOST) };
}

/**
 * Every reviewer's newest verdict, taken together: one asking for changes
 * outweighs any number approving. A comment is not a verdict, and a dismissed
 * review takes its reviewer's verdict away. GitHub lists reviews oldest first.
 */
export function reviewOf(reviews: readonly (GithubReview | null)[]): Review {
  const newest = new Map<string, string>();
  for (const review of reviews) {
    const who = review?.user?.login;
    if (!who) continue;
    if (review.state === "APPROVED" || review.state === "CHANGES_REQUESTED") newest.set(who, review.state);
    else if (review.state === "DISMISSED") newest.delete(who);
  }
  const verdicts = [...newest.values()];
  return verdicts.includes("CHANGES_REQUESTED") ? "changes_requested" : verdicts.includes("APPROVED") ? "approved" : "none";
}

/** The pull requests in the merge queue, from its branches: `refs/heads/gh-readonly-queue/main/pr-6826-<commit>`. */
export function queuedIn(refs: readonly unknown[]): Set<number> {
  const queued = new Set<number>();
  for (const ref of refs) {
    const found = typeof ref === "string" ? /^refs\/heads\/gh-readonly-queue\/.+\/pr-(\d{1,9})-[0-9a-f]{7,64}$/.exec(ref) : null;
    if (found) queued.add(Number(found[1]));
  }
  return queued;
}

/**
 * Which open pull requests are read again now, the longest unread first.
 * `whole` is all three requests; without it only the pull request itself is
 * asked, which is all a moved base branch can have changed.
 *
 * A pull request whose checks are running, or whose checks or review could
 * not be read last time, is asked about more often the more recently it
 * changed: every pass at first, hourly once it has sat for half a day. One whose checks never started is asked about for six hours and then
 * left to the daily read, so an old one without CI costs nothing.
 *
 * GitHub does not say whether a pull request in the merge queue merges
 * cleanly (the queue is merging it), so one there is not asked again for
 * that answer. Leaving the queue without merging changes the pull request,
 * which makes it due in the ordinary way.
 */
const DUE =
  "with open as (" +
  "  select i.number, i.updated_at, p.number as held, p.item_updated_at, p.read_at, p.mergeable_pending, p.in_queue," +
  "    (p.checks_running > 0 or p.checks_total is null or p.review is null or (p.checks_total = 0 and $1::timestamptz - i.updated_at < interval '6 hours'))" +
  "      and extract(epoch from ($1::timestamptz - p.read_at)) >= least(greatest(extract(epoch from ($1::timestamptz - i.updated_at)) / 12, 240), 3600) as unsettled" +
  "  from console.github_items i left join console.github_pulls p on p.number = i.number" +
  "  where i.is_pull and i.state = 'open'" +
  "), flagged as (" +
  "  select number, read_at," +
  "    (held is null or item_updated_at < updated_at or read_at < $1::timestamptz - interval '24 hours' or coalesce(unsettled, false)) as whole," +
  "    coalesce((mergeable_pending and in_queue is not true) or read_at < (select max(merged_at) from console.github_items where is_pull), false) as light" +
  "  from open" +
  ") select number, whole from flagged where whole or light order by read_at asc nulls first, number limit $2";

interface Held {
  item_updated_at: Date | string;
  author_login: string | null;
  /** The head the Stitch row was read at, for a Stitch pull request; null when there is none. */
  stitch_sha: string | null;
  head_sha: string | null;
  head_ref: string | null;
  base_ref: string | null;
  additions: number | null;
  deletions: number | null;
  changed_files: number | null;
  auto_merge: boolean | null;
  mergeable: boolean | null;
  mergeable_state: string | null;
  checks_total: number | null;
  checks_passed: number | null;
  checks_failed: number | null;
  checks_running: number | null;
  failed_checks: string[] | null;
  review: Review | null;
}

export interface PullDetails {
  /**
   * Reads what is due, then the merge queue. Never throws: what went wrong is
   * kept for Health. Returns when GitHub's hourly allowance comes back, when
   * that is what stopped it.
   */
  pass(): Promise<Date | null>;
  /**
   * Reads these pull requests now, by number or by the commit their branch ends at, and the merge queue when `queue`. As
   * `pass` otherwise, and also says which pull requests a page would now draw differently (`changed`, #7776): a check
   * delivery that only confirms what is stored names none, so nothing is announced for it.
   */
  readNamed(numbers: readonly number[], shas: readonly string[], queue: boolean): Promise<{ retryAt: Date | null; changed: number[]; health: boolean }>;
}

/** What one stored row says that a page draws (#7776): the facts `read` compares before and after, so an unchanged read is no news. */
type PullShown = Omit<Held, "item_updated_at" | "author_login" | "stitch_sha">;

/** True when two stored rows would be drawn the same. */
const sameShown = (a: PullShown, b: PullShown): boolean =>
  a.head_sha === b.head_sha &&
  a.head_ref === b.head_ref &&
  a.base_ref === b.base_ref &&
  a.additions === b.additions &&
  a.deletions === b.deletions &&
  a.changed_files === b.changed_files &&
  a.auto_merge === b.auto_merge &&
  a.mergeable === b.mergeable &&
  a.mergeable_state === b.mergeable_state &&
  a.checks_total === b.checks_total &&
  a.checks_passed === b.checks_passed &&
  a.checks_failed === b.checks_failed &&
  a.checks_running === b.checks_running &&
  JSON.stringify(a.failed_checks ?? []) === JSON.stringify(b.failed_checks ?? []) &&
  a.review === b.review;

export function createPullDetails({ db, app, now, log }: { db: Db; app: GithubApp; now: () => Date; log: (line: string) => void }): PullDetails {
  /** Pull requests a delivery named whose read failed; the next pass reads them first. */
  const owed = new Set<number>();

  /**
   * One read GitHub refused, in words for Health, so the rest can carry on:
   * a permission the App was not given answers 403 for checks and leaves the
   * pull request itself readable. A spent hourly allowance, and anything that
   * is not GitHub's refusal, stops the pass instead.
   */
  const refusal = (error: unknown): string => {
    if (!(error instanceof GithubRefused) || error.retryAt) throw error;
    return error.message;
  };

  const readChecks = async (sha: string): Promise<Checks> => {
    const runs: (GithubCheckRun | null)[] = [];
    for (let page = 1; page <= PAGES_MOST; page += 1) {
      // GitHub's default (`filter=latest`) is the newest run of each name within one check suite only; `checksOf`
      // keeps the newest across suites.
      const { body } = await app.get<{ check_runs?: unknown }>(`/commits/${sha}/check-runs?per_page=100&page=${page}`);
      const got = Array.isArray(body?.check_runs) ? (body.check_runs as (GithubCheckRun | null)[]) : [];
      runs.push(...got);
      if (got.length < 100) break;
    }
    return checksOf(runs);
  };

  /**
   * A Stitch pull request's files, read only when its head moved since they were last read (#7758): every other pull
   * request costs no extra read. Stored with the lane they put it in.
   */
  const readStitch = async (number: number, sha: string): Promise<void> => {
    const files: (GithubPullFile | null)[] = [];
    let partial = false;
    for (let page = 1; page <= FILE_PAGES_MOST; page += 1) {
      const { body } = await app.get<unknown>(`/pulls/${number}/files?per_page=100&page=${page}`);
      const got = Array.isArray(body) ? (body as (GithubPullFile | null)[]) : [];
      files.push(...got);
      if (got.length < 100) break;
      if (page === FILE_PAGES_MOST) partial = true;
    }
    const kept = stitchFilesOf(files, partial);
    await db.query(
      "insert into console.stitch_pulls (number, head_sha, paths, pin_only, lane, deciding, groups, partial, read_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) " +
        "on conflict (number) do update set head_sha = excluded.head_sha, paths = excluded.paths, pin_only = excluded.pin_only, lane = excluded.lane, " +
        "deciding = excluded.deciding, groups = excluded.groups, partial = excluded.partial, read_at = excluded.read_at",
      [number, sha, kept.paths, kept.pinOnly, kept.lane, kept.deciding, kept.groups, kept.partial, now()],
    );
  };

  /** Its reviews, oldest first as GitHub lists them, so the newest verdict of each reviewer is read last. */
  const readReviews = async (number: number): Promise<Review> => {
    const reviews: (GithubReview | null)[] = [];
    for (let page = 1; page <= PAGES_MOST; page += 1) {
      const { body } = await app.get<unknown>(`/pulls/${number}/reviews?per_page=100&page=${page}`);
      const got = Array.isArray(body) ? (body as (GithubReview | null)[]) : [];
      reviews.push(...got);
      if (got.length < 100) break;
    }
    return reviewOf(reviews);
  };

  /**
   * Reads one open pull request and stores the answer. Returns what GitHub
   * refused of it, if anything, and whether what a page draws of it changed.
   * A pull request the copy does not hold as open, or that GitHub no longer
   * has, is left alone.
   */
  const readShown = async (number: number, light = false): Promise<{ trouble: string | null; changed: boolean }> => {
    const { rows } = await db.query<Held>(
      "select i.updated_at as item_updated_at, i.author_login, (select s.head_sha from console.stitch_pulls s where s.number = i.number) as stitch_sha, p.head_sha, p.head_ref, p.base_ref, p.additions, p.deletions, p.changed_files, p.auto_merge, p.mergeable, p.mergeable_state, p.checks_total, p.checks_passed, p.checks_failed, p.checks_running, p.failed_checks, p.review " +
        "from console.github_items i left join console.github_pulls p on p.number = i.number where i.number = $1 and i.is_pull and i.state = 'open'",
      [number],
    );
    const held = rows[0];
    if (!held) return { trouble: null, changed: false };
    let pull: GithubPull;
    try {
      pull = (await app.get<GithubPull>(`/pulls/${number}`)).body;
    } catch (error) {
      // Gone from this repository. Its row in the copy is the item's own reading to drop.
      if (isGone(error)) return { trouble: null, changed: false };
      throw error;
    }
    const sha = pull?.head?.sha;
    if (typeof sha !== "string" || !/^[0-9a-f]{7,64}$/.test(sha)) throw new Error(`GitHub sent pull request #${number} without the commit its branch ends at.`);
    const sameHead = held.head_sha === sha;

    let trouble: string | null = null;
    let checks: Checks | null =
      held.checks_total === null
        ? null
        : { total: held.checks_total, passed: held.checks_passed ?? 0, failed: held.checks_failed ?? 0, running: held.checks_running ?? 0, failedNames: held.failed_checks ?? [] };
    let review = held.review;
    // A new head has new checks, whatever was asked for. A read that fails keeps what was held for the same
    // commit, so one GitHub hiccup does not turn a failed check into nothing; a new commit's checks are not known.
    if (!sameHead) checks = null;
    if (!light || !sameHead) {
      try {
        checks = await readChecks(sha);
      } catch (error) {
        trouble = `Checks were not read: ${refusal(error)}`;
      }
      try {
        review = await readReviews(number);
      } catch (error) {
        trouble ??= `Reviews were not read: ${refusal(error)}`;
      }
    }
    // A Stitch lane stored now is news to the page that shows it, whatever else moved.
    let laneRead = false;
    if (held.author_login === STITCH_LOGIN && held.stitch_sha !== sha) {
      try {
        await readStitch(number, sha);
        laneRead = true;
      } catch (error) {
        trouble ??= `Stitch files were not read: ${refusal(error)}`;
      }
    }

    // GitHub works out whether a pull request merges cleanly only once asked, and answers null until it has.
    // The answer before stands meanwhile when the head is the same, so a merge elsewhere does not blank every row.
    const answered = typeof pull.mergeable === "boolean";
    const mergeable = answered ? pull.mergeable : sameHead ? held.mergeable : null;
    const state = answered ? (pull.mergeable_state ?? "unknown") : sameHead ? (held.mergeable_state ?? "unknown") : "unknown";
    const itemAt = new Date(held.item_updated_at);
    const pullAt = new Date(pull.updated_at ?? Number.NaN);
    const natural = (value: number | null | undefined) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0);
    const failedNames = (checks?.failedNames ?? []).map((name) => name.replaceAll("\u0000", "").slice(0, 120));
    const shown: PullShown = {
      head_sha: sha,
      head_ref: typeof pull.head?.ref === "string" ? pull.head.ref.slice(0, 255) : null,
      base_ref: typeof pull.base?.ref === "string" ? pull.base.ref.slice(0, 255) : null,
      additions: natural(pull.additions),
      deletions: natural(pull.deletions),
      changed_files: natural(pull.changed_files),
      auto_merge: pull.auto_merge != null,
      mergeable: mergeable ?? null,
      mergeable_state: state.slice(0, 40),
      checks_total: checks?.total ?? null,
      checks_passed: checks?.passed ?? null,
      checks_failed: checks?.failed ?? null,
      checks_running: checks?.running ?? null,
      failed_checks: failedNames,
      review,
    };
    // A row that was never stored has its head null, so its first read is always news.
    const changed = laneRead || !sameShown(held, shown);

    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable, mergeable_state, mergeable_pending, auto_merge, " +
        "checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, item_updated_at, read_at, head_seen_at) " +
        "select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17, $18, $19, $19 " +
        // The item can go while GitHub is being asked.
        "where exists (select 1 from console.github_items where number = $1) " +
        // When the head moved, the copy saw a push now (presses.ts reads it as a fix's "Pushed at"); the same head keeps the time it was first seen.
        "on conflict (number) do update set head_seen_at = case when console.github_pulls.head_sha is distinct from excluded.head_sha then excluded.read_at else console.github_pulls.head_seen_at end, " +
        "head_sha = excluded.head_sha, head_ref = excluded.head_ref, base_ref = excluded.base_ref, additions = excluded.additions, " +
        "deletions = excluded.deletions, changed_files = excluded.changed_files, mergeable = excluded.mergeable, mergeable_state = excluded.mergeable_state, " +
        "mergeable_pending = excluded.mergeable_pending, auto_merge = excluded.auto_merge, checks_total = excluded.checks_total, checks_passed = excluded.checks_passed, " +
        "checks_failed = excluded.checks_failed, checks_running = excluded.checks_running, failed_checks = excluded.failed_checks, review = excluded.review, " +
        "item_updated_at = excluded.item_updated_at, read_at = excluded.read_at",
      [
        number,
        sha,
        shown.head_ref,
        shown.base_ref,
        shown.additions,
        shown.deletions,
        shown.changed_files,
        mergeable,
        shown.mergeable_state,
        !answered,
        shown.auto_merge,
        shown.checks_total,
        shown.checks_passed,
        shown.checks_failed,
        shown.checks_running,
        JSON.stringify(failedNames),
        review,
        !Number.isNaN(pullAt.getTime()) && pullAt > itemAt ? pullAt : itemAt,
        now(),
      ],
    );
    return { trouble, changed };
  };
  const read = async (number: number, light = false): Promise<string | null> => (await readShown(number, light)).trouble;

  /**
   * One request for the whole queue. When it is refused nothing is known, and every row says so by holding null.
   * `moved` hears the pull requests whose place in the queue changed (#7776).
   */
  const readQueue = async (moved: (numbers: readonly number[]) => void = () => {}): Promise<string | null> => {
    let refs: unknown;
    try {
      refs = (await app.get<unknown>("/git/matching-refs/heads/gh-readonly-queue?per_page=100")).body;
    } catch (error) {
      const words = `The merge queue was not read: ${refusal(error)}`;
      const { rows } = await db.query<{ number: number }>("update console.github_pulls set in_queue = null where in_queue is not null returning number");
      moved(rows.map((row) => row.number));
      return words;
    }
    if (!Array.isArray(refs)) throw new Error("GitHub's list of merge queue branches was not a list.");
    const queued = [...queuedIn(refs.map((ref) => (ref as { ref?: unknown } | null)?.ref))];
    const { rows } = await db.query<{ number: number }>(
      "update console.github_pulls set in_queue = (number = any($1::int[])) where in_queue is distinct from (number = any($1::int[])) returning number",
      [queued],
    );
    moved(rows.map((row) => row.number));
    return null;
  };

  /**
   * Reads one, and keeps a failure to that one: a spent hourly allowance stops
   * the pass, anything else (GitHub failing on one pull request, a timeout) is
   * that pull request's trouble, and the rest are read. It stays due, so the
   * next pass asks again.
   */
  const readOne = async (number: number, light = false): Promise<string | null> => {
    try {
      return await read(number, light);
    } catch (error) {
      if (error instanceof GithubRefused && error.retryAt) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      log(JSON.stringify({ event: "github_pull_not_read", number, reason }));
      return `Pull request #${number} was not read: ${reason}`;
    }
  };

  /** Runs `work`, and writes how it went where Health reads it. */
  // What Health's "Pull request details" line said after the last read, so a read that changes it is told (#7776).
  let lastSaid: string | null = null;
  const said = (words: string | null) => {
    lastSaid = words;
  };
  const recorded = async (what: string, work: () => Promise<string | null>): Promise<Date | null> => {
    try {
      const trouble = await work();
      said(trouble?.slice(0, 500) ?? null);
      await db.query(
        "update console.github_sync set pulls_read_at = $1::timestamptz, pulls_error = $2::text, pulls_error_at = case when $2::text is null then null else $1::timestamptz end",
        [now(), trouble?.slice(0, 500) ?? null],
      );
      return null;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log(JSON.stringify({ event: "github_pulls_failed", what, reason }));
      said(`${what}: ${reason}`.slice(0, 500));
      await db.query("update console.github_sync set pulls_error = $1, pulls_error_at = $2", [`${what}: ${reason}`.slice(0, 500), now()]).catch(() => {});
      return error instanceof GithubRefused ? error.retryAt : null;
    }
  };

  return {
    pass: () =>
      recorded("Reading pull request details", async () => {
        let trouble: string | null = null;
        for (const number of [...owed]) {
          trouble = (await readOne(number)) ?? trouble;
          owed.delete(number);
        }
        const { rows } = await db.query<{ number: number; whole: boolean }>(DUE, [now(), DUE_AT_MOST]);
        for (const row of rows) trouble = (await readOne(row.number, !row.whole)) ?? trouble;
        // Asking is what makes GitHub work out whether one merges cleanly, and it usually has within seconds:
        // the ones it had not answered are asked once more before the pass ends.
        const { rows: pending } = await db.query<{ number: number }>(
          "select p.number from console.github_pulls p join console.github_items i on i.number = p.number " +
            "where p.mergeable_pending and p.in_queue is not true and i.state = 'open' and p.number = any($1::int[]) order by p.number",
          [rows.map((row) => row.number)],
        );
        for (const row of pending) trouble = (await readOne(row.number, true)) ?? trouble;
        return (await readQueue()) ?? trouble;
      }),
    readNamed: async (numbers, shas, queue) => {
      const changed = new Set<number>();
      const saidBefore = lastSaid;
      const retryAt = await recorded("Reading a pull request after a delivery", async () => {
        const named = new Set(numbers);
        if (shas.length > 0) {
          const { rows } = await db.query<{ number: number }>("select number from console.github_pulls where head_sha = any($1::text[])", [shas]);
          for (const row of rows) named.add(row.number);
        }
        let trouble: string | null = null;
        const left = new Set(named);
        const owe = (number: number) => {
          if (owed.size < OWED_AT_MOST) owed.add(number);
        };
        try {
          for (const number of named) {
            try {
              const answer = await readShown(number);
              trouble = answer.trouble ?? trouble;
              if (answer.changed) changed.add(number);
            } catch (error) {
              // One that fails is owed to the next pass and the rest are read; a spent allowance owes them all.
              if (error instanceof GithubRefused && error.retryAt) throw error;
              owe(number);
              const reason = error instanceof Error ? error.message : String(error);
              log(JSON.stringify({ event: "github_pull_not_read", number, reason }));
              trouble = `Pull request #${number} was not read: ${reason}`;
            }
            left.delete(number);
          }
        } catch (error) {
          for (const number of left) owe(number);
          throw error;
        }
        return (queue ? await readQueue((moved) => moved.forEach((number) => changed.add(number))) : null) ?? trouble;
      });
      const health = lastSaid !== saidBefore;
      return { retryAt, changed: [...changed].sort((a, b) => a - b), health };
    },
  };
}
