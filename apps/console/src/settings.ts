/**
 * The console's own settings: what the owner may tighten from the Settings
 * page without a deploy (#6884): the two times of the
 * stuck rule (facts.ts `stuckOf`, stalls.ts) and when the rule arrived, and how many
 * agents the start queue runs at once (queue.ts, #7018). Also the usage meter's
 * stop lines and pacing switch (meter.ts, pacing.ts, #7467), drawn on Health › Agents
 * and edited in Settings › Pacing.
 *
 * A key with no row reads as its default here, so a fresh database, or one a
 * test made, behaves the same as the seeded one. Only the owner writes one,
 * and every write is a row in the audit log.
 */

import { audit, type Actor } from "./audit.js";
import type { Db } from "./db.js";
import { DEFAULT_FLAG_HOURS, type FlagTimes } from "./facts.js";
import { NotAllowed, NotValid } from "./github-act.js";

/** The stuck rule's times as stored (facts.ts `FlagTimes` says what each is). */
export type StallSettings = FlagTimes;

/**
 * How many starts one account takes in an hour (Paul, 2026-12-06, #7018). Anthropic allows a
 * task 30 fires an hour, shared with its Run now button and one-shot re-arms, which the console
 * does not count: 25 leaves those 5.
 */
export const STARTS_AN_HOUR = 25;

export const DEFAULT_RELEASE_HOURS = 12;
/** The shortest and longest a person may set either time to. */
export const HOURS_LEAST = 1;
export const HOURS_MOST = 24 * 14;

const KEYS = { flagHours: "stall_flag_hours", releaseHours: "stall_release_hours", ruleSince: "stall_rule_since" } as const;

const hoursOf = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) && value >= HOURS_LEAST && value <= HOURS_MOST ? value : fallback);

/** The stall settings as stored, each one its default where no usable row is. */
export async function stallSettings(db: Db): Promise<StallSettings> {
  const { rows } = await db.query<{ key: string; value: unknown }>("select key, value from console.settings where key = any($1::text[])", [Object.values(KEYS)]);
  const stored = new Map(rows.map((row) => [row.key, row.value]));
  const since = stored.get(KEYS.ruleSince);
  const sinceDate = typeof since === "string" ? new Date(since) : null;
  return {
    flagHours: hoursOf(stored.get(KEYS.flagHours), DEFAULT_FLAG_HOURS),
    releaseHours: hoursOf(stored.get(KEYS.releaseHours), DEFAULT_RELEASE_HOURS),
    // With no row, the rule has always been there: nothing is held back for a first week.
    ruleSince: sinceDate && !Number.isNaN(sinceDate.getTime()) ? sinceDate : new Date(0),
  };
}

/**
 * Records when the stuck rule arrived, the first time it runs; a
 * later call leaves the first time as it is. No migration seeds it, because
 * a restore only fills empty tables (backup.ts).
 */
export async function noteRuleArrived(db: Db, now: Date): Promise<void> {
  await db.query("insert into console.settings (key, value, set_at) values ($1, to_jsonb($2::text), $3) on conflict (key) do nothing", [KEYS.ruleSince, now.toISOString(), now]);
}

/** Reads one number of hours from a form field, or says why it cannot be taken. */
export function parseHours(text: string, what: string): number {
  const value = Number(text.trim());
  if (!text.trim() || !Number.isInteger(value)) throw new NotValid(`${what} is not a whole number of hours.`);
  if (value < HOURS_LEAST || value > HOURS_MOST) throw new NotValid(`${what} must be between ${HOURS_LEAST} and ${HOURS_MOST} hours.`);
  return value;
}

/** Sets the two stall times. Only the owner may; the release time must come after the flag time. */
export async function setStallHours(db: Db, by: Actor & { owner: boolean }, hours: { flagHours: number; releaseHours: number }, now: Date): Promise<void> {
  if (!by.owner) throw new NotAllowed("Only the owner changes the console's settings.");
  const flag = hoursOf(hours.flagHours, Number.NaN);
  const release = hoursOf(hours.releaseHours, Number.NaN);
  if (Number.isNaN(flag) || Number.isNaN(release)) throw new NotValid(`Each time must be between ${HOURS_LEAST} and ${HOURS_MOST} hours.`);
  if (release <= flag) throw new NotValid("An issue is released after it is flagged, so the release time must be longer than the flag time.");
  await db.query(
    "insert into console.settings (key, value, set_by_login, set_at) values ($1, to_jsonb($2::int), $5, $6), ($3, to_jsonb($4::int), $5, $6) " +
      "on conflict (key) do update set value = excluded.value, set_by_login = excluded.set_by_login, set_at = excluded.set_at",
    [KEYS.flagHours, flag, KEYS.releaseHours, release, by.login, now],
  );
  await audit(db, "settings_set", by, { stall_flag_hours: flag, stall_release_hours: release });
}

// ── The start queue ──────────────────────────────────────────────────────────

/** How many agents run at once across every account when nobody has set it (#7018, queue.ts). */
export const DEFAULT_AT_A_TIME = 5;
/** The fewest and most "At a time" may be set to: the most is one account's hour (STARTS_AN_HOUR, below). */
export const AT_A_TIME_LEAST = 1;
export const AT_A_TIME_MOST = STARTS_AN_HOUR;
const AT_A_TIME_KEY = "queue_at_a_time";

const atATimeOf = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= AT_A_TIME_LEAST && value <= AT_A_TIME_MOST ? value : DEFAULT_AT_A_TIME);

