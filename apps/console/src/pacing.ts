/**
 * Pacing the 5-hour window (#7467; Paul, 2026-12-09: "pacing that 5-hour limit mostly so that we don't start so many
 * agents that … we end up getting to the end of the 5-hour with like 4 of them still running"). Picked as drawn on the
 * pacing page the same day ("Build as drawn"): a start goes only to an account with room for it to finish.
 *
 * An account has room for a start when what its 5-hour window has used, plus what its running agents still need, plus
 * what the new start is expected to use, stays at or under the 5-hour stop line (settings.ts `meterStops`, 95% unless
 * the owner set another). Only use before the window resets counts: work after it lands in a fresh window.
 *
 * What a start is expected to use, and for how long, is learned from the account's usage history
 * (console.account_meter_readings): each rise of the 5-hour percent is shared among the starts running in that account
 * at the time, and the median of the finished starts of each kind is its figure. Until a kind has `LEARN_LEAST` finished
 * starts, its default (`DEFAULT_USE`) stands.
 *
 * The week is not paced (Paul: "You can use one account all up and then we can rely on the other ones"): its stop line
 * only moves starts to another account. Nothing here locks: the owner's Start now waives pacing (queue.ts `startNow`).
 */

import type { MeterLimit } from "./claude-cli.js";
import type { Db } from "./db.js";
import { ZONE } from "./day.js";
import { RUNNING_STARTS, runningCutoffs } from "./session-ties.js";
import { DEFAULT_METER_STOPS, keepsRoom, meterStopsOf, METER_STOPS_KEY, type MeterStops } from "./settings.js";

/**
 * The kinds pacing learns a figure for: a build (and a resumed one), a fix, a Stitch review (#7758), and the rest (a plan,
 * an investigation, an answer).
 * A deep start (#7010) runs a stronger model that spends the window faster, so its build and its plan are learned apart and
 * do not skew the standard figures.
 */
export type PaceKind = "build" | "chore" | "plan" | "review" | "deep_build" | "deep_plan";

export const paceKind = (kind: string, resumes: string | null = null, depth: string | null = "standard"): PaceKind => {
  // A scheduled job (#7584) reads much of the board, so it is paced as a build.
  const base = kind === "build" || kind === "job" || (kind === "resume" && resumes === "build") ? "build" : kind === "chore" ? "chore" : kind === "review" ? "review" : "plan";
  // Only a plan, a build and their resumes are ever deep (starts.ts `depthOf`).
  return depth === "deep" && (base === "build" || base === "plan") ? (base === "build" ? "deep_build" : "deep_plan") : base;
};

/** What a start of a kind uses of a 5-hour window, in percent, and how long it runs, in minutes. */
export interface Expected {
  use: number;
  minutes: number;
  /** How many finished starts the figure was learned from; 0 while the default stands. */
  learnedFrom: number;
}

/**
 * The figures before the history has enough. An Opus build on Burner on 2026-12-09 used about a quarter of a percent of the
 * window a minute and ran past an hour (the evening's five builds were all still working at 50 to 60 minutes), so a
 * build is taken to use 22% over 75 minutes.
 */
export const DEFAULT_USE: Readonly<Record<PaceKind, Expected>> = {
  build: { use: 22, minutes: 75, learnedFrom: 0 },
  chore: { use: 8, minutes: 20, learnedFrom: 0 },
  plan: { use: 4, minutes: 15, learnedFrom: 0 },
  // A Stitch review (#7758): a full /diff-review on Opus. A guess until LEARN_LEAST reviews finish.
  review: { use: 10, minutes: 35, learnedFrom: 0 },
  // Estimates until LEARN_LEAST deep runs finish: half again a standard one's use, a little longer.
  deep_build: { use: 33, minutes: 90, learnedFrom: 0 },
  deep_plan: { use: 6, minutes: 20, learnedFrom: 0 },
};

/** How many finished starts of a kind its learned figure needs before it replaces the default. */
export const LEARN_LEAST = 5;
/** How far back the history is read to learn the figures. */
export const LEARN_DAYS = 7;
/** A learned figure is worked out again this often: the history moves slowly. */
export const LEARN_EVERY_MS = 10 * 60_000;
/** A running start is given at least this long still to run: one past its kind's usual length is not about to stop using. */
const LEAST_LEFT_MINUTES = 10;
/** A start still running is taken to have at least this share of its kind's usual run left: past it, it is still working. */
const LEAST_LEFT_SHARE = 1 / 3;
/** After this long a running start's own pace (what it used over how long) counts, when it is faster than its kind's. */
const OWN_RATE_MINUTES = 15;
/**
 * A start's own pace counts up to this many times its kind's: the rises it shares can carry use that is no start's (the
 * owner's own chats in that account), and one start should not hold the window for them.
 */
