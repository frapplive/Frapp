import { eventIsDated, type EventTimingFields } from "./event-timing";

/**
 * Study hours (#8758): the limits and the arithmetic the API, the web app and
 * the phone share. What an hour is and who sees what:
 * `spec/behavior/study-hours.md`.
 */

/**
 * How long the solo timer runs before it stops itself. Someone who forgets it
 * gets this much and no more; a longer day is a second session.
 */
export const STUDY_TIMER_MAX_MINUTES = 180;

/** The most study time one mark at an event can give: 12 hours. */
export const STUDY_MARK_MINUTES_MAX = 720;

/** The most hours a member can be set to owe: 500, in minutes. */
export const STUDY_REQUIREMENT_MINUTES_MAX = 500 * 60;

/** How many members one save can set hours for. */
export const STUDY_REQUIREMENT_MEMBERS_MAX = 200;

/** Every week, or one amount by a date. */
export const STUDY_REQUIREMENT_KINDS = ["weekly", "once"] as const;
export type StudyRequirementKind = (typeof STUDY_REQUIREMENT_KINDS)[number];

/** What an event with no length of its own gives: one hour. */
const DEFAULT_SESSION_MINUTES = 60;

/**
 * The study time being Here at `event` gives before a host changes it: the
 * whole session, start to end. An event set by day has no length, so it gives
 * an hour.
 */
export function studySessionMinutes(
  event: EventTimingFields & { start_time: string; end_time: string },
): number {
  if (eventIsDated(event)) return DEFAULT_SESSION_MINUTES;
  const minutes = Math.round(
    (Date.parse(event.end_time) - Date.parse(event.start_time)) / 60_000,
  );
  if (!Number.isFinite(minutes) || minutes < 1) return DEFAULT_SESSION_MINUTES;
  return Math.min(minutes, STUDY_MARK_MINUTES_MAX);
}

/**
 * The amounts a host picks from beside a name: every half hour up to the
 * whole session, and the whole session itself.
 */
export function studyMarkChoices(sessionMinutes: number): number[] {
  const choices: number[] = [];
  for (let m = 30; m < sessionMinutes; m += 30) choices.push(m);
  // A long day would be a long menu, so past four hours it steps by the hour.
  const listed =
    sessionMinutes > 240 ? choices.filter((m) => m % 60 === 0) : choices;
  return [...listed, sessionMinutes];
}

/** Whether `minutes` is an amount a member can be set to owe. */
export function isStudyRequirementMinutes(minutes: unknown): boolean {
  return (
    typeof minutes === "number" &&
    Number.isInteger(minutes) &&
    minutes >= 1 &&
    minutes <= STUDY_REQUIREMENT_MINUTES_MAX
  );
}
