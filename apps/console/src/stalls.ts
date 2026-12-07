/**
 * A claimed issue nobody is working on any more (#6884). An agent that gets
 * stuck, or a session that simply ends, leaves its issue in progress, and
 * every other agent takes it as being done. So the console looks once an
 * hour, flags what has gone quiet, and later gives it back.
 *
 * - **Claimed:** open, in progress or in review, with an agent on it (a
 *   session checked in on it, or one was started for it) or a `claimed:`
 *   label. An incident, a parked issue and one done by hand are never
 *   claimed in this sense: they belong to a person.
 * - **Activity:** a call from any session on the issue, an agent started
 *   for it, a change to the issue, a change to a pull request for it (a push
 *   changes its pull request), and, read from GitHub only for a candidate
 *   already past the flag time, the newest commit on a branch its sessions
 *   named.
 * - **Waiting on a person is never stalled:** a pull request for it that is
 *   ready to merge, in the merge queue or set to merge by itself; a plan
 *   that waits for a yes; a decision card that waits for an answer; the
 *   newest session blocked; or the newest session waiting for review with a
 *   pull request open. Each says who it waits on instead (agent-state.ts).
 * - **Out of usage is never stalled either (#7173):** a claim whose last
 *   account is at its usage limit, with a reset time still ahead
 *   (`console.account_limits`, usage.ts), waits on that reset. Nothing can
 *   happen on it until then, so it is not flagged and not released, and the
 *   moment the limit lifts counts as its last activity: the flag time starts
 *   from when the account came back. A limit with no reset time changes
 *   nothing, as for a start (starts.ts `isLimited`). The limit has to be
 *   what stopped this claim (`limitHolds`): its agent made no call after
 *   the limit was said, and, for a limit an agent reported, it was reported
 *   by this claim's own agent or within the flag time of its last call. So
 *   a limit the account reaches later on other work, or a stale mark that
 *   is cleared, never revives a claim that was already abandoned.
 * - **Stalled:** claimed, not waiting, and no activity for the flag time
 *   (`stall_flag_hours`, settings.ts). It shows on the Stuck page
 *   (`/inbox/stalls`, `stuckRows`), which the Roadmap's Stuck tile and chips
 *   count and lead to, on the issue, and in `list_board` and `get_issue`.
 * - **Released:** still stalled at the release time (`stall_release_hours`).
 *   The act (github-act.ts `release`) takes its state and `claimed:` labels
 *   off and leaves one comment naming the branch and pull request to pick
 *   up from. It never closes a pull request or deletes a branch. An issue
 *   that was already quiet when the rule arrived (`stall_rule_since`) is
 *   flagged only, for the rule's first `GRACE_DAYS`.
 *
 * The Agents page's "Stuck" group reads the same flag time (agent-state.ts),
 * so a session and its issue are never called quiet by two numbers.
 */

import { clock } from "./day.js";
import type { Db } from "./db.js";
import { CONSOLE_ACTOR, type Acts, type Asker } from "./github-act.js";
import { noteRuleArrived, stallSettings, type StallSettings } from "./settings.js";
import { once } from "./timing.js";
import { isByHand, pullsFor, readinessOf, type PullAt } from "./work.js";

/** How long after the rule arrives an issue that was already quiet is flagged only. */
export const GRACE_DAYS = 7;
/** How long a released issue's row is kept, so `get_issue` can say when it was released. */
const RELEASED_KEPT_DAYS = 30;
/** The most issues one pass releases: a backlog of stale claims clears over a few hours, not in one burst of writes. */
const RELEASE_MOST = 10;

const HOUR = 3_600_000;
/** How long after a limit was said an agent's call still counts as before it: the check-in that reports a limit lands a moment after the mark. */
const LIMIT_GRACE_MINUTES = 10;

/** An account's usage limit, as the stall rule reads it. */
interface Limit {
  hitAt: Date;
  until: Date;
  byAgent: boolean;
}

/**
 * Whether a limit is what stopped a claim: its agent made no call after the
 * limit was said, and a limit an agent reported was this claim's agent's own
 * (it checked in `limit_hit`) or came within the flag time of its last call.
 * A person's mark needs no such window: they are saying the account is out.
 */