/** How many agents the queue lets run at once: the stored number, or DEFAULT_AT_A_TIME where none usable is. */
export async function atATime(db: Db): Promise<number> {
  const { rows } = await db.query<{ value: unknown }>("select value from console.settings where key = $1", [AT_A_TIME_KEY]);
  return atATimeOf(rows[0]?.value);
}

/** Reads "At a time" from a form field, or says why it cannot be taken. */
export function parseAtATime(text: string): number {
  const value = Number(text.trim());
  if (!text.trim() || !Number.isInteger(value) || value < AT_A_TIME_LEAST || value > AT_A_TIME_MOST)
    throw new NotValid(`At a time must be a whole number from ${AT_A_TIME_LEAST} to ${AT_A_TIME_MOST}.`);
  return value;
}

/** Sets "At a time". Only the owner may, and the write is audited. */
export async function setAtATime(db: Db, by: Actor & { owner: boolean }, value: number, now: Date): Promise<void> {
  if (!by.owner) throw new NotAllowed("Only the owner changes the console's settings.");
  if (atATimeOf(value) !== value) throw new NotValid(`At a time must be a whole number from ${AT_A_TIME_LEAST} to ${AT_A_TIME_MOST}.`);
  await db.query(
    "insert into console.settings (key, value, set_by_login, set_at) values ($1, to_jsonb($2::int), $3, $4) " +
      "on conflict (key) do update set value = excluded.value, set_by_login = excluded.set_by_login, set_at = excluded.set_at",
    [AT_A_TIME_KEY, value, by.login, now],
  );
  await audit(db, "settings_set", by, { queue_at_a_time: value });
}

// ── The usage meter's stop lines ─────────────────────────────────────────────

/**
 * From how much of an account's 5-hour window and of its week no new agent starts in it (meter.ts `fullUntil`, #7467):
 * what already runs there keeps the rest. Paul, 2026-12-09: "we should probably prevent new agents on an account when within
 * a certain range 95% for weekly and 85% for 5 hour", and "this is a setting we should codify too".
 */
export interface MeterStops {
  session: number;
  weekly: number;
}
/**
 * 95% of both since pacing (#7467; Paul, 2026-12-09, the pacing page picked as drawn: "replaces today's 85% line, which held
 * starts too early"): a start goes only where it can finish under the 5-hour line (pacing.ts), so the line itself can be high.
 */
export const DEFAULT_METER_STOPS: Readonly<MeterStops> = { session: 95, weekly: 95 };
/** The lowest and highest either stop line may be set to, in percent. */
export const METER_STOP_LEAST = 50;
export const METER_STOP_MOST = 100;
export const METER_STOPS_KEY = "meter_stops";

const stopOf = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= METER_STOP_LEAST && value <= METER_STOP_MOST ? value : fallback;

/** The stop lines from a stored value, each its default where it holds no usable one. */
export function meterStopsOf(stored: unknown): MeterStops {
  const value = (stored && typeof stored === "object" ? stored : {}) as { session?: unknown; weekly?: unknown };
  return { session: stopOf(value.session, DEFAULT_METER_STOPS.session), weekly: stopOf(value.weekly, DEFAULT_METER_STOPS.weekly) };
}

/** The stop lines as stored, each its default where no usable value is. */
export async function meterStops(db: Db): Promise<MeterStops> {
  const { rows } = await db.query<{ value: unknown }>("select value from console.settings where key = $1", [METER_STOPS_KEY]);
  return meterStopsOf(rows[0]?.value);
}

/**
 * Sets the stop lines, and whether pacing keeps room for running agents to finish (pacing.ts; on unless turned off). Only
 * the owner may, and the write is audited; the meter reader uses the lines from its next round.
 */
export async function setMeterStops(db: Db, by: Actor & { owner: boolean }, value: MeterStops & { keepRoom?: boolean }, now: Date): Promise<void> {
  if (!by.owner) throw new NotAllowed("Only the owner changes the console's settings.");
  if (stopOf(value.session, -1) !== value.session || stopOf(value.weekly, -1) !== value.weekly)
    throw new NotValid(`Each stop line must be a whole percent from ${METER_STOP_LEAST} to ${METER_STOP_MOST}.`);
  await db.query(
    "insert into console.settings (key, value, set_by_login, set_at) values ($1, $2::jsonb, $3, $4) " +
      "on conflict (key) do update set value = excluded.value, set_by_login = excluded.set_by_login, set_at = excluded.set_at",
    [METER_STOPS_KEY, JSON.stringify({ session: value.session, weekly: value.weekly, keepRoom: value.keepRoom !== false }), by.login, now],
  );
  await audit(db, "settings_set", by, { meter_stop_session: value.session, meter_stop_weekly: value.weekly, keep_room: value.keepRoom !== false });
}

/** The stop lines and whether pacing keeps room for running agents (pacing.ts `keepsRoom`), as Settings draws them. */
export async function pacingSettings(db: Db): Promise<MeterStops & { keepRoom: boolean }> {
  const { rows } = await db.query<{ value: unknown }>("select value from console.settings where key = $1", [METER_STOPS_KEY]);
  return { ...meterStopsOf(rows[0]?.value), keepRoom: keepsRoom(rows[0]?.value) };
}

/** Whether pacing keeps room for running agents to finish (pacing.ts): on unless the owner turned it off. */
export const keepsRoom = (stored: unknown) => !(stored && typeof stored === "object" && (stored as { keepRoom?: unknown }).keepRoom === false);

/** The pacing switch as Settings' form sends it: 1 on, 0 off. */
export function parseKeepRoom(text: string): boolean {
  if (text === "1") return true;
  if (text === "0") return false;
  throw new NotValid("Keep room is On or Off.");
}
