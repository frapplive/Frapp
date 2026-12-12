/**
 * What the console records of Stitch pull requests' reviews (#7758), at the level starts.ts reads it: who may write to
 * the repository (a review goes only to such an account), the review row a review start writes when it is made, and
 * what its session reads with get_start. The Work page's track and the presses are stitch.ts.
 */

import type { Db } from "./db.js";
import { LANES, skillsFor, STITCH_LOGIN, type Lane } from "./stitch-lanes.js";
import { item } from "./work.js";

/** How long whether a login may write is trusted before it is read from GitHub again. */
export const WRITERS_HOURS = 24;

/** What GitHub's permission answer names that may push, and so comment where Stitch listens. */
const WRITE_PERMISSIONS: ReadonlySet<string> = new Set(["admin", "maintain", "write"]);

/** Whether GitHub's `/collaborators/{login}/permission` answer says the login may write. */
export const mayWrite = (answer: { permission?: unknown; role_name?: unknown } | null | undefined): boolean =>
  WRITE_PERMISSIONS.has(String(answer?.role_name ?? "")) || WRITE_PERMISSIONS.has(String(answer?.permission ?? ""));

/** The logins, lower case, the console last read as allowed to write. Starts.ts `choose` sends a review only to one of them. */
export async function readWriters(db: Db): Promise<Set<string>> {
  const { rows } = await db.query<{ login: string }>("select lower(login) as login from console.repo_writers where may_write");
  return new Set(rows.map((row) => row.login));
}

/**
 * Reads again whether each login may write, for the ones not read within WRITERS_HOURS. A read that fails keeps what was
 * known, so one GitHub hiccup never takes every account away from reviews. Answers how many were read.
 */
export async function refreshWriters(db: Db, logins: readonly string[], read: (login: string) => Promise<boolean>, now: Date, log: (line: string) => void = () => {}): Promise<number> {
  const wanted = [...new Set(logins.map((login) => login.toLowerCase()).filter((login) => /^[a-z0-9-]{1,39}$/.test(login)))];
  if (!wanted.length) return 0;
  const { rows } = await db.query<{ login: string }>("select lower(login) as login from console.repo_writers where lower(login) = any($1::text[]) and read_at >= $2", [
    wanted,
    new Date(now.getTime() - WRITERS_HOURS * 3_600_000),
  ]);
  const fresh = new Set(rows.map((row) => row.login));
  let done = 0;
  for (const login of wanted.filter((one) => !fresh.has(one))) {
    try {
      const may = await read(login);
      await db.query("insert into console.repo_writers (login, may_write, read_at) values ($1, $2, $3) on conflict (login) do update set may_write = excluded.may_write, read_at = excluded.read_at", [login, may, now]);
      done += 1;
    } catch (error) {
      log(JSON.stringify({ event: "repo_writer_not_read", login, reason: error instanceof Error ? error.message : String(error) }));
    }
  }
  return done;
}

/** A Stitch pull request as the console holds it (stitch_pulls). */
export interface StitchPull {
  number: number;
  headSha: string;
  paths: string[];
  lane: Lane;
  deciding: string[];
  groups: string[];
}

const isLane = (value: unknown): value is Lane => (LANES as readonly unknown[]).includes(value);

/** The Stitch rows for these pull requests, by number. */
export async function stitchPulls(db: Db, numbers: readonly number[]): Promise<Map<number, StitchPull>> {
  if (!numbers.length) return new Map();
  const { rows } = await db.query<{ number: number; head_sha: string; paths: string[]; lane: string; deciding: string[]; groups: string[] }>(
    "select number, head_sha, paths, lane, deciding, groups from console.stitch_pulls where number = any($1::int[])",
    [[...numbers]],
  );
  return new Map(
    rows.flatMap((row) =>
      isLane(row.lane) ? [[row.number, { number: row.number, headSha: row.head_sha, paths: row.paths, lane: row.lane, deciding: row.deciding, groups: row.groups }] as const] : [],
    ),
  );
}

/** Writes the review row a review start is recorded on: its pull request's head and lane at the start. Core when the paths were never read. */
export async function recordReview(db: Db, pull: number, start: number, by: string, at: Date): Promise<void> {
  const held = (await stitchPulls(db, [pull])).get(pull);
  await db.query("insert into console.stitch_reviews (pull, start_id, head_sha, lane, by_login, created_at) values ($1, $2, $3, $4, $5, $6)", [
    pull,
    start,
    held?.headSha ?? null,
    held?.lane ?? "core",
    by,
    at,
  ]);
}