const limitHolds = (limit: Limit, agentAt: Date | null, saidIt: boolean, settings: StallSettings) =>
  agentAt !== null &&
  agentAt.getTime() <= limit.hitAt.getTime() + LIMIT_GRACE_MINUTES * 60_000 &&
  (!limit.byAgent || saidIt || limit.hitAt.getTime() <= agentAt.getTime() + settings.flagHours * HOUR);

/** One claimed issue, with what the rule reads of it. */
export interface StallCandidate {
  number: number;
  title: string;
  /** An agent is on it, or a `claimed:` label holds it. */
  claimed: boolean;
  /** An incident, parked, or done by hand: never stalled. */
  excluded: boolean;
  /** What it waits on a person for, in a few words; null when it waits on nobody. */
  waitsOn: string | null;
  /** When its last account's usage comes back, when that reset is the one thing it waits on; null otherwise. */
  usageUntil: Date | null;
  lastActivityAt: Date;
  /** The Claude account behind the newest call or start, when one is known. */
  lastBy: string | null;
  lastGithubId: number | null;
  /** The newest branch a session on it named. */
  branches: string[];
  pull: number | null;
}

export type StallVerdict = { kind: "none" } | { kind: "flag" | "release"; since: Date };

/**
 * The rule, on one issue: nothing, flagged since when, or due for release.
 * Flagged at the flag time and released at the release time, both counted
 * from its last activity; one already stalled (quiet past the flag time)
 * when the rule arrived is not released until the rule's first `GRACE_DAYS`
 * are over.
 */
export function stallVerdict(candidate: Pick<StallCandidate, "claimed" | "excluded" | "waitsOn" | "lastActivityAt">, settings: StallSettings, now: Date): StallVerdict {
  if (!candidate.claimed || candidate.excluded || candidate.waitsOn !== null) return { kind: "none" };
  const since = new Date(candidate.lastActivityAt.getTime() + settings.flagHours * HOUR);
  if (now.getTime() < since.getTime()) return { kind: "none" };
  return { kind: now.getTime() >= releaseAtOf(candidate.lastActivityAt, settings).getTime() ? "release" : "flag", since };
}

/**
 * When a claim quiet since `lastActivityAt` is due for release: the release
 * time after its last activity, or, for one already stalled when the rule
 * arrived, not before the rule's first `GRACE_DAYS` are over. The one place
 * this is worked out, so a page saying when and the pass doing it agree.
 */
export function releaseAtOf(lastActivityAt: Date, settings: StallSettings): Date {
  const last = lastActivityAt.getTime();
  // Already stalled when the rule arrived: only flagged, for the rule's first week.
  const graceOver = last + settings.flagHours * HOUR <= settings.ruleSince.getTime() ? settings.ruleSince.getTime() + GRACE_DAYS * 24 * HOUR : 0;
  return new Date(Math.max(last + settings.releaseHours * HOUR, graceOver));
}

interface Label {
  name: string;
}

const isOpen = (pull: PullAt) => pull.state === "open" || pull.state === "draft";
const latest = (...dates: (Date | null | undefined)[]) => new Date(Math.max(...dates.map((date) => date?.getTime() ?? 0)));

/**
 * Every claimed issue, read from the console's own tables in a few queries
 * however many there are. Branch commits are not read here (`withPushes`).
 * `now` decides only whether an account's usage limit is still ahead.
 */
