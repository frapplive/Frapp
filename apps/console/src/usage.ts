/**
 * How much each connected Claude account has been used (#6878), from what
 * the console already holds: the starts it made (console.agent_starts), the
 * calls its agents made through the door (console.agent_calls), and what an
 * agent or a person said about the account's usage limit
 * (console.account_limits, migrations/0013).
 *
 * The console cannot see inside a Claude account, so these are not
 * Anthropic's numbers: they are the work the console saw. An account is a
 * person and a connection's name, the key starting uses (starts.ts
 * `accounts`), so the calls of a connection that was revoked still count
 * under its account.
 *
 * Two windows: today, from midnight in the owner's time zone (day.ts), and
 * the last seven days, today included. "Hours at work" is, for each session,
 * its last call less its first inside the window, summed, so a session that
 * ran across midnight counts whole in the seven days and in two pieces on
 * the days.
 */

import type { Db } from "./db.js";
import { dayIn, dayStartsFor } from "./day.js";
import { outOfUsage } from "./facts.js";
import { NEVER_PICKED_UP, type AnyKind } from "./starts.js";

/** The days a strip shows, today included. */
export const USAGE_DAYS = 7;

export interface UsageWindow {
  starts: { plan: number; build: number; test: number; answer: number; chore: number; investigate: number; failed: number };
  sessions: number;
  /** Tool calls: what an agent asked the console to do, not the handshakes around them. */
  calls: number;
  hours: number;
}

export interface AccountLimit {
  hitAt: Date;
  /** When the limit lifts, if anyone said. */
  until: Date | null;
  /** Who said so: a person's login, or the connection's name. */
  by: string;
  byAgent: boolean;
}

export interface AccountUsage {
  githubId: number;
  label: string;
  today: UsageWindow;
  lastSevenDays: UsageWindow;
  /**
   * One entry for each day of the window, oldest first: the day as the tracker writes it, its tool calls, its hours
   * at work, and the starts it made that began (a failure Anthropic turned away is not one).
   */
  days: { day: string; calls: number; hours: number; starts: number }[];
  limit: AccountLimit | null;
}

const keyOf = (githubId: number | string, label: string) => `${Number(githubId)}\n${label}`;

const emptyWindow = (): UsageWindow => ({ starts: { plan: 0, build: 0, test: 0, answer: 0, chore: 0, investigate: 0, failed: 0 }, sessions: 0, calls: 0, hours: 0 });

/** Hours to one decimal place, as a page and a tool both show them. */
const tenths = (hours: number) => Math.round(hours * 10) / 10;

/**
 * The midnights the seven days begin at, oldest first. Each one is worked
 * out from the day itself, so a day the clocks change is 23 or 25 hours long.
 */
export const dayStarts = (now: Date): Date[] => dayStartsFor(now, USAGE_DAYS);

/** A limit reported with no reset time is shown as current this long, the shortest window Claude's limits reset in; after it, as last hit. */
export const NO_RESET_HOURS = 5;

/** A limit reported lately with no reset time: shown, never blocking. */
export const recentNoReset = (limit: Pick<AccountLimit, "until" | "hitAt"> | null, now: Date) =>
  Boolean(limit && !limit.until && now.getTime() - limit.hitAt.getTime() < NO_RESET_HOURS * 3_600_000);

/** Whether an account is at its limit now: someone said when it lifts, and that is still ahead. */
export const atLimit = (limit: Pick<AccountLimit, "until"> | null, now: Date) => outOfUsage({ limitUntil: limit?.until ?? null }, now);

/**
 * The usage of every account that has an open connection, made a start or
 * made a call in the window (the last seven days unless `days` says more), keyed by `usageKey`. Three reads, one
 * per table, whatever the number of accounts.
 *
 * `days` widens the window, for the Metrics page's 14 and 30 days: `days`
 * then has an entry for each, and `lastSevenDays` sums the whole window.
 */
