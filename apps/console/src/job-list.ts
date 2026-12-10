/**
 * The scheduled jobs the console knows (#7584), and when each is due. Their own module, with nothing imported but the
 * owner's time zone, so starts.ts (which answers a job's steps) and jobs.ts (which queues its runs) share one list.
 *
 * A job is defined here, in code: its name, the skill its agent follows, and its default days and time. The owner
 * turns it on and moves its days and time in Settings › Jobs (console.jobs, 0045). Its steps are fixed text, as every
 * kind's are (starts.ts START_STEPS): never from the database, never from anything a person typed.
 */

import { wallIn } from "./day.js";

export interface JobDefinition {
  slug: string;
  name: string;
  /** One line on what it does, as Settings shows it. */
  does: string;
  /** The skill its agent follows, at `.claude/skills/<skill>/SKILL.md`. */
  skill: string;
  /** 0 (Sunday) to 6; empty is every day. */
  weekdays: readonly number[];
  /** Minutes after midnight in the owner's time zone. */
  atMinute: number;
}

/**
 * Backlog grooming first (Paul, 2026-12-10). Sunday 21:07 in the owner's zone by default: the Board Sweep's slot, whose
 * triage phase it takes over.
 */
export const JOBS: readonly JobDefinition[] = [
  {
    slug: "backlog-grooming",
    name: "Backlog grooming",
    does: "Closes duplicates and done-but-open issues, sets priority, area, epic and state in the epic order, fixes stale Blocked by lines, and posts a summary on the jobs ledger.",
    skill: "backlog-grooming",
    weekdays: [0],
    atMinute: 21 * 60 + 7,
  },
];

export const scheduledJobOf = (slug: string | null | undefined): JobDefinition | null => JOBS.find((job) => job.slug === slug) ?? null;

/** "Backlog grooming": a job's name, or its slug where the code no longer knows it. */
export const jobName = (slug: string) => scheduledJobOf(slug)?.name ?? slug;

const WEEKDAY_WORDS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** "21:07". */
export const clockOf = (atMinute: number) => `${String(Math.floor(atMinute / 60)).padStart(2, "0")}:${String(atMinute % 60).padStart(2, "0")}`;

/** "Sundays at 21:07", or "Every day at 08:07". */
export function scheduleWords(schedule: { weekdays: readonly number[]; atMinute: number }): string {
  const days = [...new Set(schedule.weekdays)].sort((a, b) => a - b);
  const when = days.length === 0 || days.length === 7 ? "Every day" : days.map((day) => `${WEEKDAY_WORDS[day] ?? "?"}s`).join(", ");
  return `${when} at ${clockOf(schedule.atMinute)}`;
}

const DAY_MS = 86_400_000;

/**
 * The moment the owner's clock reads `atMinute` on the calendar day that `wallDay` (a wall time written as UTC, day.ts
 * `wallIn`) falls on. Worked out from that day's own offset, read twice for a day the clocks change. A time the clocks
 * skip (02:30 on the spring change) lands an hour later; one they repeat lands on its first pass.
 */
function momentOn(wallDay: number, atMinute: number): Date {
  const wall = Math.floor(wallDay / DAY_MS) * DAY_MS + atMinute * 60_000;
  const ahead = (at: number) => wallIn(new Date(at)) - at;
  return new Date(wall - ahead(wall - ahead(wall)));
}

/**
 * The newest due time at or before `now`: the latest moment on one of the job's days at its time, in the owner's zone.
 * Null only for a schedule no day matches, which the settings refuse.
 */
export function latestDue(schedule: { weekdays: readonly number[]; atMinute: number }, now: Date): Date | null {
  const days = new Set(schedule.weekdays.length ? schedule.weekdays : [0, 1, 2, 3, 4, 5, 6]);
  const today = wallIn(now);
  for (let back = 0; back <= 7; back += 1) {
    const wallDay = today - back * DAY_MS;
    if (!days.has(new Date(wallDay).getUTCDay())) continue;
    const at = momentOn(wallDay, schedule.atMinute);
    if (at.getTime() <= now.getTime()) return at;
  }
  return null;
}

/** The next due time after `now`. */
export function nextDue(schedule: { weekdays: readonly number[]; atMinute: number }, now: Date): Date | null {
  const days = new Set(schedule.weekdays.length ? schedule.weekdays : [0, 1, 2, 3, 4, 5, 6]);
  const today = wallIn(now);
  for (let ahead = 0; ahead <= 8; ahead += 1) {
    const wallDay = today + ahead * DAY_MS;
    if (!days.has(new Date(wallDay).getUTCDay())) continue;
    const at = momentOn(wallDay, schedule.atMinute);
    if (at.getTime() > now.getTime()) return at;
  }
  return null;
}
