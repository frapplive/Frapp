/**
 * The Metrics page's numbers (#6949), from the console's own database only:
 * pull requests merged, issues opened and closed (console.github_items),
 * agent starts by account (console.agent_starts) and tool calls by account
 * (console.agent_calls), for a period of 7, 14 or 30 days and the period of
 * the same length before it, for the change.
 *
 * A day is a day in the owner's time zone (day.ts). Every read is bounded by
 * the start of the earlier period on an indexed column (github_items by
 * `updated_at`, which is never earlier than an item's opening, closing or
 * merge), so none grows with its table.
 *
 * Hours from a build start to its merged pull request are matched by issue,
 * one per pull request: a merged pull request that closes the start's issue
 * ("Fixes", "Closes", "Resolves #N"), and the latest build start on that issue
 * before it was opened, so a retried build counts once and from its own start.
 * A pull request that says only "Part of #N" is not matched, so the page says
 * how many were. Tool calls count under the account of their connection, as
 * the Agents page counts them (usage.ts).
 */

import type { Db } from "./db.js";
import { dayIn, dayStartsFor, ZONE } from "./day.js";
import { planApproved } from "./facts.js";
import type { DayValue, DayValues } from "./http/charts.js";
import { readAccounts, STARTS_AN_HOUR } from "./starts.js";
import { median } from "./timing.js";
import { accountUsage, usageKey, usageOf, type AccountUsage } from "./usage.js";

/** The periods the page offers, in days; the first time it opens, the middle one. */
export const PERIODS = [7, 14, 30] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_DEFAULT: Period = 14;

/** The period asked for in the address, or the default for anything else. */
export const periodOf = (text: string | null): Period => PERIODS.find((days) => String(days) === text) ?? PERIOD_DEFAULT;

/** A count over the period, its days, and the same count over the period before. */
export interface Counted {
  days: DayValue[];
  total: number;
  before: number;
}

/** A count by account over the period, its days, and the same count over the period before. */
export interface CountedBy {
  days: DayValues[];
  total: number;
  before: number;
}

export interface Metrics {
  period: Period;
  merged: Counted;
  closed: Counted;
  opened: Counted;
  starts: CountedBy;
  calls: CountedBy;
  /** Median hours from a build start to its merged pull request, for pull requests merged in each period; null with none matched. */
  startToMerge: { hours: number | null; before: number | null; matched: number };
}

const asNumber = (value: string | number) => Number(value);

/** The median of some values, or null with none. */
const middleOf = (values: readonly number[]): number | null => (values.length ? median(values) : null);

/** How far before the earlier period a build start may lie and still be matched to a pull request merged in it. */
export const BUILD_LOOKBACK_DAYS = 30;

/** The day, as the tracker writes it, that an SQL timestamp falls on in the owner's time zone. */
const DAY_SQL = (column: string) => `to_char((${column} at time zone '${ZONE}')::date, 'YYYY-MM-DD')`;