export async function accountUsage(db: Db, now: Date, days: number = USAGE_DAYS): Promise<Map<string, AccountUsage>> {
  const bounds = dayStartsFor(now, days);
  const since = bounds[0] as Date;
  const todayIndex = days - 1;

  const [calls, starts, limits] = await Promise.all([
    // One row per account, session and day: the day's tool calls and its first and last call of any kind.
    db.query<{ github_id: string | number; label: string; session_id: string; day: string | number; calls: string | number; first_at: Date | string; last_at: Date | string }>(
      "select k.github_id, k.label, c.session_id, " +
        "(select count(*) from unnest($2::timestamptz[]) as b(t) where b.t <= c.at) - 1 as day, " +
        "count(*) filter (where c.method = 'tools/call') as calls, min(c.at) as first_at, max(c.at) as last_at " +
        "from console.agent_calls c join console.agent_connections k on k.id = c.connection_id " +
        "where c.at >= $1 and c.at <= $3 and c.session_id is not null " +
        "group by k.github_id, k.label, c.session_id, day",
      [since, bounds, now],
    ),
    db.query<{ account_github_id: string | number; account_label: string; kind: AnyKind; outcome: string; reason: string | null; created_at: Date | string }>(
      "select account_github_id, account_label, kind, outcome, reason, created_at from console.agent_starts where created_at >= $1 and created_at <= $2",
      [since, now],
    ),
    db.query<{ github_id: string | number; label: string; hit_at: Date | string; until: Date | string | null; set_by_login: string; by_agent: boolean }>(
      "select github_id, label, hit_at, until, set_by_login, by_agent from console.account_limits",
    ),
  ]);

  const usage = new Map<string, AccountUsage>();
  const entry = (githubId: number | string, label: string): AccountUsage => {
    const key = keyOf(githubId, label);
    let found = usage.get(key);
    if (!found) {
      found = {
        githubId: Number(githubId),
        label,
        today: emptyWindow(),
        lastSevenDays: emptyWindow(),
        days: bounds.map((bound) => ({ day: dayIn(bound), calls: 0, hours: 0, starts: 0 })),
        limit: null,
      };
      usage.set(key, found);
    }
    return found;
  };
  const dayOf = (at: Date) => {
    let index = 0;
    for (let i = 0; i < bounds.length; i++) if ((bounds[i] as Date).getTime() <= at.getTime()) index = i;
    return index;
  };

  // Sessions: the span inside each window, from the first call it made there to its last.
  const spans = new Map<string, { account: AccountUsage; first: number; last: number; todayFirst: number | null; todayLast: number | null }>();
  for (const row of calls.rows) {
    const account = entry(row.github_id, row.label);
    const day = Math.max(0, Math.min(todayIndex, Number(row.day)));
    const first = new Date(row.first_at).getTime();
    const last = new Date(row.last_at).getTime();
    const counted = Number(row.calls);
    const slot = account.days[day];
    if (slot) {
      slot.calls += counted;
      slot.hours += (last - first) / 3_600_000;
    }
    account.lastSevenDays.calls += counted;
    if (day === todayIndex) account.today.calls += counted;
    const key = `${keyOf(row.github_id, row.label)}\n${row.session_id}`;
    const span = spans.get(key) ?? { account, first, last, todayFirst: null, todayLast: null };
    span.first = Math.min(span.first, first);
    span.last = Math.max(span.last, last);
    if (day === todayIndex) {
      span.todayFirst = Math.min(span.todayFirst ?? first, first);
      span.todayLast = Math.max(span.todayLast ?? last, last);
    }
    spans.set(key, span);
  }
  for (const span of spans.values()) {
    span.account.lastSevenDays.sessions += 1;
    span.account.lastSevenDays.hours += (span.last - span.first) / 3_600_000;
    if (span.todayFirst !== null && span.todayLast !== null) {
      span.account.today.sessions += 1;
      span.account.today.hours += (span.todayLast - span.todayFirst) / 3_600_000;
    }
  }

  // Starts, counted the way an account's hour counts them (starts.ts `COUNTED`): one Anthropic turned away is a failure, one that never answered may have started.
  for (const row of starts.rows) {
    const account = entry(row.account_github_id, row.account_label);
    // A build given back for never checking in (#7087) did start: it counts as its kind here, though not against the hour.
    const failed = row.outcome === "failed" && row.reason !== "no_answer" && row.reason !== NEVER_PICKED_UP;
    const day = dayOf(new Date(row.created_at));
    const today = day === todayIndex;
    if (!failed) (account.days[day] as AccountUsage["days"][number]).starts += 1;
    for (const window of today ? [account.today, account.lastSevenDays] : [account.lastSevenDays]) {
      if (failed) window.starts.failed += 1;
      else window.starts[row.kind] += 1;
    }
  }

  for (const row of limits.rows) {
    entry(row.github_id, row.label).limit = {
      hitAt: new Date(row.hit_at),
      until: row.until === null ? null : new Date(row.until),
      by: row.set_by_login,
      byAgent: row.by_agent,
    };
  }

  for (const account of usage.values()) {
    account.today.hours = tenths(account.today.hours);
    account.lastSevenDays.hours = tenths(account.lastSevenDays.hours);
    for (const day of account.days) day.hours = tenths(day.hours);
  }
  return usage;
}

export const usageKey = (account: { githubId: number; label: string }) => keyOf(account.githubId, account.label);