export async function stallCandidates(db: Db, now: Date = new Date()): Promise<StallCandidate[]> {
  const { rows: issues } = await db.query<{ number: number; title: string; labels: Label[]; updated_at: Date | string }>(
    "select number, title, labels, updated_at from console.github_items where not is_pull and state = 'open' " +
      "and (labels @> '[{\"name\": \"in-progress\"}]'::jsonb or labels @> '[{\"name\": \"in-review\"}]'::jsonb)",
  );
  if (issues.length === 0) return [];
  const numbers = issues.map((issue) => issue.number);
  const [sessions, starts, plans, cards, limits, settings] = await Promise.all([
    db.query<{ working_on: number; last_seen_at: Date | string; state: string | null; branch: string | null; label: string; github_id: string | number }>(
      "select s.working_on, s.last_seen_at, s.state, s.branch, c.label, c.github_id from console.agent_sessions s " +
        "join console.agent_connections c on c.id = s.connection_id where s.working_on = any($1::int[]) order by s.last_seen_at desc",
      [numbers],
    ),
    db.query<{ issue: number; created_at: Date | string; account_label: string; account_github_id: string | number }>(
      "select issue, created_at, account_label, account_github_id from console.agent_starts where issue = any($1::int[]) and outcome <> 'failed' order by created_at desc",
      [numbers],
    ),
    db.query<{ issue: number; id: string | number }>("select issue, id from console.agent_plans where issue = any($1::int[]) and state = 'waiting'", [numbers]),
    db.query<{ issue: number }>("select distinct issue from console.agent_cards where issue = any($1::int[]) and state = 'open'", [numbers]),
    // A limit with no reset time holds nothing (starts.ts `isLimited`).
    db.query<{ github_id: string | number; label: string; hit_at: Date | string; until: Date | string; by_agent: boolean }>(
      "select github_id, label, hit_at, until, by_agent from console.account_limits where until is not null",
    ),
    stallSettings(db),
  ]);
  const limitOf = new Map(limits.rows.map((row): [string, Limit] => [`${Number(row.github_id)}:${row.label}`, { hitAt: new Date(row.hit_at), until: new Date(row.until), byAgent: row.by_agent }]));
  const branches = [...new Set(sessions.rows.flatMap((row) => (row.branch ? [row.branch] : [])))];
  const pulls = await pullsFor(db, { issues: numbers, branches });
  const pullChanged = new Map<number, Date>();
  if (pulls.length) {
    const { rows } = await db.query<{ number: number; updated_at: Date | string }>("select number, updated_at from console.github_items where number = any($1::int[])", [pulls.map((pull) => pull.number)]);
    for (const row of rows) pullChanged.set(row.number, new Date(row.updated_at));
  }

  return issues.map((issue) => {
    const names = issue.labels.map((label) => label.name);
    const own = sessions.rows.filter((row) => row.working_on === issue.number);
    const started = starts.rows.filter((row) => row.issue === issue.number);
    const branchesOf = [...new Set(own.flatMap((row) => (row.branch ? [row.branch] : [])))];
    const its = pulls.filter((pull) => pull.closes.includes(issue.number) || (pull.headRef !== null && branchesOf.includes(pull.headRef)));
    const open = its.filter(isOpen);
    const newest = own[0];
    const newestStart = started[0];

    const merging = open.find((pull) => pull.state === "open" && (["ready", "queued"].includes(readinessOf(pull.facts).state) || pull.facts?.autoMerge === true));
    const plan = plans.rows.find((row) => row.issue === issue.number);
    const waitsOnPerson = merging
      ? `the owner's merge of #${merging.number}`
      : plan
        ? `plan ${Number(plan.id)}, which waits for a yes`
        : cards.rows.some((row) => row.issue === issue.number)
          ? "a decision card that waits for an answer"
          : newest?.state === "blocked"
            ? "a person: its agent is blocked"
            : newest?.state === "waiting_for_review" && open.length > 0
              ? `review of #${open[0]?.number ?? 0}`
              : null;

    const seenAt = newest ? new Date(newest.last_seen_at) : null;
    const startedAt = newestStart ? new Date(newestStart.created_at) : null;
    // Whose activity was newest, between a session's call and a start.
    const by = seenAt && (!startedAt || seenAt >= startedAt) ? newest : null;
    const lastBy = by ? by.label : (newestStart?.account_label ?? null);
    const lastGithubId = by ? Number(by.github_id) : newestStart ? Number(newestStart.account_github_id) : null;
    const said = lastBy !== null && lastGithubId !== null ? (limitOf.get(`${lastGithubId}:${lastBy}`) ?? null) : null;
    const agentAt = seenAt || startedAt ? latest(seenAt, startedAt) : null;
    const limit = said && limitHolds(said, agentAt, by?.state === "limit_hit", settings) ? said.until : null;
    // Still ahead: the claim waits on the reset. Passed: the account came back then, which is the claim's newest activity.
    const usageUntil = limit && limit.getTime() > now.getTime() && waitsOnPerson === null ? limit : null;
    const cameBack = limit && limit.getTime() <= now.getTime() ? limit : null;
    return {
      number: issue.number,
      title: issue.title,
      claimed: own.length > 0 || started.length > 0 || names.some((name) => name.startsWith("claimed:")),
      excluded: names.includes("incident") || names.includes("parked") || isByHand(issue.title, names),
      waitsOn: waitsOnPerson ?? (usageUntil ? `${lastBy}'s usage, back ${clock(usageUntil)}` : null),
      usageUntil,
      lastActivityAt: latest(new Date(issue.updated_at), seenAt, startedAt, cameBack, ...its.map((pull) => pullChanged.get(pull.number))),
      lastBy,
      lastGithubId,
      branches: branchesOf,
      // Only an open one is named: a closed attempt is nothing to pick up from.
      pull: open[0]?.number ?? null,
    };
  });
}