/** Reads the page's numbers for `period` at `now`: four reads, each bounded by a date. */
export async function readMetrics(db: Db, period: Period, now: Date): Promise<Metrics> {
  const bounds = dayStartsFor(now, period * 2);
  const since = bounds[0] as Date;
  const lookback = new Date(since.getTime() - BUILD_LOOKBACK_DAYS * 86_400_000);
  const days = bounds.slice(period).map(dayIn);
  const current = new Set(days);
  const earlier = new Set(bounds.slice(0, period).map(dayIn));

  const [items, starts, calls, matched] = await Promise.all([
    db.query<{ day: string; kind: "merged" | "closed" | "opened"; n: string | number }>(
      `select day, kind, count(*) as n from (` +
        `select ${DAY_SQL("merged_at")} as day, 'merged' as kind from console.github_items where updated_at >= $1 and is_pull and merged_at >= $1 and merged_at <= $2 ` +
        `union all select ${DAY_SQL("closed_at")}, 'closed' from console.github_items where updated_at >= $1 and not is_pull and state = 'closed' and closed_at >= $1 and closed_at <= $2 ` +
        `union all select ${DAY_SQL("created_at")}, 'opened' from console.github_items where updated_at >= $1 and not is_pull and created_at >= $1 and created_at <= $2` +
        `) as x group by day, kind`,
      [since, now],
    ),
    db.query<{ day: string; label: string; n: string | number }>(
      `select ${DAY_SQL("created_at")} as day, account_label as label, count(*) as n from console.agent_starts ` +
        `where created_at >= $1 and created_at <= $2 and outcome <> 'failed' group by 1, 2`,
      [since, now],
    ),
    db.query<{ day: string; label: string; n: string | number }>(
      `select ${DAY_SQL("c.at")} as day, k.label as label, count(*) as n from console.agent_calls c ` +
        `join console.agent_connections k on k.id = c.connection_id ` +
        `where c.at >= $1 and c.at <= $2 and c.method = 'tools/call' group by 1, 2`,
      [since, now],
    ),
    // Each merged pull request and the latest build start on an issue it closes, made before it was opened.
    db.query<{ started_at: Date | string; merged_at: Date | string }>(
      `select max(s.created_at) as started_at, p.merged_at from console.github_items p ` +
        `join console.agent_starts s on s.kind = 'build' and s.outcome <> 'failed' and s.issue is not null and s.created_at >= $3 and s.created_at <= p.created_at and p.closes @> jsonb_build_array(s.issue) ` +
        `where p.updated_at >= $1 and p.is_pull and p.merged_at >= $1 and p.merged_at <= $2 group by p.number, p.merged_at`,
      [since, now, lookback],
    ),
  ]);

  const counted = (kind: "merged" | "closed" | "opened"): Counted => {
    const byDay = new Map<string, number>();
    for (const row of items.rows) if (row.kind === kind) byDay.set(row.day, (byDay.get(row.day) ?? 0) + asNumber(row.n));
    const series = days.map((day) => ({ day, value: byDay.get(day) ?? 0 }));
    let before = 0;
    for (const [day, value] of byDay) if (earlier.has(day)) before += value;
    return { days: series, total: series.reduce((sum, row) => sum + row.value, 0), before };
  };

  const countedBy = (rows: readonly { day: string; label: string; n: string | number }[]): CountedBy => {
    const byDay = new Map<string, Record<string, number>>(days.map((day) => [day, {}]));
    let total = 0;
    let before = 0;
    for (const row of rows) {
      const value = asNumber(row.n);
      const values = byDay.get(row.day);
      if (values) {
        values[row.label] = (values[row.label] ?? 0) + value;
        total += value;
      } else if (earlier.has(row.day)) {
        before += value;
      }
    }
    return { days: days.map((day) => ({ day, values: byDay.get(day) ?? {} })), total, before };
  };

  const hoursNow: number[] = [];
  const hoursBefore: number[] = [];
  for (const row of matched.rows) {
    const merged = new Date(row.merged_at);
    const hours = (merged.getTime() - new Date(row.started_at).getTime()) / 3_600_000;
    const day = dayIn(merged);
    if (current.has(day)) {
      hoursNow.push(hours);
    } else if (earlier.has(day)) {
      hoursBefore.push(hours);
    }
  }

  return {
    period,
    merged: counted("merged"),
    closed: counted("closed"),
    opened: counted("opened"),
    starts: countedBy(starts.rows),
    calls: countedBy(calls.rows),
    startToMerge: {
      hours: middleOf(hoursNow),
      before: middleOf(hoursBefore),
      matched: hoursNow.length,
    },
  };
}

/**
 * "By account" (#6949, PR 1b): what each Claude account did in the period,
 * from plan to merge, and where its usage window stands now.
 *
 * An account is a person's GitHub id and a connection's name (`usageKey`),
 * the key plans (`by_label`), cards (`by_label`) and starts
 * (`account_label`) share. A pull request belongs to the account of the
 * build it is matched to, the way `readMetrics` matches: the latest build
 * start on an issue it closes, made before it was opened. One that closes no
 * build's issue belongs to no account and shows "—".
 *
 * Where the time goes, as medians: planning (a plan start to the plan it
 * posted on that issue), waiting for a yes (a card's asking to its answer),
 * building (a build start to its pull request opening) and in review
 * (opened to merged). A plan's `decided_at` is not used: it is written in the
 * same moment as its build start (starts.ts), so that stage would always read
 * zero. A plan start is matched to the plan it posted only within
 * `PLAN_MATCH_HOURS`, so a plan posted from some other session never takes
 * an old start's time.
 *
 * Plans and cards are read by date: plans by `posted_at`, which has no index
 * of its own yet (PR 2's migration adds one), so that read scans a table of a
 * few hundred rows. Open pull requests are read through the open index with
 * no date, so the one waiting longest is never left out.
 */

/** One account's plans-to-merged funnel over the period. */
export interface Funnel {
  plans: number;
  approved: number;
  builds: number;
  opened: number;
  merged: number;
}

/** Median hours of each stage for one account; null with none in the period. */
export interface Stages {
  planning: number | null;
  waiting: number | null;
  building: number | null;
  review: number | null;
}

/** A pull request in a problem list, with the account it is matched to, if any. */
export interface ProblemPull {
  number: number;
  title: string;
  account: string | null;
  /** Hours open (waiting) or from opened to merged (slowest). */
  hours: number;
}

