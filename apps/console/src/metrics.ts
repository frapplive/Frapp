/**
 * The Metrics page's numbers (#7601, rebuilding #7185): what shipped, how long
 * it waited where, what never shipped and why, and which accounts have room.
 * Paul, 2026-12-10: "metrics is currently the most useless page ever on the
 * console"; he picked the page as drawn.
 *
 * - **Merged** counts the journeys (journeys.ts) whose pull request merged in
 *   the period, each under the account that ran the plan's last started build.
 * - **Plan to merged** and the **stages** are over those merged plans: waiting
 *   for a yes (post to yes), building to pull request (yes to opened, time in
 *   the start line included) and pull request open to merged.
 * - **Never merged** is over the plans posted in the period: those not merged,
 *   by why their journey stopped, or still going.
 * - **Room now** and each row's **Now** read the accounts as Health › Agents
 *   does (facts.ts `accountState`, health.ts `meterOf`).
 *
 * Each tile compares with the period before only once that period holds data
 * (the first plan is older than its start). An account is a person and a
 * connection's name (#7377): two people's "Account A" are two accounts, named
 * with their login where the names collide.
 */

import type { AgentsData, MetricPeriod, MetricsData, MetricsPlan, MetricsTile, StatusSymbol } from "../web/routes.js";
import { METRIC_PERIODS, metricsHref } from "../web/routes.js";
import type { Db } from "./db.js";
import { clock, dayIn, dayStart, dayStartsFor } from "./day.js";
import { accountState, ACCOUNT_WORD, type JourneyEnd } from "./facts.js";
import { ACCOUNT_SYMBOL, meterOf, type MeterSaid } from "./health.js";
import { journeysMerged, journeysPosted, type PostedJourney } from "./journeys.js";
import { HISTORY_DAYS } from "./meter.js";
import type { MeterStops } from "./settings.js";
import { failureWords, NEVER_PICKED_UP, type Account } from "./starts.js";
import { NO_RESET_HOURS } from "./usage.js";
import { plural } from "./http/text.js";
import { hrefOf } from "./work.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** An account as Metrics keys it: its person's login and its connection's name. */
export const accountKey = (login: string, label: string) => `${login}\n${label}`;

