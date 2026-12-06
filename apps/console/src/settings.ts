/**
 * The console's own settings: what the owner may tighten from the Settings
 * page without a deploy (#6884): the two times of the
 * stalled-claim rule (stalls.ts) and when the rule arrived, and how many
 * agents the start queue runs at once (queue.ts, #7018).
 *
 * A key with no row reads as its default here, so a fresh database, or one a
 * test made, behaves the same as the seeded one. Only the owner writes one,
 * and every write is a row in the audit log.
 */

import { audit, type Actor } from "./audit.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid } from "./github-act.js";
import { STARTS_AN_HOUR } from "./starts.js";

export interface StallSettings {
  /** An issue held this long with no activity is flagged as stalled. */
  flagHours: number;
  /** And held this long is released back to the backlog. */
  releaseHours: number;
  /** When the rule arrived: an issue already quiet before it is flagged only, for its first week. */
  ruleSince: Date;
}

export const DEFAULT_FLAG_HOURS = 3;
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
 * Records when the stalled-claim rule arrived, the first time it runs; a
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
/** The fewest and most "At a time" may be set to: the most is one account's hour (starts.ts STARTS_AN_HOUR). */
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
