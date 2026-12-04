import {
  addMinutesToTime,
  localIsoDate,
  timeSpanMinutes,
} from "@repo/formatting";
import { localDateTimeToIso, type EventInput } from "./dispatch";
import type { EventFormPrefill } from "./integrations";

/**
 * The composer's quick Event form (#3983, and the new chat's plus, #6450
 * step 3c): the four things every event needs, its name, its day, when it
 * starts and when it ends, as Google Calendar's quick create asks for. Both
 * web's forms read their draft and its end here. The check is the new
 * form's; today's form keeps its own words and its per-field focus until
 * the cutover deletes it.
 *
 * Location and points come only from a typed `/event`; the form has no field
 * for them, but carries them to the post so nothing typed is dropped.
 */
export interface EventQuickDraft {
  name: string;
  /** `YYYY-MM-DD` */
  date: string;
  /** `HH:MM` */
  startTime: string;
  endTime: string;
  location?: string;
  pointValue?: number;
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * A blank draft: today, from the next whole hour for an hour, as Google
 * Calendar's quick create starts. Late in the evening that runs past
 * midnight, so it starts tomorrow at 9 instead.
 */
export function eventQuickDraftFrom(
  prefill: EventFormPrefill = {},
  now: Date = new Date(),
): EventQuickDraft {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  if (start.getHours() >= 23 || start.getDate() !== now.getDate()) {
    start.setTime(now.getTime());
    start.setDate(start.getDate() + 1);
    start.setHours(9, 0, 0, 0);
  }
  const startTime = `${pad(start.getHours())}:00`;
  const endTime = `${pad(start.getHours() + 1)}:00`;
  return {
    name: prefill.name ?? "",
    date: prefill.date ?? localIsoDate(start),
    startTime: normalizeTime(prefill.startTime) ?? startTime,
    endTime: normalizeTime(prefill.endTime) ?? endTime,
    ...(prefill.location ? { location: prefill.location } : {}),
    ...(prefill.pointValue !== undefined
      ? { pointValue: prefill.pointValue }
      : {}),
  };
}

/** `9:00` → `09:00`, the time field's value. */
function normalizeTime(time: string | undefined): string | undefined {
  if (!time) return undefined;
  const [hours = "", minutes = ""] = time.split(":");
  return `${hours.padStart(2, "0")}:${minutes}`;
}

/** A first start's end: an hour on, as a calendar's quick create fills it. */
const FIRST_LENGTH_MINUTES = 60;

/** Minutes from `HH:MM` to midnight: the quick event ends the day it starts. */
export function minutesLeftInDay(time: string): number {
  return 24 * 60 - timeSpanMinutes("00:00", time);
}

/**
 * The end when the start moves to `startTime`: it keeps the event's length,
 * as Google Calendar's does, and a first start fills an hour, while the end
 * still falls on the same day; otherwise it stays as typed (rulebook § 4,
 * "an event's end keeps its length when the start moves").
 */
export function eventEndFollowing(
  draft: Pick<EventQuickDraft, "startTime" | "endTime">,
  startTime: string,
): string {
  if (!startTime) return draft.endTime;
  const length =
    draft.startTime && draft.endTime
      ? timeSpanMinutes(draft.startTime, draft.endTime)
      : FIRST_LENGTH_MINUTES;
  if (length <= 0 || length >= minutesLeftInDay(startTime)) {
    return draft.endTime;
  }
  return addMinutesToTime(startTime, length);
}

/** What a quick event still needs, in the words the form says it. */
export const EVENT_QUICK_PROBLEMS = {
  name: "Name the event first",
  date: "Pick a day first",
  time: "Set when it starts and ends",
  endsFirst: "End it after it starts",
} as const;

/**
 * The post a draft makes (`postEvent`'s input), or the first thing it still
 * needs. Its name is trimmed; its day and times are read in this device's
 * time zone, the organizer's wall clock.
 */
export function checkEventQuickDraft(
  draft: EventQuickDraft,
): { ok: true; input: EventInput } | { ok: false; problem: string } {
  const name = draft.name.trim();
  if (!name) return { ok: false, problem: EVENT_QUICK_PROBLEMS.name };
  if (!draft.date) return { ok: false, problem: EVENT_QUICK_PROBLEMS.date };
  const start = draft.startTime
    ? localDateTimeToIso(draft.date, draft.startTime)
    : null;
  const end = draft.endTime
    ? localDateTimeToIso(draft.date, draft.endTime)
    : null;
  if (!start || !end) return { ok: false, problem: EVENT_QUICK_PROBLEMS.time };
  if (new Date(end).getTime() <= new Date(start).getTime()) {
    return { ok: false, problem: EVENT_QUICK_PROBLEMS.endsFirst };
  }
  return {
    ok: true,
    input: {
      name,
      start_time: start,
      end_time: end,
      ...(draft.location ? { location: draft.location } : {}),
      ...(draft.pointValue !== undefined
        ? { point_value: draft.pointValue }
        : {}),
    },
  };
}