export interface AccountMetrics {
  githubId: number;
  label: string;
  funnel: Funnel;
  stages: Stages;
  /** Plans and builds started in the period. */
  starts: { plan: number; build: number };
  /** Lines added and taken out by its merged pull requests, as the copy of each holds them. */
  lines: { added: number; removed: number };
  /** Median hours from a build start to its merged pull request. */
  startToMerge: number | null;
  /** What usage.ts holds for it: its limit and its hours, whether or not its connection is still open. */
  usage: AccountUsage;
}

/** An account with an open connection, and where its usage window stands now. */
export interface AccountWindow {
  githubId: number;
  label: string;
  usage: AccountUsage;
  /** Starts in the last hour, of the most it may make (STARTS_AN_HOUR), and the room left (starts.ts). */
  startedLastHour: number;
  hourMost: number;
  room: number;
}

export interface ByAccount {
  period: Period;
  accounts: AccountMetrics[];
  windows: AccountWindow[];
  /** The five open pull requests waiting longest, and the five slowest merges in the period, with how many there were of each. */
  waiting: ProblemPull[];
  slowest: ProblemPull[];
  openTotal: number;
  mergedTotal: number;
}

/** How many a problem list shows. */
export const PROBLEMS_MOST = 5;

/** How long before its plan a plan start may be and still be the one that wrote it. */
export const PLAN_MATCH_HOURS = 12;
const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 3_600_000;

interface PullRow {
  number: number;
  title: string;
  state: string;
  created_at: Date | string;
  merged_at: Date | string | null;
  closes: unknown;
  additions: number | null;
  deletions: number | null;
}

const PULL_COLUMNS = "i.number, i.title, i.state, i.created_at, i.merged_at, i.closes, p.additions, p.deletions";

/**
 * Reads "By account" for `period` at `now`: plans, cards, starts and the
 * period's pull requests, each bounded by a date, the open pull requests
 * through their index, and the usage windows the Agents page reads
 * (usage.ts, starts.ts).
 */
