import type {
  EventAttendanceDraft,
  EventAttendanceStatus,
} from "@repo/validation";
import { memberFallbackLabel, memberLabel } from "./display-names";
import { matchesWordStarts } from "./fuzzy-match";

/*
 * Who's coming, one person at a time (#6304; `spec/behavior/events.md`
 * § Attendance by role): the People part of both editors (web's
 * `attendance-editor.tsx`, the phone's `attendance-sheet.tsx`), so the two
 * list the same people in the same order and offer the same ones to add.
 * Pure: each app reads the member list with `useMembers` and hands it here.
 */

/** A member as the People part reads one. */
export interface AttendancePersonMember {
  user_id?: string | null;
  display_name?: string | null;
}

/** One named person in the editor. */
export interface AttendancePersonRow {
  userId: string;
  name: string;
  status: EventAttendanceStatus;
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, {
    sensitivity: "base",
    numeric: true,
  });

/**
 * The people a draft names, by name. One who is no longer in the member
 * list keeps a row (named `Member <6>`, as the roster names them) so the
 * officer can take them off.
 */
export function attendancePeopleRows(
  draft: EventAttendanceDraft,
  members: readonly AttendancePersonMember[] | undefined,
): AttendancePersonRow[] {
  const nameOf = attendancePersonName(members);
  return Object.entries(draft.people ?? {})
    .map(([userId, status]) => ({ userId, name: nameOf(userId), status }))
    .sort(byName);
}

/**
 * The members "Add a person" lists for `query`, matching the start of any
 * word as web's picker does (`matchesWordStarts`), so both apps find the
 * same people for the same typing.
 */
export function attendancePeopleMatching<T extends { name: string }>(
  candidates: readonly T[],
  query: string,
): T[] {
  return candidates.filter((member) => matchesWordStarts(member.name, query));
}

/** The members a draft doesn't name yet, by name: who "Add a person" offers. */
export function attendancePeopleToAdd(
  draft: EventAttendanceDraft,
  members: readonly AttendancePersonMember[] | undefined,
): { userId: string; name: string }[] {
  const named = draft.people ?? {};
  return (members ?? [])
    .filter(
      (member): member is AttendancePersonMember & { user_id: string } =>
        !!member.user_id && !(member.user_id in named),
    )
    .map((member) => ({
      userId: member.user_id,
      name: memberLabel(member.display_name, member.user_id),
    }))
    .sort(byName);
}

/** The name for a person in the summary line ({@link describeAttendance}). */
export function attendancePersonName(
  members: readonly AttendancePersonMember[] | undefined,
): (userId: string) => string {
  const names = new Map<string, string>();
  for (const member of members ?? []) {
    if (member.user_id) {
      names.set(
        member.user_id,
        memberLabel(member.display_name, member.user_id),
      );
    }
  }
  return (userId) => names.get(userId) ?? memberFallbackLabel(userId);
}

/**
 * The answer a newly added person starts on: the opposite of what Everyone
 * else gets, since adding someone is how an officer sets them apart. Nobody
 * else invited → Optional (invite them); otherwise Required, or Optional
 * where the officer can't require.
 */
export function attendancePersonStart(
  draft: EventAttendanceDraft,
  allowRequired: boolean,
): EventAttendanceStatus {
  if (draft.calendarOnly) return "not_invited";
  if (draft.everyone === "not_invited") return "optional";
  return allowRequired && draft.everyone !== "required"
    ? "required"
    : "optional";
}