const OWN_RATE_MOST = 2;
/** A start cut off by its account's limit says nothing of how much a whole run uses: one that ran into a (nearly) full window is not learned from. */
const CUT_OFF_PERCENT = 98;
const CUT_OFF_MS = 10 * 60_000;

/** A reading of an account's usage history. */
export interface Reading {
  at: Date;
  session: number;
}

/** When a start ran: from when it was taken to its session's last call (or now, while it runs). */
export interface Span {
  id: number;
  kind: PaceKind;
  from: Date;
  to: Date;
  /** False while it still runs: it shares the rises it ran through, but has no whole run to learn from. */
  finished?: boolean;
  /** Its session said the limit stopped it (check_in limit_hit). */
  limitHit?: boolean;
}

/**
 * What each start used of its account's 5-hour window, in percent: every rise between two readings is shared equally among
 * the starts running between them. A fall is the window resetting; what the second reading shows was used since.
 */
export function attribute(readings: readonly Reading[], spans: readonly Span[]): Map<number, number> {
  const used = new Map<number, number>(spans.map((span) => [span.id, 0]));
  for (let i = 1; i < readings.length; i += 1) {
    const before = readings[i - 1]!;
    const after = readings[i]!;
    const rise = after.session >= before.session ? after.session - before.session : after.session;
    if (rise <= 0) continue;
    const running = spans.filter((span) => span.from < after.at && span.to > before.at);
    for (const span of running) used.set(span.id, (used.get(span.id) ?? 0) + rise / running.length);
  }
  return used;
}

/**
 * True when the limit, not its work, may have ended or paused a start: its session said so, the window was (nearly) full
 * while it ran or just after its last call (a start cut off can't call again), or the window reset while it ran (a start
 * paused at the limit picks up after the reset, so its run spans both windows and the hours between).
 */
function cutOff(readings: readonly Reading[], span: Span): boolean {
  if (span.limitHit) return true;
  const from = span.from.getTime();
  const to = span.to.getTime();
  return readings.some((reading, i) => {
    const at = reading.at.getTime();
    if (at < from || at > to + CUT_OFF_MS) return false;
    if (reading.session >= CUT_OFF_PERCENT) return true;
    const before = readings[i - 1];
    return at <= to && before !== undefined && before.at.getTime() >= from && reading.session < before.session;
  });
}

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

/**
 * Each kind's figure from finished starts whose whole run the history covers (a reading at or before its start and one
 * at or after its end), the median of each; a kind with fewer than LEARN_LEAST keeps its default.
 */
export function learn(history: ReadonlyMap<string, { readings: readonly Reading[]; spans: readonly Span[] }>): Record<PaceKind, Expected> {
  const seen: Record<PaceKind, { use: number; minutes: number }[]> = { build: [], chore: [], plan: [], review: [], deep_build: [], deep_plan: [] };
  for (const { readings, spans } of history.values()) {
    if (readings.length < 2) continue;
    const used = attribute(readings, spans);
    const first = readings[0]!.at;
    const last = readings[readings.length - 1]!.at;
    for (const span of spans) {
      if (span.finished === false || span.from < first || span.to > last || cutOff(readings, span)) continue;
      seen[span.kind].push({ use: used.get(span.id) ?? 0, minutes: (span.to.getTime() - span.from.getTime()) / 60_000 });
    }
  }
  const figure = (kind: PaceKind): Expected =>
    seen[kind].length >= LEARN_LEAST
      ? { use: median(seen[kind].map((one) => one.use)), minutes: Math.max(1, median(seen[kind].map((one) => one.minutes))), learnedFrom: seen[kind].length }
      : DEFAULT_USE[kind];
  return { build: figure("build"), chore: figure("chore"), plan: figure("plan"), review: figure("review"), deep_build: figure("deep_build"), deep_plan: figure("deep_plan") };
}

/** A start running in an account now, and what it has used so far. */
export interface Running {
  id: number;
  kind: PaceKind;
  from: Date;
  used: number;
  /** A build whose session waits for review: its pull request is up and it watches the checks, at most a fix round to go. */
  waiting?: boolean;
}