/** When the newest commit on a branch was made, or null when it cannot be read (gone, or GitHub did not answer). */
export type PushedAt = (branch: string) => Promise<Date | null>;

/**
 * A push to a branch with no pull request changes nothing the copy holds,
 * so for a candidate already past the flag time its branches are read from
 * GitHub, and a newer commit counts as activity. Only those: the rest are
 * not stalled whatever their branch says.
 */
export async function withPushes(candidates: readonly StallCandidate[], settings: StallSettings, now: Date, pushedAt: PushedAt | null): Promise<StallCandidate[]> {
  if (!pushedAt) return [...candidates];
  return Promise.all(
    candidates.map(async (candidate) => {
      if (stallVerdict(candidate, settings, now).kind === "none" || candidate.branches.length === 0) return candidate;
      const pushes = await Promise.all(candidate.branches.map((branch) => pushedAt(branch).catch(() => null)));
      return { ...candidate, lastActivityAt: latest(candidate.lastActivityAt, ...pushes) };
    }),
  );
}

/** A stalled issue as the console holds it. */
export interface Stall {
  number: number;
  title: string | null;
  flaggedAt: Date;
  /** When it became stalled: its last activity plus the flag time. */
  stalledSince: Date;
  /** When the hourly pass releases it if nothing happens on it first (`releaseAtOf`). */
  releaseAt: Date;
  releasedAt: Date | null;
  lastActivityAt: Date;
  lastBy: string | null;
  lastGithubId: number | null;
  branch: string | null;
  pull: number | null;
}

interface StallRecord {
  number: number;
  title: string | null;
  flagged_at: Date | string;
  released_at: Date | string | null;
  last_activity_at: Date | string;
  last_by: string | null;
  last_github_id: string | number | null;
  branch: string | null;
  pull: number | null;
}

const toStall = (row: StallRecord, settings: StallSettings): Stall => ({
  number: row.number,
  title: row.title,
  flaggedAt: new Date(row.flagged_at),
  stalledSince: new Date(new Date(row.last_activity_at).getTime() + settings.flagHours * HOUR),
  releaseAt: releaseAtOf(new Date(row.last_activity_at), settings),
  releasedAt: row.released_at === null ? null : new Date(row.released_at),
  lastActivityAt: new Date(row.last_activity_at),
  lastBy: row.last_by,
  lastGithubId: row.last_github_id === null ? null : Number(row.last_github_id),
  branch: row.branch,
  pull: row.pull,
});

/** A release is said only until the issue is taken up again: then it is somebody's work, not one to pick up. */
const NOT_HELD_AGAIN =
  "and not (i.number is not null and i.state = 'open' and (i.labels @> '[{\"name\": \"in-progress\"}]'::jsonb or i.labels @> '[{\"name\": \"in-review\"}]'::jsonb))";

