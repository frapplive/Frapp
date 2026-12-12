/**
 * The Roadmap (#7068): the epics something moved under in the last week,
 * how far along each one is, and the one thing to do next on it.
 *
 * The page it replaces drew every open epic on an eight-week chart, each bar
 * from its oldest issue, so 48 epics filled the whole track and none said
 * what to do. This reads the same tree, and beside it the pull requests that
 * close an issue in it, the agents checked in on one, the plans waiting and
 * what is stuck (stalls.ts `stuckNow`), all from the console's own tables: nothing here asks
 * GitHub anything.
 *
 * An epic is active when, in the last `ACTIVE_DAYS`, an issue under it
 * closed, a pull request closing one was opened, changed (GitHub's
 * `updated_at`: a push, and also a comment or a review) or merged, or an
 * agent checked in on one. Every other open epic is quiet. An epic its owner
 * has parked is on neither list.
 */

import { AGENTS_SEEN_HOURS } from "./agent-talk.js";
import type { Db } from "./db.js";
import { LIVE_MINUTES, pullNow, pullStateOf, stateOf, type WorkState } from "./facts.js";
import { dayIn, dayStartsFor } from "./day.js";
import { STANDING_COLUMNS, STANDING_JOIN, standingOf, waitsForYes, type StandingRecord } from "./plan-standing.js";
import { stuckSaved, type StuckSaved } from "./item-now.js";
import { stuckNow } from "./stalls.js";
import { notStartable } from "./starts.js";
import { FACT_COLUMNS, factsOf, isByHand, isPriority, openBlockers, plainTitle, type FactRecord, type Label } from "./work.js";

/** How far back something has to have moved for its epic to be active. */
export const ACTIVE_DAYS = 7;
/** The days the finished-issues line on each card covers. */
export const SPARK_DAYS = 14;
/** How many cards and quiet rows the page draws before "Show all". */
export const CARDS_MOST = 12;
export const QUIET_MOST = 20;
/** The finished epics listed, newest first. */
export const FINISHED_MOST = 50;

const DAY_MS = 86_400_000;

/** One day's count, the shape the chart kit draws (http/charts.ts `DayValue`). */
export interface DayCount {
  day: string;
  value: number;
}

/** The issues under an epic that are work, by where they stand. Those closed as not planned are in none; triage and parked count in `total` only. */
export interface EpicCounts {
  done: number;
  review: number;
  building: number;
  ready: number;
  total: number;
}

/** The one thing to do next on an epic, in the order the Roadmap picks it. */
export type NextStep =
  /** Pull requests ready to merge. */
  | { kind: "queue"; pulls: number[] }
  /** A plan waits for a person's answer; `card` is its card, answered on Work, when it has one. */
  | { kind: "review"; issue: number; card: number | null; /** The account that asked: who may answer it (cards.ts `mayAnswer`). */ by: number | null }
  /** A pull request that needs a fix before it can land (facts.ts `pullNow`): a conflict, a failed check, changes asked for. */
  | { kind: "fix"; pull: number; why: string }
  /**
   * The first issue ready to start in the epic's own order (#7181): its sub-issues walked depth-first as GitHub lists them,
   * nobody on it, no plan waiting, not held, nothing still open blocking it. `why` says where in that order it was found.
   */
  | { kind: "start"; issue: number; title: string; why: string }
  /** Every issue that could be started is blocked (facts.ts `blockedBy`): the first, and what still blocks it. */
  | { kind: "blocked"; issue: number; title: string; blockedBy: number[] }
  | { kind: "none" };

export interface EpicSummary {
  number: number;
  title: string;
  counts: EpicCounts;
  /** Issues under it finished each day, oldest first, `SPARK_DAYS` of them. */
  finished: DayCount[];
  /** Finished in the last seven of those days. */
  thisWeek: number;
  /** The account of each agent at work on an issue under it now, one per session. */
  agents: string[];
  /** Open pull requests that close an issue under it. */
  pulls: number;
  /**
   * What is stuck under it (stalls.ts `stuckNow`): its stuck claims, and the stuck pull requests that close an issue under it.
   * Each is a row of Work's Needs you, where the chip leads (#7646).
   */
  stuck: number;
  /** How many things moved under it in the last `ACTIVE_DAYS`. */
  moved: number;
  /**
   * When something last moved under it, as far as the console reads: issues closing at any time, and pull
   * requests and check-ins from the last `SPARK_DAYS`. The epic's own opening when nothing ever has.
   */
  lastMovedAt: Date;
  next: NextStep;
}

export interface FinishedEpic {
  number: number;
  title: string;
  closedAt: Date | null;
}