/** An account's pace: its 5-hour window, and what its running agents still need of it. */
export interface Pace {
  /** Percent of the 5-hour window used, by the latest fresh reading. */
  used: number;
  /** When the 5-hour window resets; null when it is not running (nothing used since its last reset). */
  resetsAt: Date | null;
  /** What its running agents still need before the reset, in percent, whole. */
  needed: number;
  /** How many agents run in it. */
  running: number;
}

/** The share of a run of `minutes` that falls before the reset: the rest lands in a fresh window. */
const beforeReset = (resetsAt: Date | null, now: Date, minutes: number) =>
  resetsAt === null ? 1 : Math.min(1, Math.max(0, (resetsAt.getTime() - now.getTime()) / 60_000 / Math.max(1, minutes)));

/** What a running start still needs of the window before it resets. */
export function stillNeeded(start: Running, expected: Record<PaceKind, Expected>, resetsAt: Date | null, now: Date): number {
  const figure = expected[start.kind];
  const kindRate = figure.use / Math.max(1, figure.minutes);
  if (start.waiting) return kindRate * LEAST_LEFT_MINUTES * beforeReset(resetsAt, now, LEAST_LEFT_MINUTES);
  const ran = Math.max(0, (now.getTime() - start.from.getTime()) / 60_000);
  // Its kind's pace, or its own once it has run a while and works harder. Never slower: a start that sat paused at the limit
  // has hours in `ran` it used nothing in, and works at full pace again once it picks up.
  const own = ran >= OWN_RATE_MINUTES ? start.used / ran : 0;
  const rate = Math.min(OWN_RATE_MOST * kindRate, Math.max(kindRate, own));
  // What it has left: the rest of its kind's usual run, and never less than a third of one (or LEAST_LEFT_MINUTES) while it still runs.
  const left = Math.max(LEAST_LEFT_MINUTES, figure.minutes * LEAST_LEFT_SHARE, figure.minutes - ran);
  return rate * left * beforeReset(resetsAt, now, left);
}

/** What a new start of a kind is expected to use of the window before it resets. */
export const newNeed = (kind: PaceKind, expected: Record<PaceKind, Expected>, resetsAt: Date | null, now: Date) =>
  expected[kind].use * beforeReset(resetsAt, now, expected[kind].minutes);

/** True when the account has room for a new start of the kind to finish under the 5-hour stop line. */
export const hasRoom = (pace: Pace, kind: PaceKind, expected: Record<PaceKind, Expected>, stop: number, now: Date) =>
  pace.used + pace.needed + newNeed(kind, expected, pace.resetsAt, now) <= stop;

/** How many more starts of the kind fit before the stop line, at today's figure. */
export const roomFor = (pace: Pace, kind: PaceKind, expected: Record<PaceKind, Expected>, stop: number, now: Date) => {
  const each = newNeed(kind, expected, pace.resetsAt, now);
  const slack = stop - pace.used - pace.needed;
  return each <= 0 ? (slack >= 0 ? Infinity : 0) : Math.max(0, Math.floor(slack / each));
};

/**
 * About when the account next has room for a start of the kind: now when it has, else the moment a start of it would
 * need little enough before the reset to fit, else the reset itself. Null when the window has no reset to wait for.
 */
export function nextRoom(pace: Pace, kind: PaceKind, expected: Record<PaceKind, Expected>, stop: number, now: Date): Date | null {
  if (hasRoom(pace, kind, expected, stop, now)) return now;
  if (pace.resetsAt === null) return null;
  const slack = stop - pace.used - pace.needed;
  const figure = expected[kind];
  if (slack <= 0 || figure.use <= 0) return pace.resetsAt;
  // A start made `m` minutes before the reset needs use × m / minutes of this window: room once that fits in the slack.
  const at = new Date(pace.resetsAt.getTime() - (figure.minutes * slack * 60_000) / figure.use);
  return at > now ? at : now;
}

// ── Words ────────────────────────────────────────────────────────────────────

const HOUR = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: ZONE });
const DAY_HOUR = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: ZONE });
const DAY = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", day: "numeric", timeZone: ZONE });

/** "2:40 PM" today, "Thu 2:40 PM" on another day, in the owner's time zone. */
export const soonWords = (at: Date, now: Date) => (DAY.format(at) === DAY.format(now) ? HOUR : DAY_HOUR).format(at);

/** The account a waiving Start now goes to, and the one with room soonest: what a row that finds no room says. */
export interface NoRoom {
  /** "No account has room · next room about 2:40 PM on Burner Account". */
  words: string;
  /** "Burner Account's 5-hour window may fill before its agents finish. Any agent cut off pauses and picks up at 6:20 PM. Start anyway?" */
  confirm: string;
}

