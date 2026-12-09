/**
 * The meter reader (#7467; Paul, 2026-12-08: "Read the real meter"). Every few
 * minutes it reads each signed-in Claude account's own usage meter through the
 * CLI (claude-cli.ts) and keeps the reading in `console.account_meters`
 * (migrations/0039). Starting reads it (starts.ts `readAccounts`, facts.ts
 * `meterFull`): an account whose 5-hour use or weekly use is at its stop line
 * or more (settings.ts `meterStops`: 95% of each unless the owner set others; pacing.ts keeps room below it) takes no new start
 * until the latest reset among its full windows, so what already runs in it has
 * the rest (Paul, 2026-12-09: "prevent new agents on an account when within a certain range 95% for weekly and 85% for 5 hour").
 *
 * The reading is its own fact. `console.account_limits` keeps what an agent, a
 * 429 or a person said, and the meter never writes or lifts it: those marks
 * drive the Paused tile, putting untaken starts back in line and the stall
 * rules, and each has its own reason to stand.
 *
 * A weekly window scoped to one model (Fable) never holds an account: starts
 * run on the default model. An account with no sign-in has no reading, and the
 * old signals alone speak for it.
 */

import { CliProblem, type Cli, type MeterLimit } from "./claude-cli.js";
import { audit } from "./audit.js";
import type { Db } from "./db.js";
import { DEFAULT_METER_STOPS, meterStops, type MeterStops } from "./settings.js";

/**
 * How often every account's meter is read: each minute (Paul, 2026-12-09: "every 1 minute, if it's really cheap"). A
 * read is one small HTTPS request, no model call. An account whose meter answers 429 is left for `BACK_OFF_MS`.
 */
export const METER_EVERY_MS = 60_000;

/** How long an account whose meter said "too many requests" is left before it is read again. */
export const BACK_OFF_MS = 5 * 60_000;

/** A full window with no reset time, or one already past, holds this long: past the next rounds, however slow. */
export const HOLD_UNKNOWN_MS = 5 * 60_000;

/** When the account has room again, or null when it has room now. */
export function fullUntil(limits: readonly MeterLimit[], now: Date, stops: MeterStops = DEFAULT_METER_STOPS): Date | null {
  let until: Date | null = null;
  for (const limit of limits) {
    const full = (limit.kind === "session" && limit.percent >= stops.session) || (limit.kind === "weekly_all" && limit.percent >= stops.weekly);
    if (!full) continue;
    const reset = limit.resetsAt ? new Date(limit.resetsAt) : null;
    // A full window with no reset time, or one already past, holds until the next read.
    const at = reset && Number.isFinite(reset.getTime()) && reset > now ? reset : new Date(now.getTime() + HOLD_UNKNOWN_MS);
    if (!until || at > until) until = at;
  }
  return until;
}

/**
 * When the account is truly out (a 5-hour or weekly window at 100%), or null while it has any use left. Past its stop
 * line an account takes no new start, but what runs in it still works; only out does it pause (#7467).
 */
export const outUntil = (limits: readonly MeterLimit[], now: Date): Date | null => fullUntil(limits, now, { session: 100, weekly: 100 });

export interface MeterRead {
  account: string;
  /** "full" until a time, "room", or "unread" and why. */
  state: "full" | "room" | "unread";
  until?: string;
  why?: string;
  /** The 5-hour and weekly percents read, whole: the rows draw them, so a change is news to the open pages. */
  session?: number;
  weekly?: number;
}

// Down, never up, like the rows' bars: 94.6% is under a 95% stop line in both.
const percentOf = (limits: readonly MeterLimit[], kind: string) => Math.floor(limits.find((one) => one.kind === kind)?.percent ?? 0);

/** A reading is kept in the usage history when a percent moved, and at least this often when none did. */
export const HISTORY_EVERY_MS = 30 * 60_000;
/** How long the usage history keeps a reading. */
export const HISTORY_DAYS = 14;

const clampPercent = (value: number) => Math.min(100, Math.max(0, value));

/**
 * Keeps the reading in the account's usage history (console.account_meter_readings), which the rows' Usage dialog
 * draws, and drops what is older than HISTORY_DAYS. Only a move, or HISTORY_EVERY_MS with none, adds a row.
 */
async function keepReading(db: Db, account: { githubId: number; label: string }, used: { session: number; weekly: number }, now: Date): Promise<void> {
  const session = clampPercent(used.session);
  const weekly = clampPercent(used.weekly);
  await db.query(
    "insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) select $1, $2, $3, $4, $5 " +
      "where not exists (select 1 from (select session_percent, weekly_percent, read_at from console.account_meter_readings where github_id = $1 and label = $2 order by read_at desc limit 1) l " +
      "where l.session_percent = $4 and l.weekly_percent = $5 and l.read_at > $6) on conflict do nothing",
    [account.githubId, account.label, now, session, weekly, new Date(now.getTime() - HISTORY_EVERY_MS)],
  );
  // Every account's, so one that stopped reading loses its old readings too.
  await db.query("delete from console.account_meter_readings where read_at < $1", [new Date(now.getTime() - HISTORY_DAYS * 86_400_000)]);
}