const STALL_COLUMNS = "s.number, i.title, s.flagged_at, s.released_at, s.last_activity_at, s.last_by, s.last_github_id, s.branch, s.pull";

/**
 * The issues flagged as stalled now, longest quiet first. A flag the hourly
 * pass has not yet taken back is left out here as soon as what it rested on
 * is no longer true: the issue left progress or review, a session on it
 * has called since, or its last account has a usage limit that stopped it
 * and ends after the activity the flag rests on (still ahead, so it waits
 * on the reset; or just lifted, which is newer activity). The limit's part
 * is `limitHolds` as nearly as one query says it; the hourly pass is the
 * exact rule, and this only keeps a page right until that pass runs. This
 * set is what "Stuck" means on the Roadmap and the Stuck page (#7173); the
 * Agents page's "Stuck" group is a rule of its own (agent-state.ts).
 */
export async function stalledNow(db: Db, settings?: StallSettings): Promise<Stall[]> {
  const read = settings ?? (await stallSettings(db));
  const { rows } = await db.query<StallRecord>(
    `select ${STALL_COLUMNS} from console.stalls s join console.github_items i on i.number = s.number ` +
      "where s.released_at is null and not i.is_pull and i.state = 'open' " +
      "and (i.labels @> '[{\"name\": \"in-progress\"}]'::jsonb or i.labels @> '[{\"name\": \"in-review\"}]'::jsonb) " +
      "and not exists (select 1 from console.agent_sessions a where a.working_on = s.number and a.last_seen_at > s.last_activity_at) " +
      "and not exists (select 1 from console.account_limits l where l.github_id = s.last_github_id and l.label = s.last_by and l.until > s.last_activity_at " +
      "and (not l.by_agent or l.hit_at <= s.last_activity_at + $1::float8 * interval '1 hour') " +
      `and not exists (select 1 from console.agent_sessions b where b.working_on = s.number and b.last_seen_at > l.hit_at + interval '${LIMIT_GRACE_MINUTES} minutes')) ` +
      "order by s.last_activity_at",
    [read.flagHours],
  );
  return rows.map((row) => toStall(row, read));
}

/** Every issue under an epic at any depth, by number. `union` drops a row met twice, so a loop in a copy read mid-move ends. */
export async function underEpic(db: Db, epic: number): Promise<Set<number>> {
  const { rows } = await db.query<{ number: number }>(
    "with recursive under as (select number from console.github_items where parent_number = $1 and not is_pull " +
      "union select i.number from console.github_items i join under u on i.parent_number = u.number where not i.is_pull) select number from under",
    [epic],
  );
  return new Set(rows.map((row) => row.number));
}

/** A stalled claim as the Stuck page lists it: the stall, and the last thing its agent said. */
export interface StuckRow extends Stall {
  /** The newest session's check-in note; null when it gave none. */
  said: string | null;
  /** The word that session last checked in with. */
  state: string | null;
}

/**
 * The Stuck page's rows (#7173): `stalledNow`, each with what its newest
 * session last said, cut to the issues in `under` (`underEpic`) when a set
 * is given. With none it is every row of `stalledNow`, so the Roadmap
 * tile's number, which is that set's size, is this list's length.
 */
export async function stuckRows(db: Db, under: ReadonlySet<number> | null = null): Promise<StuckRow[]> {
  // The sidebar reads the same stalls in the same request (timing.ts).
  const stalls = await once("stalledNow", () => stalledNow(db));
  const shown = under ? stalls.filter((stall) => under.has(stall.number)) : stalls;
  if (shown.length === 0) return [];
  const { rows } = await db.query<{ working_on: number; note: string | null; state: string | null }>(
    "select distinct on (working_on) working_on, note, state from console.agent_sessions where working_on = any($1::int[]) order by working_on, last_seen_at desc",
    [shown.map((stall) => stall.number)],
  );
  const last = new Map(rows.map((row) => [row.working_on, row]));
  return shown.map((stall) => ({ ...stall, said: last.get(stall.number)?.note ?? null, state: last.get(stall.number)?.state ?? null }));
}