/** A day as the tracker writes it (2026-12-04), as a chart says it: "December 4". */
export const dayLabel = (day: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/** What Metrics reads for a period, before an account is picked: the server keeps it a while for every account. */
export interface MetricsFacts {
  /** Plans posted from the start of the period before to now. */
  posted: PostedJourney[];
  /** Journeys merged from the start of the period before to now. */
  merged: PostedJourney[];
  titles: ReadonlyMap<number, string>;
  /** When the first plan the console holds was posted: the period before is compared only once it holds data. */
  earliest: Date | null;
  /** Build starts from the start of the period before: whether each began, and whether it was given back unpicked. */
  builds: { login: string; label: string; at: Date; began: boolean; neverRan: boolean }[];
  /** Meter readings kept (meter.ts `HISTORY_DAYS`), oldest first. */
  readings: { githubId: number; label: string; at: Date; session: number; weekly: number }[];
  /** Each account's latest usage-limit mark (console.account_limits). */
  limits: { githubId: number; label: string; hitAt: Date; until: Date | null }[];
}

/** The accounts as they stand now: what Room now and each row's Now say. */
export interface AccountsNow {
  accounts: readonly Account[];
  meters: ReadonlyMap<string, MeterSaid>;
  stops?: MeterStops;
}

/** Reads what Metrics needs for the `days` up to `now`, and the same length before them. */
export async function readMetrics(db: Db, days: MetricPeriod, now: Date): Promise<MetricsFacts> {
  const since = dayStartsFor(now, days * 2)[0] as Date;
  const [posted, merged, earliest, builds, readings, limits] = await Promise.all([
    journeysPosted(db, since, now),
    journeysMerged(db, since, now),
    db.query<{ at: Date | string | null }>("select min(posted_at) as at from console.agent_plans"),
    db.query<{ account_login: string; account_label: string; created_at: Date | string; outcome: string; reason: string | null; given_back_at: Date | string | null }>(
      "select account_login, account_label, created_at, outcome, reason, given_back_at from console.agent_starts where kind = 'build' and created_at >= $1 and created_at <= $2",
      [since, now],
    ),
    db.query<{ github_id: string | number; label: string; read_at: Date | string; session_percent: number; weekly_percent: number }>(
      "select github_id, label, read_at, session_percent, weekly_percent from console.account_meter_readings where read_at >= $1 order by read_at",
      [new Date(now.getTime() - HISTORY_DAYS * DAY)],
    ),
    db.query<{ github_id: string | number; label: string; hit_at: Date | string; until: Date | string | null }>("select github_id, label, hit_at, until from console.account_limits"),
  ]);
  const issues = [...new Set([...posted, ...merged].map((journey) => journey.issue))];
  const titles = issues.length ? (await db.query<{ number: number; title: string }>("select number, title from console.github_items where number = any($1::int[])", [issues])).rows : [];
  const first = earliest.rows[0]?.at;
  return {
    posted,
    merged,
    titles: new Map(titles.map((row) => [row.number, row.title])),
    earliest: first ? new Date(first) : null,
    builds: builds.rows.map((row) => ({
      login: row.account_login,
      label: row.account_label,
      at: new Date(row.created_at),
      began: row.outcome === "started" && !row.given_back_at,
      neverRan: row.reason === NEVER_PICKED_UP,
    })),
    readings: readings.rows.map((row) => ({ githubId: Number(row.github_id), label: row.label, at: new Date(row.read_at), session: Number(row.session_percent), weekly: Number(row.weekly_percent) })),
    limits: limits.rows.map((row) => ({ githubId: Number(row.github_id), label: row.label, hitAt: new Date(row.hit_at), until: row.until ? new Date(row.until) : null })),
  };
}

// ── Words ────────────────────────────────────────────────────────────────────

const one = (value: number) => (Math.round(value * 10) / 10).toLocaleString("en-US");

/** A span of time in words, never abbreviated: "11 minutes", "2.2 hours", "3.5 days". */
export function spanWords(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = ms / HOUR;
  if (hours < 48) return `${one(hours)} ${one(hours) === "1" ? "hour" : "hours"}`;
  return `${one(ms / DAY)} days`;
}

/** The value at a share of the way along, rounded to the nearer one (0.5 is the median, 0.9 the slowest tenth). */
export function quantile(values: readonly number[], at: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(at * sorted.length) - 1));
  return sorted[index] as number;
}

/** Why a plan that never merged did not, in the tile's line and its list's title. */
const NEVER_WORD: Record<JourneyEnd | "going", string> = {
  replaced: "Replaced by a re-plan",
  ended_without_pull: "Ended without a pull request",
  refused: "Refused",
  held: "Held",
  never_picked_up: "Not picked up",
  going: "Still going",
};

/** Why a plan that ended without a pull request did: its pull request closed unmerged, its start failed, or its session finished with none. */
function endedWhy(journey: PostedJourney): string {
  if (journey.pulls.length) return "its pull request closed, not merged";
  const reason = journey.builds.at(-1)?.reason ?? null;
  return reason ? failureWords(reason) : "its session finished with none";
}

/** A never-merged plan's row: where it stands, and for one that ended without a pull request, why. */
const neverWord = (journey: PostedJourney) => (journey.end === "ended_without_pull" ? `${journey.word}: ${endedWhy(journey)}` : journey.word);

/** Where a merged plan's time goes (#7601), in order. */
const STAGES = [
  { key: "yes", word: "Waiting for a yes", from: (j: PostedJourney) => j.postedAt, to: (j: PostedJourney) => j.approvedAt },
  { key: "build", word: "Building to pull request", from: (j: PostedJourney) => j.approvedAt, to: (j: PostedJourney) => j.openedAt },
  { key: "review", word: "Pull request open to merged", from: (j: PostedJourney) => j.openedAt, to: (j: PostedJourney) => j.mergedAt },
] as const;

/** The account that ran a plan's last build that began, as a key; null for a plan merged with no console build. */
function lastBuildOf(journey: PostedJourney): string | null {
  const build = journey.builds.filter((one) => one.outcome === "started").at(-1);
  return build ? accountKey(build.login, build.account) : null;
}

/** True for a plan an account posted or ran a build of. */
const touchedBy = (journey: PostedJourney, key: string) =>
  accountKey(journey.postedLogin, journey.postedBy) === key || journey.builds.some((build) => accountKey(build.login, build.account) === key);