/** An account's usage history, oldest first: what the rows' Usage dialog draws. */
export async function meterHistory(db: Db, account: { githubId: number; label: string }, now: Date): Promise<{ at: Date; session: number; weekly: number }[]> {
  const { rows } = await db.query<{ read_at: Date | string; session_percent: number; weekly_percent: number }>(
    "select read_at, session_percent, weekly_percent from console.account_meter_readings where github_id = $1 and label = $2 and read_at > $3 order by read_at",
    [account.githubId, account.label, new Date(now.getTime() - HISTORY_DAYS * 86_400_000)],
  );
  return rows.map((row) => ({ at: new Date(row.read_at), session: Number(row.session_percent), weekly: Number(row.weekly_percent) }));
}

/** Accounts whose meter said "too many requests", and when each is read again. */
const backedOff = new Map<string, number>();

/**
 * Reads every account's meter once and keeps each reading. One account's
 * failure never stops the others. An account with no sign-in is skipped; one
 * whose meter cannot be read keeps its last reading, which starting stops
 * trusting once it is old.
 */
export async function readMeters(db: Db, cli: Cli, accounts: readonly { githubId: number; label: string }[], now: Date, asked = false): Promise<MeterRead[]> {
  if (!cli.installed()) return [];
  const stops = await meterStops(db);
  const read: MeterRead[] = [];
  for (const account of accounts) {
    const key = `${account.githubId}:${account.label}`;
    // A person's Connect asks at once, back-off or not: their new sign-in is what is being tried.
    const resting = backedOff.get(key);
    if (resting && resting > now.getTime() && !asked) continue;
    backedOff.delete(key);
    try {
      // A renewal is kept in the audit log: whether the CLI renewed the sign-in, and how, is read there (#7467).
      let renewed: string | null = null;
      const limits = await cli.meter(account, (how) => (renewed = how));
      if (renewed) await audit(db, "claude_renewed", null, { account: account.label, how: renewed });
      if (!limits) {
        // No sign-in kept. A reading left from one that is gone is removed, and the pages told, so the row offers Connect.
        const { rows: gone } = await db.query("delete from console.account_meters where github_id = $1 and label = $2 returning 1", [account.githubId, account.label]);
        if (gone.length) read.push({ account: account.label, state: "unread", why: "Its sign-in is no longer kept on the machine." });
        continue;
      }
      // An answer without the two windows that decide room is no reading: taken as one, it would say the account has room.
      if (!limits.some((one) => one.kind === "session") || !limits.some((one) => one.kind === "weekly_all")) {
        read.push({ account: account.label, state: "unread", why: `The usage meter's answer has no 5-hour or no weekly window (it has: ${limits.map((one) => one.kind).join(", ") || "none"}).` });
        continue;
      }
      const until = fullUntil(limits, now, stops);
      await db.query(
        "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, $3, $4, $5::jsonb) " +
          "on conflict (github_id, label) do update set read_at = excluded.read_at, full_until = excluded.full_until, limits = excluded.limits",
        [account.githubId, account.label, now, until, JSON.stringify(limits)],
      );
      // A Disconnect pressed while the meter was being asked has removed the sign-in, and its reading with it: the reading
      // just kept would bring the account back (the round asks outside the account's turn, for up to 15 seconds).
      if (!(await cli.signedIn(account))) {
        await db.query("delete from console.account_meters where github_id = $1 and label = $2", [account.githubId, account.label]);
        continue;
      }
      const used = { session: percentOf(limits, "session"), weekly: percentOf(limits, "weekly_all") };
      await keepReading(db, account, used, now);
      read.push(until ? { account: account.label, state: "full", until: until.toISOString(), ...used } : { account: account.label, state: "room", ...used });
    } catch (error) {
      if (error instanceof CliProblem && error.message.includes("HTTP 429")) backedOff.set(key, now.getTime() + BACK_OFF_MS);
      // A CliProblem never carries the token; anything else is named by its kind alone for the same reason.
      read.push({ account: account.label, state: "unread", why: error instanceof CliProblem ? error.message : error instanceof Error ? error.name : "error" });
    }
  }
  return read;
}

/** Two holds this close are the same: a full window with no reset time is held to the next read, which moves every round. */
const SAME_UNTIL_MS = 2 * METER_EVERY_MS;
const sameUntil = (a?: string, b?: string) => a === b || (a !== undefined && b !== undefined && Math.abs(Date.parse(a) - Date.parse(b)) <= SAME_UNTIL_MS);

/**
 * True when two rounds of readings say the same of every account: the pages need no word of it. A round with an account
 * it could not read is never the same: that account's reading goes stale while nothing else changes, and the rows must
 * come to say so (Reconnect).
 */
export const sameReads = (a: readonly MeterRead[], b: readonly MeterRead[]) =>
  a.length === b.length &&
  a.every((one, i) => {
    const other = b[i];
    return one.state !== "unread" && one.account === other?.account && one.state === other.state && sameUntil(one.until, other.until) && one.session === other.session && one.weekly === other.weekly;
  });