/** A claim held by an account that is out of usage: not stuck, and nothing to press until the reset. */
export interface OutOfUsage {
  number: number;
  title: string;
  account: string;
  until: Date;
  pull: number | null;
}

/** The claims that wait only on their account's usage coming back, soonest back first, cut to the issues in `under` when a set is given. */
export async function outOfUsageNow(db: Db, now: Date, under: ReadonlySet<number> | null = null): Promise<OutOfUsage[]> {
  const candidates = await stallCandidates(db, now);
  return candidates
    .flatMap((one) => (one.claimed && !one.excluded && one.usageUntil && (!under || under.has(one.number)) ? [{ number: one.number, title: one.title, account: one.lastBy ?? "", until: one.usageUntil, pull: one.pull }] : []))
    .sort((a, b) => a.until.getTime() - b.until.getTime() || a.number - b.number);
}

/** What the console holds of one issue's stall, flagged or released; null when it has none. */
export async function stallOf(db: Db, number: number, settings?: StallSettings): Promise<Stall | null> {
  const read = settings ?? (await stallSettings(db));
  const flagged = (await stalledNow(db, read)).find((stall) => stall.number === number);
  if (flagged) return flagged;
  const { rows } = await db.query<StallRecord>(
    `select ${STALL_COLUMNS} from console.stalls s left join console.github_items i on i.number = s.number where s.number = $1 and s.released_at is not null ${NOT_HELD_AGAIN}`,
    [number],
  );
  return rows[0] ? toStall(rows[0], read) : null;
}

/** The issues `stallOf` would answer for, in one read, by number. */
export async function stallsOf(db: Db, numbers: readonly number[], settings?: StallSettings): Promise<Map<number, Stall>> {
  if (numbers.length === 0) return new Map();
  const read = settings ?? (await stallSettings(db));
  const wanted = new Set(numbers);
  const found = new Map((await stalledNow(db, read)).filter((stall) => wanted.has(stall.number)).map((stall) => [stall.number, stall]));
  const { rows } = await db.query<StallRecord>(
    `select ${STALL_COLUMNS} from console.stalls s left join console.github_items i on i.number = s.number where s.number = any($1::int[]) and s.released_at is not null ${NOT_HELD_AGAIN}`,
    [[...wanted]],
  );
  for (const row of rows) if (!found.has(row.number)) found.set(row.number, toStall(row, read));
  return found;
}

/** Whether a stall waits on this person: the account's person whose agent last held it, or the owner when no account is known. */
export const stallWaitsOn = (stall: Pick<Stall, "lastGithubId">, person: { githubId: number; owner: boolean }) =>
  stall.lastGithubId === null ? person.owner : stall.lastGithubId === person.githubId;

/** What a pass did: the issues it flagged anew, and the ones it released. */
export interface StallPass {
  flagged: number[];
  released: number[];
}

/**
 * One pass of the rule: flags what has newly stalled, takes back flags that
 * no longer hold, and releases what is due. A second pass over the same
 * facts does nothing: a released row is left alone until the issue has had
 * activity after its release.
 */