/** The words for a figure's change against the period before. A lower figure is good news where `lowerIsGood`. */
export function changeOf(now: number, before: number, lowerIsGood: boolean, said: (value: number) => string, points = false): MetricsTile["change"] {
  const dir = now > before ? "up" : now < before ? "down" : "same";
  if (dir === "same") return { word: `Same as the period before`, dir, good: null };
  const by = points ? plural(Math.abs(Math.round(now - before)), "point") : before > 0 ? `${Math.round((Math.abs(now - before) / before) * 100)}%` : null;
  const word = `${dir === "up" ? "Up" : "Down"}${by ? ` ${by}` : ""} from ${said(before)}`;
  return { word, dir, good: (dir === "down") === lowerIsGood };
}

// ── The page ─────────────────────────────────────────────────────────────────

interface Known {
  key: string;
  login: string;
  label: string;
  name: string;
}

/** Every account the period or the console knows, each with the name the page shows: its connection's, with its login where two people share it. */
function accountsOf(facts: MetricsFacts, now: AccountsNow): Known[] {
  const seen = new Map<string, { login: string; label: string }>();
  const add = (login: string, label: string) => {
    if (label) seen.set(accountKey(login, label), { login, label });
  };
  for (const account of now.accounts) add(account.login, account.label);
  for (const journey of [...facts.posted, ...facts.merged]) {
    add(journey.postedLogin, journey.postedBy);
    for (const build of journey.builds) add(build.login, build.account);
  }
  for (const build of facts.builds) add(build.login, build.label);
  const labels = new Map<string, number>();
  for (const { label } of seen.values()) labels.set(label, (labels.get(label) ?? 0) + 1);
  return [...seen]
    .map(([key, { login, label }]) => ({ key, login, label, name: (labels.get(label) ?? 0) > 1 ? `${label} (${login})` : label }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const planOf = (journey: PostedJourney, titles: ReadonlyMap<number, string>, word: string): MetricsPlan => ({
  plan: journey.planId,
  issue: journey.issue,
  title: titles.get(journey.issue) ?? null,
  word,
  href: hrefOf({ isPull: false, number: journey.issue }),
});

/** An account's out-of-usage spans: a meter reading at 100% in its 5-hour or weekly window to the next one below, and its latest limit mark. */
export function outSpans(facts: MetricsFacts, githubId: number, label: string, now: Date): { from: Date; to: Date }[] {
  const spans: { from: Date; to: Date }[] = [];
  let open: Date | null = null;
  for (const reading of facts.readings.filter((one) => one.githubId === githubId && one.label === label)) {
    const out = reading.session >= 100 || reading.weekly >= 100;
    if (out && !open) open = reading.at;
    if (!out && open) {
      spans.push({ from: open, to: reading.at });
      open = null;
    }
  }
  if (open) spans.push({ from: open, to: now });
  for (const limit of facts.limits.filter((one) => one.githubId === githubId && one.label === label)) {
    const to = limit.until ?? new Date(limit.hitAt.getTime() + NO_RESET_HOURS * HOUR);
    spans.push({ from: limit.hitAt, to: to > now ? now : to });
  }
  // Overlapping spans are one.
  spans.sort((a, b) => a.from.getTime() - b.from.getTime());
  const merged: { from: Date; to: Date }[] = [];
  for (const span of spans) {
    if (span.to <= span.from) continue;
    const last = merged.at(-1);
    if (last && span.from <= last.to) last.to = span.to > last.to ? span.to : last.to;
    else merged.push({ ...span });
  }
  return merged;
}

/** Where a moment falls along the chart, in days: 0 is the first day's start, n the end of the last (today's midnight to come). */
export function dayPosition(bounds: readonly Date[], at: Date): number {
  const last = bounds.at(-1) as Date;
  const ends = [...bounds.slice(1), dayStart(new Date(last.getTime() + 36 * HOUR))];
  if (at < (bounds[0] as Date)) return 0;
  for (let index = 0; index < bounds.length; index++) {
    const start = (bounds[index] as Date).getTime();
    const end = (ends[index] as Date).getTime();
    if (at.getTime() < end) return index + (at.getTime() - start) / (end - start);
  }
  return bounds.length;
}

/** What a merge with no console build counts under: a series on the chart, never an account in the heading. */
const OUTSIDE = "No console build";

/** The chart's finding, built from a small rule: the account with the most merges, and whether it ran out after it started merging. */
function headingOf(totals: ReadonlyMap<string, { name: string; dates: readonly Date[] }>, spans: ReadonlyMap<string, readonly { from: Date; to: Date }[]>, days: number, all: number): string {
  if (!all) return `No pull requests merged in these ${days} days`;
  const ranked = [...totals].filter(([key]) => key !== OUTSIDE).sort((a, b) => b[1].dates.length - a[1].dates.length || a[1].name.localeCompare(b[1].name));
  if (!ranked.length) return `${all} merged in ${days} days, none from a console build`;
  const [key, top] = ranked[0]!;
  const first = top.dates.reduce((a, b) => (a < b ? a : b));
  const out = (spans.get(key) ?? []).filter((span) => span.from > first).at(-1);
  if (out) {
    const before = top.dates.filter((date) => date < out.from).length;
    const took = Math.max(1, Math.ceil((out.from.getTime() - first.getTime()) / DAY));
    return `${top.name} merged ${before} in ${plural(took, "day")}, then ran out`;
  }
  if (totals.size === 1) return `${top.name} merged ${all} in ${days} days`;
  return `${all} merged in ${days} days, most by ${top.name} (${top.dates.length})`;
}

/** Metrics for one account (by its shown name), or for all with none named. */
export function metricsOf(facts: MetricsFacts, now: AccountsNow, days: MetricPeriod, at: Date, asked: string | null): MetricsData {
  const known = accountsOf(facts, now);
  // The name the page shows, or a person's name and login written out ("Account A (octo)"), which keeps a pick when another
  // period holds a second account of the same name, or no longer does.
  const pick = known.find((one) => one.name === asked) ?? known.find((one) => `${one.label} (${one.login})` === asked) ?? null;
  const name = new Map(known.map((one) => [one.key, one.name]));
  const bounds = dayStartsFor(at, days);
  const from = bounds[0] as Date;
  const before = dayStartsFor(at, days * 2)[0] as Date;
  const compare = facts.earliest !== null && facts.earliest <= before;
  const inPeriod = (date: Date | null, start: Date, end: Date) => date !== null && date >= start && date < end;
  const mine = (journey: PostedJourney) => !pick || lastBuildOf(journey) === pick.key;

  const mergedIn = (start: Date, end: Date) => facts.merged.filter((journey) => inPeriod(journey.mergedAt, start, end) && mine(journey));
  const postedIn = (start: Date, end: Date) => facts.posted.filter((journey) => inPeriod(journey.postedAt, start, end) && (!pick || touchedBy(journey, pick.key)));
  const end = new Date(at.getTime() + 1);
  const merged = mergedIn(from, end);
  const mergedBefore = mergedIn(before, from);
  const posted = postedIn(from, end);
  const postedBefore = postedIn(before, from);
  const lead = (list: readonly PostedJourney[]) => list.map((journey) => (journey.mergedAt as Date).getTime() - journey.postedAt.getTime());

  // ── Tiles
  const tiles: MetricsTile[] = [];
  const href = (change: { never?: string | null; stage?: string | null }) => metricsHref({ days, account: pick?.name ?? null, never: change.never ?? null, stage: change.stage ?? null });
  tiles.push({
    key: "merged",
    word: "Merged",
    figure: merged.length.toLocaleString("en-US"),
    sub: `${one(merged.length / days)} a day`,
    change: compare ? changeOf(merged.length, mergedBefore.length, false, (value) => value.toLocaleString("en-US")) : null,
    href: null,
  });
  const median = quantile(lead(merged), 0.5);
  const slow = quantile(lead(merged), 0.9);
  const medianBefore = quantile(lead(mergedBefore), 0.5);
  tiles.push({
    key: "lead",
    word: "Plan to merged",
    figure: median === null ? "None merged" : spanWords(median),
    sub: slow === null ? "The median, from the plan's post to its merge" : `Slowest tenth ${spanWords(slow)}`,
    change: compare && median !== null && medianBefore !== null ? changeOf(median, medianBefore, true, spanWords) : null,
    href: null,
  });
  const notMerged = posted.filter((journey) => !journey.mergedAt);
  const share = (list: readonly PostedJourney[], of: readonly PostedJourney[]) => (of.length ? Math.round((list.length / of.length) * 100) : 0);
  const reasons = new Map<string, PostedJourney[]>();
  for (const journey of [...notMerged].reverse()) {
    const key = journey.end ?? "going";
    reasons.set(key, [...(reasons.get(key) ?? []), journey]);
  }
  const never = [...reasons]
    .map(([key, list]) => ({ key, word: NEVER_WORD[key as keyof typeof NEVER_WORD] ?? key, plans: list.map((journey) => planOf(journey, facts.titles, neverWord(journey))) }))
    .sort((a, b) => b.plans.length - a.plans.length || a.word.localeCompare(b.word));
  const neverBefore = postedBefore.filter((journey) => !journey.mergedAt);
  tiles.push({
    key: "never",
    word: "Plans that never merged",
    figure: posted.length ? `${share(notMerged, posted)}%` : "No plans",
    sub: never.length ? never.map((reason) => `${reason.plans.length} ${reason.word.toLowerCase()}`).join(" · ") : posted.length ? "Every plan merged" : "None posted in the period",
    change: compare && posted.length && postedBefore.length ? changeOf(share(notMerged, posted), share(neverBefore, postedBefore), true, (value) => `${value}%`, true) : null,
    href: never.length ? href({ never: "all" }) : null,
  });
  const states = now.accounts
    .filter((account) => !pick || accountKey(account.login, account.label) === pick.key)
    .map((account) => ({ account, state: accountState(account, at) }));
  const room = states.filter(({ state }) => state.state === "ready");
  tiles.push({
    key: "room",
    word: "Room now",
    figure: pick ? (room.length ? "Has room" : (states[0] ? ACCOUNT_WORD[states[0].state.state] : "Not connected")) : `${room.length} of ${states.length}`,
    sub: states.length === room.length ? (states.length ? (pick ? "Takes new starts" : "Every account takes new starts") : "No account connected") : "",
    change: null,
    href: null,
    outs: states
      .filter(({ state }) => state.state !== "ready")
      .map(({ account, state }) => ({
        name: name.get(accountKey(account.login, account.label)) ?? account.label,
        until: state.state === "out_of_usage" ? state.until.toISOString() : null,
        word: ACCOUNT_WORD[state.state],
      })),
  });

  // ── The chart
  const byLogin = new Map(now.accounts.map((account) => [`${account.githubId}\n${account.label}`, accountKey(account.login, account.label)]));
  const spans = new Map<string, { from: Date; to: Date }[]>();
  for (const account of now.accounts) spans.set(byLogin.get(`${account.githubId}\n${account.label}`) as string, outSpans(facts, account.githubId, account.label, at));
  const totals = new Map<string, { name: string; dates: Date[] }>();
  const points = bounds.map((bound) => ({ label: dayLabel(dayIn(bound)), count: {} as Record<string, number>, share: {} as Record<string, number> }));
  for (const journey of merged) {
    const key = lastBuildOf(journey) ?? OUTSIDE;
    const series = key === OUTSIDE ? OUTSIDE : (name.get(key) ?? key);
    const total = totals.get(key) ?? { name: series, dates: [] };
    total.dates.push(journey.mergedAt as Date);
    totals.set(key, total);
    const index = Math.min(points.length - 1, Math.floor(dayPosition(bounds, journey.mergedAt as Date)));
    const point = points[index]!;
    point.count[series] = (point.count[series] ?? 0) + 1;
  }
  const series = [...new Set([...totals.values()].map((total) => total.name))].sort((a, b) => (a === OUTSIDE ? 1 : b === OUTSIDE ? -1 : a.localeCompare(b)));
  for (const point of points) {
    const all = Object.values(point.count).reduce((a, b) => a + b, 0);
    for (const one of series) {
      point.count[one] ??= 0;
      point.share[one] = all ? Math.round(((point.count[one] ?? 0) / all) * 100) : 0;
    }
  }
  const bands: MetricsData["chart"]["bands"][number][] = [];
  for (const [key, list] of spans) {
    const shown = name.get(key);
    if (!shown || !series.includes(shown)) continue;
    for (const span of list) {
      if (span.to <= from) continue;
      const start = span.from < from ? from : span.from;
      bands.push({
        series: shown,
        from: dayPosition(bounds, start),
        to: dayPosition(bounds, span.to),
        said: `${shown} out of usage, ${eastern(span.from)} to ${span.to >= at ? "now" : eastern(span.to)}`,
      });
    }
  }

  // ── Stages
  const stages = STAGES.map((stage) => {
    const took = merged
      .map((journey) => {
        const start = stage.from(journey);
        const stop = stage.to(journey);
        return start && stop && stop >= start ? { journey, ms: stop.getTime() - start.getTime() } : null;
      })
      .filter((one): one is { journey: PostedJourney; ms: number } => one !== null);
    const medianMs = quantile(took.map((one) => one.ms), 0.5) ?? 0;
    const slowMs = quantile(took.map((one) => one.ms), 0.9) ?? 0;
    return {
      key: stage.key,
      word: stage.word,
      medianMs,
      slowMs,
      median: spanWords(medianMs),
      slow: spanWords(slowMs),
      tip: `Slowest tenth ${spanWords(slowMs)} · ${plural(took.length, "plan")}`,
      plans: [...took]
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 10)
        .map((one) => planOf(one.journey, facts.titles, spanWords(one.ms))),
    };
  }).filter((stage) => stage.plans.length > 0);

  // ── The accounts table
  const shownAccounts = known.filter((one) => !pick || one.key === pick.key);
  const nowOf = new Map(now.accounts.map((account) => [accountKey(account.login, account.label), account]));
  const rows = shownAccounts
    .map((account) => {
      const builds = facts.builds.filter((build) => accountKey(build.login, build.label) === account.key && build.at >= from);
      const began = builds.filter((build) => build.began).length;
      const mergedBy = merged.filter((journey) => lastBuildOf(journey) === account.key).length;
      const connected = nowOf.get(account.key);
      const state = connected ? accountState(connected, at) : null;
      const said = connected ? (now.meters.get(`${connected.githubId}\n${connected.label}`) ?? null) : null;
      const meter: AgentsData["accounts"][number]["meter"] = meterOf(said, at, now.stops);
      const weekly = connected ? facts.readings.filter((one) => one.githubId === connected.githubId && one.label === connected.label).map((one) => one.weekly) : [];
      const symbol: StatusSymbol = state ? ACCOUNT_SYMBOL[state.state] : "off";
      // A reset is said in the reader's own time, as Room now says it: the page writes the time after the word.
      const word = state ? (state.state === "out_of_usage" ? "Full" : ACCOUNT_WORD[state.state]) : "Not connected";
      return {
        key: account.key,
        name: account.name,
        builds: began,
        merged: mergedBy,
        landed: began ? `${Math.min(100, Math.round((mergedBy / began) * 100))}%` : "No builds",
        neverRan: builds.filter((build) => build.neverRan).length,
        symbol,
        word,
        until: state?.state === "out_of_usage" ? state.until.toISOString() : null,
        meter,
        week: {
          points: sample(weekly, 60),
          said: weekly.length ? `Weekly use over the last ${HISTORY_DAYS} days: from ${weekly[0]}% to ${weekly.at(-1)}%, at most ${Math.max(...weekly)}%` : "No meter readings kept",
        },
      };
    })
    .filter((row) => row.builds || row.merged || row.neverRan || nowOf.has(row.key));

  return {
    days,
    periods: METRIC_PERIODS.map((period) => ({ days: period, words: `${period} days` })),
    account: pick?.name ?? null,
    accounts: known.map((one) => one.name),
    tiles,
    never,
    chart: {
      heading: headingOf(totals, spans, days, merged.length),
      series,
      points,
      bands,
      note: days > HISTORY_DAYS ? `Out-of-usage shading reaches back ${HISTORY_DAYS} days: older meter readings are not kept.` : null,
    },
    stages,
    rows,
    history: `Last ${HISTORY_DAYS} days`,
  };
}

/** A time in the owner's zone, said with the zone, for a span the chart's hover names. */
const eastern = (date: Date) => `${clock(date)} Eastern`;

/** At most `most` values, evenly picked, the last always kept: a sparkline needs no more. */
function sample(values: readonly number[], most: number): number[] {
  if (values.length <= most) return [...values];
  return [...Array(most).keys()].map((index) => values[Math.round((index * (values.length - 1)) / (most - 1))] as number);
}