/** An account with nothing in the seven days, so every account shows the same shape. */
export function noUsage(account: { githubId: number; label: string }, now: Date): AccountUsage {
  return {
    githubId: account.githubId,
    label: account.label,
    today: emptyWindow(),
    lastSevenDays: emptyWindow(),
    days: dayStarts(now).map((bound) => ({ day: dayIn(bound), calls: 0, hours: 0, starts: 0 })),
    limit: null,
  };
}

/** One account's usage, or none. */
export const usageOf = (all: ReadonlyMap<string, AccountUsage>, account: { githubId: number; label: string }, now: Date) => all.get(usageKey(account)) ?? noUsage(account, now);

/** The most ahead a reset time may be: a weekly limit lifts within the week. */
const LIMIT_AHEAD_DAYS = 8;

/** A reset time an agent or a person gave, or why it is not one. */
export function resetTime(text: string, now: Date): Date | string {
  const at = new Date(text);
  // With its zone: a time with none would be read as the server's, which is not the zone the agent was shown it in.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(text) || Number.isNaN(at.getTime()))
    return '"resets_at" is not a time with its zone. Give it as ISO 8601 with Z or an offset, such as 2026-12-05T18:00:00Z or 2026-12-05T13:00:00-05:00.';
  if (at.getTime() <= now.getTime()) return '"resets_at" has already passed.';
  if (at.getTime() > now.getTime() + LIMIT_AHEAD_DAYS * 86_400_000) return `"resets_at" is more than ${LIMIT_AHEAD_DAYS} days ahead.`;
  return at;
}

const KEEP = "excluded.by_agent and account_limits.until > excluded.hit_at and (excluded.until is null or excluded.until < account_limits.until)";

/** Records that an account hit its limit: told by one of its agents, or marked by its person. A newer report replaces the older. */
export async function markLimit(db: Db, account: { githubId: number; label: string }, said: { until: Date | null; by: string; byAgent: boolean }, now: Date): Promise<void> {
  await db.query(
    "insert into console.account_limits (github_id, label, hit_at, until, set_by_login, by_agent) values ($1, $2, $3, $4, $5, $6) " +
      // An agent's report never shortens a limit still ahead (a person's mark, or an earlier reset time): it keeps that until, and who said it.
      // A person's own mark replaces whatever was there.
      "on conflict (github_id, label) do update set hit_at = excluded.hit_at, " +
      `until = case when ${KEEP} then account_limits.until else excluded.until end, ` +
      `set_by_login = case when ${KEEP} then account_limits.set_by_login else excluded.set_by_login end, ` +
      `by_agent = case when ${KEEP} then account_limits.by_agent else excluded.by_agent end`,
    [account.githubId, account.label, now, said.until, said.by, said.byAgent],
  );
}

/** A person says their account's limit has lifted. The row stays, so the page still says when it was last hit. */
export async function clearLimit(db: Db, account: { githubId: number; label: string }, by: string, now: Date): Promise<boolean> {
  const { rows } = await db.query(
    "update console.account_limits set until = $3, set_by_login = $4, by_agent = false where github_id = $1 and label = $2 and (until is null or until > $3) returning 1",
    [account.githubId, account.label, now, by],
  );
  return rows.length > 0;
}

/** The numbers as a tool returns them. */
export function usageForTool(usage: AccountUsage, now: Date) {
  const windowOf = (window: UsageWindow) => ({
    starts: window.starts,
    sessions: window.sessions,
    tool_calls: window.calls,
    hours_at_work: window.hours,
  });
  return {
    usage: { today: windowOf(usage.today), last_7_days: windowOf(usage.lastSevenDays) },
    limit: usage.limit
      ? {
          hit_at: usage.limit.hitAt.toISOString(),
          until: usage.limit.until?.toISOString() ?? null,
          at_limit_now: atLimit(usage.limit, now),
          said_by: usage.limit.byAgent ? `an agent (${usage.limit.by})` : usage.limit.by,
        }
      : null,
  };
}

/** Every account with an open connection, with its usage, in the order Starting agents lists them. */
export async function connectedUsage(db: Db, now: Date): Promise<{ githubId: number; login: string; label: string; usage: AccountUsage }[]> {
  const [{ rows }, usage] = await Promise.all([
    db.query<{ github_id: string | number; github_login: string; label: string }>(
      "select distinct github_id, github_login, label from console.agent_connections where revoked_at is null order by github_login, label",
    ),
    accountUsage(db, now),
  ]);
  return rows.map((row) => {
    const account = { githubId: Number(row.github_id), label: row.label };
    return { ...account, login: row.github_login, usage: usageOf(usage, account, now) };
  });
}