export async function sweepStalls({
  db,
  acts,
  now = new Date(),
  pushedAt = null,
  log = () => {},
}: {
  db: Db;
  acts: Pick<Acts, "release"> | null;
  now?: Date;
  pushedAt?: PushedAt | null;
  log?: (line: string) => void;
}): Promise<StallPass> {
  // The first pass is when the rule arrived: what was already quiet then is only flagged, for its first week.
  await noteRuleArrived(db, now);
  const settings = await stallSettings(db);
  const candidates = await withPushes(await stallCandidates(db, now), settings, now, pushedAt);
  const { rows } = await db.query<{ number: number; flagged_at: Date | string; released_at: Date | string | null }>("select number, flagged_at, released_at from console.stalls");
  const held = new Map(rows.map((row) => [row.number, row]));
  const pass: StallPass = { flagged: [], released: [] };
  const stalled = new Set<number>();
  let releases = 0;

  for (const candidate of candidates) {
    const verdict = stallVerdict(candidate, settings, now);
    const row = held.get(candidate.number);
    if (verdict.kind === "none") continue;
    const releasedAt = row?.released_at ? new Date(row.released_at) : null;
    // Released already, and nothing has happened on it since: the copy has not caught up with the release yet.
    if (releasedAt && candidate.lastActivityAt <= releasedAt) {
      stalled.add(candidate.number);
      continue;
    }
    stalled.add(candidate.number);
    const fresh = !row || releasedAt !== null;
    await db.query(
      "insert into console.stalls (number, flagged_at, released_at, released_by_login, last_activity_at, last_by, last_github_id, branch, pull) values ($1, $2, null, null, $3, $4, $5, $6, $7) " +
        "on conflict (number) do update set flagged_at = case when console.stalls.released_at is null then console.stalls.flagged_at else excluded.flagged_at end, " +
        "released_at = null, released_by_login = null, last_activity_at = excluded.last_activity_at, last_by = excluded.last_by, last_github_id = excluded.last_github_id, branch = excluded.branch, pull = excluded.pull",
      [candidate.number, now, candidate.lastActivityAt, candidate.lastBy, candidate.lastGithubId, candidate.branches[0] ?? null, candidate.pull],
    );
    if (fresh) pass.flagged.push(candidate.number);
    if (verdict.kind !== "release" || !acts || releases >= RELEASE_MOST) continue;
    releases += 1;
    try {
      // The rule was read just above, with the branches GitHub holds.
      if (await releaseOne(db, acts, CONSOLE_ACTOR, candidate.number, now, false)) pass.released.push(candidate.number);
    } catch (error) {
      log(JSON.stringify({ event: "stall_release_failed", issue: candidate.number, reason: error instanceof Error ? error.message : String(error) }));
    }
  }
  // A flag whose issue is no longer stalled goes; a released row is kept a while so the issue can say when it was released.
  const gone = rows.filter((row) => row.released_at === null && !stalled.has(row.number)).map((row) => row.number);
  if (gone.length) await db.query("delete from console.stalls where released_at is null and number = any($1::int[])", [gone]);
  await db.query("delete from console.stalls where released_at is not null and released_at < $1", [new Date(now.getTime() - RELEASED_KEPT_DAYS * 24 * HOUR)]);
  return pass;
}

/**
 * Releases one flagged issue now, as the hourly pass does or for a person's
 * "Release it". The rule is read again first, so a flag that no longer
 * holds (its agent called, its pull request moved or was set to merge, a
 * plan or card now waits) releases nothing, however old the page that
 * asked. The row is taken before GitHub is asked, so the hourly pass and a
 * press at the same moment release it once. True when GitHub took it.
 */
export async function releaseOne(db: Db, acts: Pick<Acts, "release">, asker: Asker, number: number, now: Date, recheck = true): Promise<boolean> {
  if (recheck) {
    const settings = await stallSettings(db);
    const candidate = (await stallCandidates(db, now)).find((one) => one.number === number);
    if (!candidate || stallVerdict(candidate, settings, now).kind === "none") {
      await db.query("delete from console.stalls where number = $1 and released_at is null", [number]);
      return false;
    }
  }
  const { rows } = await db.query<{ last_activity_at: Date | string; last_by: string | null; branch: string | null; pull: number | null }>(
    "update console.stalls set released_at = $2, released_by_login = $3 where number = $1 and released_at is null returning last_activity_at, last_by, branch, pull",
    [number, now, asker.login],
  );
  const row = rows[0];
  if (!row) return false;
  let released = false;
  try {
    released = await acts.release(asker, number, { lastActivityAt: new Date(row.last_activity_at), lastBy: row.last_by, branch: row.branch, pull: row.pull });
  } finally {
    // Not released after all: the flag goes, or comes back for the next pass to try again when GitHub refused.
    if (!released) await db.query("update console.stalls set released_at = null, released_by_login = null where number = $1", [number]);
  }
  if (!released) await db.query("delete from console.stalls where number = $1 and released_at is null", [number]);
  return released;
}