export async function readByAccount(db: Db, period: Period, now: Date): Promise<ByAccount> {
  const since = dayStartsFor(now, period)[0] as Date;
  const lookback = new Date(since.getTime() - BUILD_LOOKBACK_DAYS * 86_400_000);

  const [plans, cards, starts, pulls, openPulls, usage, open] = await Promise.all([
    db.query<{ by_github_id: string | number; by_label: string; issue: number; posted_at: Date | string; state: string; decided_at: Date | string | null }>(
      "select by_github_id, by_label, issue, posted_at, state, decided_at from console.agent_plans where posted_at >= $1 and posted_at <= $2",
      [lookback, now],
    ),
    db.query<{ by_github_id: string | number; by_label: string; created_at: Date | string; answered_at: Date | string }>(
      "select by_github_id, by_label, created_at, answered_at from console.agent_cards where state = 'answered' and answered_at >= $1 and answered_at <= $2",
      [since, now],
    ),
    db.query<{ account_github_id: string | number; account_label: string; kind: string; issue: number | null; created_at: Date | string }>(
      "select account_github_id, account_label, kind, issue, created_at from console.agent_starts " +
        "where created_at >= $1 and created_at <= $2 and outcome <> 'failed' and kind in ('plan', 'build')",
      [lookback, now],
    ),
    // Pull requests opened or merged in the period, with their size where the copy holds it.
    db.query<PullRow>(
      `select ${PULL_COLUMNS} from console.github_items i left join console.github_pulls p on p.number = i.number ` +
        "where i.updated_at >= $1 and i.is_pull and ((i.created_at >= $1 and i.created_at <= $2) or (i.merged_at >= $1 and i.merged_at <= $2))",
      [since, now],
    ),
    // Every open pull request, through the open index: the set is small, and one idle for months is the one to see.
    db.query<PullRow>(`select ${PULL_COLUMNS} from console.github_items i left join console.github_pulls p on p.number = i.number where i.state = 'open' and i.is_pull`),
    accountUsage(db, now),
    readAccounts(db, now),
  ]);

  const accounts = new Map<string, AccountMetrics & { toMerge: number[]; planning: number[]; waiting: number[]; building: number[]; review: number[] }>();
  const entry = (githubId: number | string, label: string) => {
    const key = usageKey({ githubId: Number(githubId), label });
    let found = accounts.get(key);
    if (!found) {
      found = {
        githubId: Number(githubId),
        label,
        funnel: { plans: 0, approved: 0, builds: 0, opened: 0, merged: 0 },
        stages: { planning: null, waiting: null, building: null, review: null },
        starts: { plan: 0, build: 0 },
        lines: { added: 0, removed: 0 },
        startToMerge: null,
        usage: usageOf(usage, { githubId: Number(githubId), label }, now),
        toMerge: [],
        planning: [],
        waiting: [],
        building: [],
        review: [],
      };
      accounts.set(key, found);
    }
    return found;
  };
  const inPeriod = (at: Date) => at.getTime() >= since.getTime() && at.getTime() <= now.getTime();

  const startRows = starts.rows.map((row) => ({ ...row, at: new Date(row.created_at) }));
  for (const row of startRows) {
    if (!inPeriod(row.at)) continue;
    const account = entry(row.account_github_id, row.account_label);
    if (row.kind === "plan") account.starts.plan += 1;
    else {
      account.starts.build += 1;
      account.funnel.builds += 1;
    }
  }

  for (const plan of plans.rows) {
    const posted = new Date(plan.posted_at);
    const account = entry(plan.by_github_id, plan.by_label);
    if (inPeriod(posted)) {
      account.funnel.plans += 1;
      // The plan start that wrote it: the latest on its issue, in its account, before it was posted.
      const wrote = startRows
        .filter(
          (row) =>
            row.kind === "plan" &&
            row.issue === plan.issue &&
            Number(row.account_github_id) === Number(plan.by_github_id) &&
            row.account_label === plan.by_label &&
            row.at <= posted &&
            posted.getTime() - row.at.getTime() <= PLAN_MATCH_HOURS * 3_600_000,
        )
        .reduce<Date | null>((latest, row) => (!latest || row.at > latest ? row.at : latest), null);
      if (wrote) account.planning.push(hoursBetween(wrote, posted));
    }
    // A yes is a plan that was built (facts.ts `planApproved`); a replaced plan also has `decided_at`, and is not one.
    if (planApproved({ state: plan.state, decidedAt: plan.decided_at }) && plan.decided_at && inPeriod(new Date(plan.decided_at))) account.funnel.approved += 1;
  }

  for (const card of cards.rows) entry(card.by_github_id, card.by_label).waiting.push(hoursBetween(new Date(card.created_at), new Date(card.answered_at)));

  const builds = startRows.filter((row) => row.kind === "build" && row.issue !== null);
  const waiting: ProblemPull[] = [];
  const slowest: ProblemPull[] = [];
  const seen = new Set<number>();
  for (const pull of [...pulls.rows, ...openPulls.rows]) {
    if (seen.has(pull.number)) continue;
    seen.add(pull.number);
    const opened = new Date(pull.created_at);
    const closes = Array.isArray(pull.closes) ? (pull.closes as unknown[]).map(Number) : [];
    const build = builds
      .filter((row) => closes.includes(row.issue as number) && row.at <= opened)
      .reduce<(typeof builds)[number] | null>((latest, row) => (!latest || row.at > latest.at ? row : latest), null);
    const account = build ? entry(build.account_github_id, build.account_label) : null;
    if (pull.state === "open") {
      waiting.push({ number: pull.number, title: pull.title, account: account?.label ?? null, hours: hoursBetween(opened, now) });
    }
    if (account && build && inPeriod(opened)) {
      account.funnel.opened += 1;
      account.building.push(hoursBetween(build.at, opened));
    }
    if (pull.merged_at && inPeriod(new Date(pull.merged_at))) {
      const merged = new Date(pull.merged_at);
      slowest.push({ number: pull.number, title: pull.title, account: account?.label ?? null, hours: hoursBetween(opened, merged) });
      if (account && build) {
        account.funnel.merged += 1;
        account.review.push(hoursBetween(opened, merged));
        account.toMerge.push(hoursBetween(build.at, merged));
        account.lines.added += pull.additions ?? 0;
        account.lines.removed += pull.deletions ?? 0;
      }
    }
  }

  const worstFirst = (pulls: ProblemPull[]) => pulls.sort((a, b) => b.hours - a.hours || a.number - b.number).slice(0, PROBLEMS_MOST);
  return {
    period,
    accounts: [...accounts.values()].map(({ toMerge, planning, waiting: waits, building, review, ...account }) => ({
      ...account,
      stages: { planning: middleOf(planning), waiting: middleOf(waits), building: middleOf(building), review: middleOf(review) },
      startToMerge: middleOf(toMerge),
    })),
    windows: open.map((account) => ({
      githubId: account.githubId,
      label: account.label,
      usage: usageOf(usage, account, now),
      startedLastHour: account.startedLastHour,
      hourMost: STARTS_AN_HOUR,
      room: account.room,
    })),
    openTotal: waiting.length,
    mergedTotal: slowest.length,
    waiting: worstFirst(waiting),
    slowest: worstFirst(slowest),
  };
}