export interface RoadmapTiles {
  /** Active epics, and how many things moved under them each of the last seven days. */
  moving: number;
  movingDays: DayCount[];
  /** One account name per agent at work under an active epic. */
  agents: string[];
  /** Pull requests ready to merge under an active epic. */
  ready: number[];
  /** Everything stuck, under whichever epic or none: `stuckNow`'s length, so it equals what Work's Needs you marks Stuck for the owner. */
  stuck: number;
}

export interface Roadmap {
  /** Most moved first, cut to `CARDS_MOST` unless all were asked for. */
  active: EpicSummary[];
  activeTotal: number;
  /** Most recently moved first, cut to `QUIET_MOST` unless all were asked for. */
  quiet: EpicSummary[];
  quietTotal: number;
  finished: FinishedEpic[];
  finishedTotal: number;
  tiles: RoadmapTiles;
}

interface TreeRecord {
  number: number;
  title: string;
  state: string;
  state_reason: string | null;
  labels: Label[];
  assignees: string[];
  parent_number: number | null;
  created_at: Date | string;
  closed_at: Date | string | null;
  /** Its place in its parent's sub-issue list (github-copy.ts `readOrder`); null until that was read. */
  sub_position: number | null;
  /** Only an open issue's whose `text_blockers` is not worked out yet (#7776). */
  body: string | null;
  blocked_by: number[];
  text_blockers: number[] | null;
}

interface PullRecord extends FactRecord {
  number: number;
  state: string;
  draft: boolean;
  closes: number[];
  created_at: Date | string;
  updated_at: Date | string;
  merged_at: Date | string | null;
}

interface SessionRecord {
  working_on: number;
  state: string | null;
  last_seen_at: Date | string;
  label: string;
}

interface Pull {
  number: number;
  open: boolean;
  draft: boolean;
  closes: number[];
  times: Date[];
  ready: boolean;
  /** Why it has to be fixed before it can land (the first reason of facts.ts `pullNow`); null when nothing has to be. */
  broken: string | null;
}

const priorityOf = (labels: readonly string[]) => labels.find(isPriority) ?? "P9";
/** Siblings in their parent's sub-issue order; priority, then number, orders only those with no place read. */
const inOrder = (a: TreeRecord, b: TreeRecord) =>
  a.sub_position !== null && b.sub_position !== null
    ? a.sub_position - b.sub_position || a.number - b.number
    : a.sub_position !== null
      ? -1
      : b.sub_position !== null
        ? 1
        : priorityOf(a.labels.map((label) => label.name)).localeCompare(priorityOf(b.labels.map((label) => label.name))) || a.number - b.number;
/** A session's own word that its work is over: it is not on the issue any more. */
const OVER = new Set(["done", "limit_hit"]);

const pullOf = (record: PullRecord): Pull => {
  const open = record.state === "open";
  // The one state of the pull request (facts.ts `pullNow`).
  const stands = pullNow({ state: pullStateOf(record), facts: factsOf(record) });
  const ready = stands.state === "ready_to_merge";
  const broken = stands.state === "needs_fix" ? `#${record.number}: ${stands.reasons[0] ?? "Stopped"}` : null;
  // Opening and a merge also change `updated_at`: the same moment is one event, not two.
  const times = [...new Set([record.created_at, record.updated_at, record.merged_at].filter((at): at is Date | string => at !== null).map((at) => new Date(at).getTime()))].map((at) => new Date(at));
  return {
    number: record.number,
    open,
    draft: record.draft,
    closes: record.closes,
    times,
    ready,
    broken,
  };
};

