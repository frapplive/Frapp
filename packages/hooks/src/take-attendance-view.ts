import { useState } from "react";
import { STUDY_MARKING_WORDS, type StudyMarking } from "./study-marking";
import {
  findTakeAttendanceNames,
  TAKE_ATTENDANCE_MARKS,
  TAKE_ATTENDANCE_WORDS,
  type TakeAttendanceFilter,
  type TakeAttendanceList,
  type TakeAttendanceMark,
  type TakeAttendancePerson,
} from "./take-attendance-page";

/**
 * What Take / Edit attendance does above its drawing, for web's and the
 * phone's `frapp/events/take-attendance.tsx`: Find a name or number,
 * Everyone | Not marked, Mark all N here, and a row's three choices. Each
 * platform draws them its own way.
 */

/** Here holds green, Late amber, Excused the plain grey (R3Attend, R3Phones). */
export const TAKE_ATTENDANCE_MARK_TONES = {
  PRESENT: "ok",
  LATE: "warn",
  EXCUSED: "plain",
} as const satisfies Record<TakeAttendanceMark, string>;

/** Find a name or number: what was typed, and what it finds across everyone. */
export function useTakeAttendanceFind(
  list: Pick<TakeAttendanceList, "people">,
): {
  query: string;
  setQuery: (query: string) => void;
  found: ReturnType<typeof findTakeAttendanceNames>;
} {
  const [query, setQuery] = useState("");
  return { query, setQuery, found: findTakeAttendanceNames(list, query) };
}

/** The filter above the list: Everyone N | Not marked N, or Here N for study. */
export function takeAttendanceFilters(
  list: Pick<TakeAttendanceList, "total" | "notMarked" | "here">,
  study: StudyMarking | null,
): readonly { value: TakeAttendanceFilter; label: string; count: number }[] {
  return [
    {
      value: "everyone",
      label: TAKE_ATTENDANCE_WORDS.everyone,
      count: list.total,
    },
    study
      ? { value: "here", label: STUDY_MARKING_WORDS.here, count: list.here }
      : {
          value: "not_marked",
          label: TAKE_ATTENDANCE_WORDS.notMarked,
          count: list.notMarked,
        },
  ];
}

/** "Mark all N here" over who has no mark, or null with nobody left to mark. */
export function takeAttendanceMarkAllLabel(
  list: Pick<TakeAttendanceList, "markAllIds">,
): string | null {
  return list.markAllIds.length > 0
    ? TAKE_ATTENDANCE_WORDS.markAll(list.markAllIds.length)
    : null;
}

/** A row's Here · Late · Excused. */
export function takeAttendanceMarkOptions(person: TakeAttendancePerson): {
  value: TakeAttendanceMark;
  label: string;
  tone: (typeof TAKE_ATTENDANCE_MARK_TONES)[TakeAttendanceMark];
  disabled: boolean;
}[] {
  return TAKE_ATTENDANCE_MARKS.map((mark) => ({
    value: mark,
    label: TAKE_ATTENDANCE_WORDS.marks[mark],
    tone: TAKE_ATTENDANCE_MARK_TONES[mark],
    // Someone the event no longer invites keeps only the clear.
    disabled: !person.invited && person.mark !== mark,
  }));
}
