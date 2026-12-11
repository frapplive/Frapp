/**
 * The scheduled jobs the console knows (#7584), and when each is due. Their own module, with nothing imported but the
 * owner's time zone, so starts.ts (which answers a job's steps) and jobs.ts (which queues its runs) share one list.
 *
 * A job is defined here, in code: its name, the skill its agent follows, and its default days and time. The owner
 * turns it on and moves its days and time in Settings › Jobs (console.jobs, 0045). Its steps are fixed text, as every
 * kind's are (starts.ts START_STEPS): never from the database, never from anything a person typed.
 */

import { momentAt, wallIn } from "./day.js";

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
 * In the order they run on a Sunday night, in the owner's zone by default (Paul, 2026-12-10). The Board Sweep keeps the
 * routine's slot, 21:07, and files into triage; grooming follows at 22:37 and sorts what it filed, having taken over the
 * sweep's Backlog batch (issue-triage Pass B). No two jobs share a default time.
 */
export const JOBS: readonly JobDefinition[] = [
  {
    slug: "board-sweep",
    name: "Board Sweep",
    does: "Harvests what last week's pull requests left for a person, keeps the agents' suggestions current and files a few new ones, finds what Frapp Intelligence's suggestions keep getting wrong, triages the inbox, and posts its report on the jobs ledger.",
    skill: "board-sweep",
    weekdays: [0],
    atMinute: 21 * 60 + 7,
  },
  {
    slug: "backlog-grooming",
    name: "Backlog grooming",
    does: "Sorts every open issue into the eight bucket epics, closes duplicates, done-but-open and stale issues, sets priority, area and state in the bucket order, returns stale claims, fixes stale Blocked by lines, and posts a summary with per-bucket counts on the jobs ledger.",
    skill: "backlog-grooming",
    weekdays: [0],
    atMinute: 22 * 60 + 37,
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

/** The moment the owner's clock reads `atMinute` on the calendar day `wallDay` (a wall time written as UTC) falls on. */
const momentOn = (wallDay: number, atMinute: number): Date => momentAt(Math.floor(wallDay / DAY_MS) * DAY_MS + atMinute * 60_000);

/** The days a schedule runs on: its own, or every day for an empty list. */
const daysOf = (weekdays: readonly number[]) => new Set(weekdays.length ? weekdays : EVERY_DAY);
export const EVERY_DAY: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/**
 * The newest due time at or before `now`: the latest moment on one of the job's days at its time, in the owner's zone.
 * Null only for a schedule no day matches, which the settings refuse.
 */
export function latestDue(schedule: { weekdays: readonly number[]; atMinute: number }, now: Date): Date | null {
  const days = daysOf(schedule.weekdays);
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
  const days = daysOf(schedule.weekdays);
  const today = wallIn(now);
  for (let ahead = 0; ahead <= 8; ahead += 1) {
    const wallDay = today + ahead * DAY_MS;
    if (!days.has(new Date(wallDay).getUTCDay())) continue;
    const at = momentOn(wallDay, schedule.atMinute);
    if (at.getTime() > now.getTime()) return at;
  }
  return null;
}
