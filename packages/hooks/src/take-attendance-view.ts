import { useState } from "react";
import {
  findTakeAttendanceNames,
  TAKE_ATTENDANCE_MARKS,
  TAKE_ATTENDANCE_SHOWN,
  TAKE_ATTENDANCE_WORDS,
  type TakeAttendanceGroups,
  type TakeAttendanceMark,
  type TakeAttendancePerson,
} from "./take-attendance-page";

/**
 * What Take / Edit attendance does above its drawing, for web's and the
 * phone's `frapp/events/take-attendance.tsx`: Find a name, each group's
 * Show all, Mark all N here, and a row's three choices. Each platform draws
 * them its own way.
 */

/** Here holds green, Late amber, Excused the plain grey (R3Attend, R3Phones). */
export const TAKE_ATTENDANCE_MARK_TONES = {
  PRESENT: "ok",
  LATE: "warn",
  EXCUSED: "plain",
} as const satisfies Record<TakeAttendanceMark, string>;

/** Find a name: what was typed, and the one list it finds across both groups. */
export function useTakeAttendanceFind(groups: TakeAttendanceGroups): {
  query: string;
  setQuery: (query: string) => void;
  found: ReturnType<typeof findTakeAttendanceNames>;
} {
  const [query, setQuery] = useState("");
  return { query, setQuery, found: findTakeAttendanceNames(groups, query) };
}

/**
 * One group's rows: its first {@link TAKE_ATTENDANCE_SHOWN}, then Show all
 * N. `moreLabel` is null while the group is short enough to show whole.
 */
export function useTakeAttendanceGroupRows(people: TakeAttendancePerson[]): {
  shown: TakeAttendancePerson[];
  moreLabel: string | null;
  toggle: () => void;
} {
  const [open, setOpen] = useState(false);
  return {
    shown: open ? people : people.slice(0, TAKE_ATTENDANCE_SHOWN),
    moreLabel:
      people.length > TAKE_ATTENDANCE_SHOWN
        ? open
          ? TAKE_ATTENDANCE_WORDS.showFewer
          : TAKE_ATTENDANCE_WORDS.showAll(people.length)
        : null,
    toggle: () => setOpen(!open),
  };
}

/** "Mark all N here" over Not marked, or null with nobody left to mark. */
export function takeAttendanceMarkAllLabel(
  groups: TakeAttendanceGroups,
): string | null {
  return groups.markAllIds.length > 0
    ? TAKE_ATTENDANCE_WORDS.markAll(groups.markAllIds.length)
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