/** What the Roadmap shows, read in one go. `all` lifts the caps on cards and quiet rows. */
export async function roadmap(db: Db, now: Date, { all = false, saved }: { all?: boolean; /** True when the saved Stuck list can be read (item-now.ts `stuckSettled`). */ saved?: () => Promise<boolean> } = {}): Promise<Roadmap> {
  const since = new Date(now.getTime() - ACTIVE_DAYS * DAY_MS);
  // Sessions and pull requests older than the sparkline are not read: what moved before then is in the closing dates.
  const reach = new Date(now.getTime() - SPARK_DAYS * DAY_MS);
  const seenSince = now.getTime() - AGENTS_SEEN_HOURS * 3_600_000;
  const [{ rows }, { rows: pullRows }, { rows: sessionRows }, { rows: planRows }, { rows: startRows }, stalls] = await Promise.all([
    db.query<TreeRecord>(
      "select i.number, i.title, i.state, i.state_reason, i.labels, i.assignees, i.parent_number, i.created_at, i.closed_at, i.sub_position, i.blocked_by, i.text_blockers, " +
        // No body is shipped (#7776): what blocks an issue is the numbers worked out when it was stored, and an open issue's body
        // only until those are (github-copy.ts `fillTextBlockers`).
        "case when i.state = 'open' and i.text_blockers is null then i.body end as body from console.github_items i " +
        "where not i.is_pull and (i.parent_number is not null or exists (select 1 from console.github_items c where c.parent_number = i.number and not c.is_pull))",
    ),
    db.query<PullRecord>(
      `select i.number, i.state, i.draft, i.closes, i.created_at, i.updated_at, i.merged_at, ${FACT_COLUMNS} ` +
        "from console.github_items i left join console.github_pulls p on p.number = i.number " +
        "where i.is_pull and i.closes <> '[]'::jsonb and (i.state = 'open' or i.updated_at > $1)",
      [reach],
    ),
    db.query<SessionRecord>(
      "select s.working_on, s.state, s.last_seen_at, c.label from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id " +
        "where s.working_on is not null and s.last_seen_at > $1",
      [reach],
    ),
    db.query<StandingRecord & { issue: number; card: string | number | null; by_github_id: string | number | null }>(
      `select distinct on (p.issue) p.issue, c.id as card, c.by_github_id, ${STANDING_COLUMNS} from console.agent_plans p ` +
        `left join console.agent_cards c on c.plan_id = p.id and c.state = 'open' ${STANDING_JOIN}where p.state = 'waiting' order by p.issue, p.posted_at desc, c.id desc`,
    ),
    // A plan or build start made in the last LIVE_MINUTES, not failed, whose session may not have checked in yet: the issue
    // is taken, as the issue page's live line (issue-now.ts) and the start route's second-press refusal say.
    db.query<{ issue: number }>("select distinct issue from console.agent_starts where issue is not null and kind in ('plan', 'build') and outcome <> 'failed' and created_at > $1", [
      new Date(now.getTime() - LIVE_MINUTES * 60_000),
    ]),
    // Work's Needs you reads the same list (stalls.ts `stuckNow`), so the tile, the chips and its stuck rows cannot differ. Saved
    // as it was worked out when it changed (item-now.ts), it is one read, used only when the saved rows can be trusted and none
    // could have turned stuck with the clock alone since; otherwise it is worked out here, as Work does.
    saved
      ? saved().then(async (trusted): Promise<readonly StuckSaved[]> => (trusted ? ((await stuckSaved(db)) ?? stuckNow(db, now)) : stuckNow(db, now)))
      : stuckNow(db, now),
  ]);

  const byNumber = new Map(rows.map((row) => [row.number, row]));
  const childrenOf = new Map<number, TreeRecord[]>();
  for (const row of rows) {
    if (row.parent_number === null || !byNumber.has(row.parent_number)) continue;
    const list = childrenOf.get(row.parent_number);
    if (list) list.push(row);
    else childrenOf.set(row.parent_number, [row]);
  }
  // Each parent's children in the order GitHub lists them (#7181): an epic lists its stages in order. Those with no place
  // read yet come after, the most urgent first, then the oldest.
  for (const list of childrenOf.values()) list.sort(inOrder);
  // What still blocks each open issue (facts.ts `blockedBy`), read in one more query whatever the tree holds.
  const blocked = await openBlockers(
    db,
    rows.filter((row) => row.state === "open").map((row) => ({ number: row.number, title: row.title, body: row.body, links: row.blocked_by, named: row.text_blockers })),
  );

  const pullsOn = new Map<number, Pull[]>();
  for (const record of pullRows) {
    const pull = pullOf(record);
    for (const issue of pull.closes) {
      const list = pullsOn.get(issue);
      if (list) list.push(pull);
      else pullsOn.set(issue, [pull]);
    }
  }
  const sessionsOn = new Map<number, SessionRecord[]>();
  for (const session of sessionRows) {
    const list = sessionsOn.get(session.working_on);
    if (list) list.push(session);
    else sessionsOn.set(session.working_on, [session]);
  }
  // Every plan not yet built keeps its issue from being offered as free; only one that still waits for a yes is a review (plan-standing.ts).
  const plans = new Map(
    planRows.map((row) => [Number(row.issue), { card: row.card === null ? null : Number(row.card), by: row.by_github_id === null ? null : Number(row.by_github_id), waits: waitsForYes(standingOf(row)) }]),
  );
  const stalled = new Set(stalls.flatMap((one) => (one.kind === "claim" ? [one.number] : [])));
  const stuckPulls = stalls.flatMap((one) => (one.kind === "pull" ? [one] : []));
  const starting = new Set(startRows.map((row) => Number(row.issue)));

  const starts = dayStartsFor(now, SPARK_DAYS);
  const days = starts.map((start) => dayIn(start));
  const sparkFrom = (starts[0] as Date).getTime();
  /** The day a moment fell on, worked out only for one inside the sparkline: formatting a date is the slow part of this page. */
  const dayOf = (at: Date) => (at.getTime() >= sparkFrom && at <= now ? dayIn(at) : null);
  const week = new Set(days.slice(-7));

  /** Every issue under an epic at any depth. GitHub refuses a sub-issue loop, but a copy read in the middle of a move could hold one. */
  const under = (epic: number): TreeRecord[] => {
    const found = new Map<number, TreeRecord>();
    const walk = [epic];
    while (walk.length) {
      for (const child of childrenOf.get(walk.pop() as number) ?? []) {
        if (child.number === epic || found.has(child.number)) continue;
        found.set(child.number, child);
        walk.push(child.number);
      }
    }
    return [...found.values()];
  };

  /**
   * The first free issue under an epic in its own order (#7181): its children depth-first, each parent's in sub-issue
   * order. One something still open blocks is passed over; when every free one is, the first of them is `held`.
   */
  const firstFree = (epic: number, free: ReadonlyMap<number, { number: number; title: string }>) => {
    const first: { held: { issue: number; title: string; blockedBy: number[] } | null } = { held: null };
    const seen = new Set<number>([epic]);
    const walk = (parent: number): { issue: number; title: string; why: string } | null => {
      for (const child of childrenOf.get(parent) ?? []) {
        if (seen.has(child.number)) continue;
        seen.add(child.number);
        // A stage something still open blocks holds every step under it: none is offered before its blockers close.
        if (childrenOf.has(child.number) && blocked.has(child.number)) continue;
        const one = free.get(child.number);
        if (one) {
          const blockers = blocked.get(one.number);
          if (!blockers) {
            const above = parent === epic ? null : byNumber.get(parent);
            return { issue: one.number, title: one.title, why: above ? `first free step under ${plainTitle(above.title)} (#${above.number})` : "first free step in the epic's order" };
          }
          first.held ??= { issue: one.number, title: one.title, blockedBy: blockers };
        }
        const deeper = walk(child.number);
        if (deeper) return deeper;
      }
      return null;
    };
    return { start: walk(epic), held: first.held };
  };

  const summarise = (epic: TreeRecord): { summary: EpicSummary; events: Date[]; ready: number[] } => {
    const rowsUnder = under(epic.number);
    const counts: EpicCounts = { done: 0, review: 0, building: 0, ready: 0, total: 0 };
    const finished = new Map(days.map((day) => [day, 0]));
    const times: Date[] = [];
    const pulls = new Map<number, Pull>();
    const agents: string[] = [];
    let stuck = 0;
    const candidates = new Map<number, { number: number; title: string }>();
    const reviews: { issue: number; card: number | null; by: number | null; priority: string }[] = [];

    for (const row of rowsUnder) {
      const state: WorkState = stateOf(row);
      const labels = row.labels.map((label) => label.name);
      if (row.closed_at) times.push(new Date(row.closed_at));
      for (const pull of pullsOn.get(row.number) ?? []) pulls.set(pull.number, pull);
      const live = (sessionsOn.get(row.number) ?? []).filter((session) => !OVER.has(session.state ?? ""));
      for (const session of sessionsOn.get(row.number) ?? []) times.push(new Date(session.last_seen_at));
      const on = live.filter((session) => new Date(session.last_seen_at).getTime() > seenSince);
      for (const session of on) agents.push(session.label);
      if (stalled.has(row.number)) stuck += 1;
      const plan = row.state === "open" ? plans.get(row.number) : undefined;
      if (plan?.waits) reviews.push({ issue: row.number, card: plan.card, by: plan.by, priority: priorityOf(labels) });

      // Only issues with nothing under them are steps; an epic inside an epic is counted through its own.
      if (childrenOf.has(row.number)) continue;
      if (state === "dropped") continue;
      counts.total += 1;
      if (state === "done") {
        counts.done += 1;
        const day = row.closed_at ? dayOf(new Date(row.closed_at)) : null;
        if (day !== null && finished.has(day)) finished.set(day, (finished.get(day) ?? 0) + 1);
      } else if (state === "in_review") counts.review += 1;
      else if (state === "in_progress") counts.building += 1;
      else if (state === "backlog") {
        counts.ready += 1;
        const free =
          row.assignees.length === 0 &&
          !labels.some((label) => label.startsWith("claimed:")) &&
          plan === undefined &&
          on.length === 0 &&
          !starting.has(row.number) &&
          !(pullsOn.get(row.number) ?? []).some((pull) => pull.open) &&
          notStartable({ number: row.number, isPull: false, state, labels, byHand: isByHand(row.title, labels) }) === null;
        if (free) candidates.set(row.number, { number: row.number, title: plainTitle(row.title) });
      }
    }

    const open = [...pulls.values()].filter((pull) => pull.open);
    const ready = open.filter((pull) => pull.ready).map((pull) => pull.number).sort((a, b) => a - b);
    const broken = open.filter((pull) => pull.broken !== null).sort((a, b) => a.number - b.number);
    for (const pull of pulls.values()) times.push(...pull.times);
    // A stuck pull request counts under each epic it closes an issue of, once.
    const numbers = new Set(rowsUnder.map((row) => row.number));
    stuck += stuckPulls.filter((pull) => pull.closes.some((issue) => numbers.has(issue))).length;

    const byPriority = <T extends { priority: string; n: number }>(a: T, b: T) => a.priority.localeCompare(b.priority) || a.n - b.n;
    const review = reviews.map((one) => ({ ...one, n: one.issue })).sort(byPriority)[0];
    const { start, held } = firstFree(epic.number, candidates);
    const fix = broken[0];
    const next: NextStep = ready.length
      ? { kind: "queue", pulls: ready }
      : review
        ? { kind: "review", issue: review.issue, card: review.card, by: review.by }
        : fix
          ? { kind: "fix", pull: fix.number, why: fix.broken ?? "" }
          : start
            ? { kind: "start", ...start }
            : held
              ? { kind: "blocked", ...held }
              : { kind: "none" };

    const events = times.filter((at) => at > since && at <= now);
    const latest = times.filter((at) => at <= now).reduce<Date | null>((most, at) => (!most || at > most ? at : most), null);
    const series = days.map((day) => ({ day, value: finished.get(day) ?? 0 }));
    return {
      summary: {
        number: epic.number,
        title: plainTitle(epic.title),
        counts,
        finished: series,
        thisWeek: series.filter((one) => week.has(one.day)).reduce((sum, one) => sum + one.value, 0),
        agents,
        pulls: open.length,
        stuck,
        moved: events.length,
        lastMovedAt: latest ?? new Date(epic.created_at),
        next,
      },
      events,
      ready,
    };
  };

  const tops = rows.filter((row) => childrenOf.has(row.number) && (row.parent_number === null || !byNumber.has(row.parent_number)));
  const parked = (row: TreeRecord) => row.labels.some((label) => label.name === "parked");
  const openTops = tops.filter((row) => row.state === "open" && !parked(row));
  const closedTops = tops.filter((row) => row.state !== "open");

  const summaries = openTops.map(summarise);
  const active = summaries
    .filter((one) => one.summary.moved > 0)
    .sort((a, b) => b.summary.moved - a.summary.moved || b.summary.lastMovedAt.getTime() - a.summary.lastMovedAt.getTime() || a.summary.number - b.summary.number);
  const quiet = summaries
    .filter((one) => one.summary.moved === 0)
    .sort((a, b) => b.summary.lastMovedAt.getTime() - a.summary.lastMovedAt.getTime() || a.summary.number - b.summary.number);

  const weekDays = days.slice(-7);
  const moves = new Map(weekDays.map((day) => [day, 0]));
  for (const one of active) {
    for (const at of one.events) {
      const day = dayOf(at);
      if (day !== null && moves.has(day)) moves.set(day, (moves.get(day) ?? 0) + 1);
    }
  }
  const movingDays = weekDays.map((day) => ({ day, value: moves.get(day) ?? 0 }));
  // Finished is done: an epic closed as not planned or a duplicate is not something that shipped.
  const finished = closedTops
    .filter((row) => stateOf(row) === "done")
    .map((row) => ({ number: row.number, title: plainTitle(row.title), closedAt: row.closed_at ? new Date(row.closed_at) : null }))
    .sort((a, b) => (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0) || b.number - a.number);

  return {
    active: (all ? active : active.slice(0, CARDS_MOST)).map((one) => one.summary),
    activeTotal: active.length,
    quiet: (all ? quiet : quiet.slice(0, QUIET_MOST)).map((one) => one.summary),
    quietTotal: quiet.length,
    finished: finished.slice(0, FINISHED_MOST),
    finishedTotal: finished.length,
    tiles: {
      moving: active.length,
      movingDays,
      agents: active.flatMap((one) => one.summary.agents),
      ready: [...new Set(active.flatMap((one) => one.ready))].sort((a, b) => a - b),
      stuck: stalls.length,
    },
  };
}