/** What a review's session reads with get_start: the pull request, the head it was started for, its lane, the paths that decided it, and the skills to load. */
export async function reviewFacts(db: Db, pull: number, start: number): Promise<{ pull: number; head_sha: string | null; lane: Lane; deciding: string[]; skills: string[] }> {
  const held = (await stitchPulls(db, [pull])).get(pull);
  const { rows } = await db.query<{ head_sha: string | null; lane: string }>("select head_sha, lane from console.stitch_reviews where start_id = $1", [start]);
  const lane = isLane(rows[0]?.lane) ? rows[0].lane : (held?.lane ?? "core");
  return { pull, head_sha: rows[0]?.head_sha ?? held?.headSha ?? null, lane, deciding: held?.deciding ?? [], skills: skillsFor(held?.paths ?? []) };
}

export const VERDICTS = ["clean", "changes"] as const;
export type Verdict = (typeof VERDICTS)[number];

/**
 * The review start this session took with get_start (bound to it alone, as an investigation is: starts.ts `steps`), the
 * newest: what check_in's `verdict` and `filed` are kept on. Null when the session took no review, so check_in refuses
 * them. Not the looser ties a slot is freed by: a person's own chat checked in on the pull request is not its review.
 */
export async function reviewStartOf(db: Db, session: string): Promise<number | null> {
  const { rows } = await db.query<{ id: string | number }>(
    "select s.id from console.agent_starts s where s.kind = 'review' and s.bound_session = $1 order by s.id desc limit 1",
    [session],
  );
  return rows[0] ? Number(rows[0].id) : null;
}

/**
 * Why check_in's `filed` is refused, or null when it may be kept: the issue must be one the copy holds, not a pull
 * request, opened after the review started, on a Core review. Its merge closes the issue (close-on-merge.ts), so an
 * issue older than the review (one a review was talked into naming) is never linked.
 */
export async function filedRefusal(db: Db, start: number, issue: number): Promise<string | null> {
  const { rows } = await db.query<{ is_pull: boolean; opened_after: boolean; lane: string | null }>(
    "select i.is_pull, i.created_at >= s.created_at - interval '1 minute' as opened_after, r.lane from console.github_items i " +
      "join console.agent_starts s on s.id = $1 left join console.stitch_reviews r on r.start_id = s.id where i.number = $2",
    [start, issue],
  );
  const row = rows[0];
  if (!row) return `The console's copy of GitHub has no #${issue} yet. Check in again with "filed" in a minute.`;
  if (row.is_pull) return `#${issue} is a pull request: "filed" is the issue you filed for the work.`;
  if (row.lane !== "core") return '"filed" comes only from a review in the Core lane.';
  if (!row.opened_after) return `#${issue} was opened before this review started: "filed" is the issue this review filed.`;
  return null;
}

/**
 * A review session's verdict (check_in's `verdict`) and the issue it filed for a Core pull request (`filed`), kept on its
 * start's review row. The filed issue is closed by that pull request's merge (close-on-merge.ts), even when Stitch has
 * rewritten the body's "Fixes" line away.
 */
export async function recordVerdict(db: Db, start: number, said: { verdict?: Verdict; filed?: number }, at: Date): Promise<void> {
  await db.query(
    "update console.stitch_reviews set verdict = coalesce($2, verdict), verdict_at = case when $2::text is null then verdict_at else $4::timestamptz end, issue = coalesce($3, issue) where start_id = $1",
    [start, said.verdict ?? null, said.filed ?? null, at],
  );
}

/**
 * Why no review starts on this pull request, as a sentence, or null when one may: it is an open Stitch pull request
 * whose files the console has read, and its lane is not Hold. Read at the press and again when its row reaches the top
 * of the line (queue.ts `noLonger`).
 */
export async function reviewRefusal(db: Db, number: number): Promise<string | null> {
  const found = await item(db, number);
  if (!found?.isPull) return `#${number} is not a pull request the console holds.`;
  if (found.state === "merged" || found.state === "closed") return `#${number} is ${found.state === "merged" ? "merged" : "closed"}.`;
  const { rows } = await db.query<{ author_login: string | null }>("select author_login from console.github_items where number = $1", [number]);
  if (rows[0]?.author_login !== STITCH_LOGIN) return `#${number} was not opened by Stitch: the Review press is only for Stitch's pull requests.`;
  const held = (await stitchPulls(db, [number])).get(number);
  if (!held) return `The console has not read #${number}'s files yet, so its lane is not known. It reads them within a few minutes.`;
  if (held.lane === "hold") return `#${number} is in the Hold lane (${held.groups.join(", ")}): it is never merged from Stitch. Turn it into an issue instead.`;
  return null;
}