export function noRoomWords(paced: readonly { label: string; pace: Pace }[], kind: PaceKind, pacing: Pick<Pacing, "expected" | "stops">, now: Date): NoRoom {
  const stop = pacing.stops.session;
  const soonest = paced
    .map((one) => ({ ...one, at: nextRoom(one.pace, kind, pacing.expected, stop, now) }))
    .filter((one): one is typeof one & { at: Date } => one.at !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  const most = [...paced].sort((a, b) => a.pace.used + a.pace.needed - (b.pace.used + b.pace.needed))[0];
  return {
    words: soonest ? `No account has room · next room about ${soonWords(soonest.at, now)} on ${soonest.label}` : "No account has room",
    confirm: most
      ? `${most.label}'s 5-hour window may fill before its agents finish.${most.pace.resetsAt ? ` Any agent cut off pauses and picks up at ${soonWords(most.pace.resetsAt, now)}.` : ""} Start anyway?`
      : "An account's 5-hour window may fill before its agents finish. Start anyway?",
  };
}

// ── Reading it ───────────────────────────────────────────────────────────────

/** What starting reads of pacing: each account's pace (by `githubId\nlabel`, only those with a fresh reading), the figures, and the settings. */
export interface Pacing {
  paces: ReadonlyMap<string, Pace>;
  expected: Record<PaceKind, Expected>;
  stops: MeterStops;
  keepRoom: boolean;
}

export const paceKey = (githubId: number, label: string) => `${githubId}\n${label}`;

const learned = new WeakMap<Db, { at: number; expected: Record<PaceKind, Expected> }>();

type Stamp = Date | string;

interface SpanRow {
  id: string | number;
  kind: string;
  resumes: string | null;
  depth: string | null;
  account_github_id: string | number;
  account_label: string;
  taken_at: Stamp;
  last_seen_at: Stamp;
  state: string | null;
}

/** The taken starts (tests aside) whose bound session called after `since`: each ran from when it was taken to its last call. */
const spansSince = (db: Db, since: Date) =>
  db.query<SpanRow>(
    "select s.id, s.kind, s.resumes, s.depth, s.account_github_id, s.account_label, s.taken_at, g.last_seen_at, g.state from console.agent_starts s " +
      "join console.agent_sessions g on g.id = s.bound_session where s.kind <> 'test' and s.taken_at is not null and g.last_seen_at > $1 and g.last_seen_at > s.taken_at",
    [since],
  );

const spanOf = (row: SpanRow, now: Date, finished: boolean): Span => ({
  id: Number(row.id),
  kind: paceKind(row.kind, row.resumes, row.depth),
  from: new Date(row.taken_at),
  to: finished ? new Date(row.last_seen_at) : now,
  limitHit: row.state === "limit_hit",
});

async function learnFrom(db: Db, now: Date, keptOn: Db): Promise<Record<PaceKind, Expected>> {
  const kept = learned.get(keptOn);
  if (kept && now.getTime() - kept.at < LEARN_EVERY_MS && now.getTime() >= kept.at) return kept.expected;
  const since = new Date(now.getTime() - LEARN_DAYS * 86_400_000);
  // Every taken start with a bound session shares the rises it ran through; only a finished one (its session's last call at
  // least ten minutes ago) is learned from, so one still running does not leave its share to the others. A start with no
  // bound session is left out: when it ran is not known.
  const [{ rows: readings }, { rows: spans }] = await Promise.all([
    db.query<{ github_id: string | number; label: string; read_at: Stamp; session_percent: number }>(
      "select github_id, label, read_at, session_percent from console.account_meter_readings where read_at > $1 order by github_id, label, read_at",
      [since],
    ),
    spansSince(db, since),
  ]);
  const over = now.getTime() - LEAST_LEFT_MINUTES * 60_000;
  const history = new Map<string, { readings: Reading[]; spans: Span[] }>();
  const of = (key: string) => history.get(key) ?? history.set(key, { readings: [], spans: [] }).get(key)!;
  for (const row of readings) of(paceKey(Number(row.github_id), row.label)).readings.push({ at: new Date(row.read_at), session: Number(row.session_percent) });
  for (const row of spans) {
    const finished = new Date(row.last_seen_at).getTime() < over;
    of(paceKey(Number(row.account_github_id), row.account_label)).spans.push({ ...spanOf(row, now, finished), finished });
  }
  const expected = learn(history);
  learned.set(keptOn, { at: now.getTime(), expected });
  return expected;
}

/**
 * Every account's pace now, read from its fresh meter reading (within `freshMinutes`), the starts running in it
 * (session-ties.ts RUNNING_STARTS) and its usage history since the oldest of them began. Every read goes through `db`
 * (a transaction's, when the caller is in one); the learned figures are kept for LEARN_EVERY_MS under `keptOn`, which a
 * caller in a transaction sets to the console's own database, so they are not worked out again for every start.
 */
export async function readPacing(db: Db, now: Date, freshMinutes: number, keptOn: Db = db): Promise<Pacing> {
  const [expected, { rows: read }, { rows: running }] = await Promise.all([
    learnFrom(db, now, keptOn),
    // The fresh readings and the stored settings in one read: the setting is the row with no account.
    db.query<{ github_id: string | number | null; label: string | null; limits: unknown }>(
      "select github_id, label, limits from console.account_meters where read_at > $1 union all select null, null, value from console.settings where key = $2",
      [new Date(now.getTime() - freshMinutes * 60_000), METER_STOPS_KEY],
    ),
    db.query<{ id: string | number; kind: string; account_github_id: string | number; account_label: string; created_at: Stamp; taken_at: Stamp | null; resumes: string | null; depth: string | null; state: string | null }>(
      `select r.*, s.taken_at, s.resumes, s.depth from (${RUNNING_STARTS}) r join console.agent_starts s on s.id = r.id`,
      runningCutoffs(now),
    ),
  ]);
  const setting = read.find((row) => row.github_id === null);
  const meters = read.flatMap((row) => (row.github_id !== null && row.label !== null ? [{ github_id: row.github_id, label: row.label, limits: row.limits as MeterLimit[] }] : []));
  const stored = setting?.limits;
  const stops = setting ? meterStopsOf(stored) : { ...DEFAULT_METER_STOPS };
  const oldest = running.reduce((at, row) => Math.min(at, new Date(row.taken_at ?? row.created_at).getTime()), now.getTime());
  const [{ rows: readings }, { rows: others }] = running.length
    ? await Promise.all([
        db.query<{ github_id: string | number; label: string; read_at: Stamp; session_percent: number }>(
          // The reading just before the oldest start too, so its first rise is counted.
          "with b as (select github_id, label, max(read_at) as at from console.account_meter_readings where read_at <= $1 group by github_id, label) " +
            "select r.github_id, r.label, r.read_at, r.session_percent from console.account_meter_readings r left join b on b.github_id = r.github_id and b.label = r.label " +
            "where r.read_at >= coalesce(b.at, $1) order by r.github_id, r.label, r.read_at",
          [new Date(oldest)],
        ),
        // The starts that ran beside them and have finished: they share the same rises, so the running ones are not given theirs.
        spansSince(db, new Date(oldest)),
      ])
    : [{ rows: [] }, { rows: [] }];
  const runningIds = new Set(running.map((row) => Number(row.id)));
  const paces = new Map<string, Pace>();
  for (const meter of meters) {
    const key = paceKey(Number(meter.github_id), meter.label);
    const session = (Array.isArray(meter.limits) ? meter.limits : []).find((one) => one.kind === "session");
    if (!session) continue;
    const reset = session.resetsAt ? new Date(session.resetsAt) : null;
    const resetsAt = reset && Number.isFinite(reset.getTime()) && reset > now ? reset : null;
    const here = running.filter((row) => paceKey(Number(row.account_github_id), row.account_label) === key);
    const spans = here.map((row) => ({ id: Number(row.id), kind: paceKind(row.kind, row.resumes, row.depth), from: new Date(row.taken_at ?? row.created_at), to: now, waiting: row.state === "waiting_for_review" }));
    const history = readings.filter((row) => paceKey(Number(row.github_id), row.label) === key).map((row) => ({ at: new Date(row.read_at), session: Number(row.session_percent) }));
    const beside = others.filter((row) => !runningIds.has(Number(row.id)) && paceKey(Number(row.account_github_id), row.account_label) === key).map((row) => spanOf(row, now, true));
    const used = attribute(history, [...spans, ...beside]);
    // Use counted only once a window is running: a reading with no reset says nothing has been used since the last.
    const percent = resetsAt ? session.percent : 0;
    const needed = spans.reduce((sum, span) => sum + stillNeeded({ ...span, used: used.get(span.id) ?? 0 }, expected, resetsAt, now), 0);
    paces.set(key, { used: percent, resetsAt, needed: Math.round(needed), running: spans.length });
  }
  return { paces, expected, stops, keepRoom: keepsRoom(stored) };
}

