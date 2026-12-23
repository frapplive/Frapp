"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  codeOf,
  serverMessageOf,
  statusOf,
  throwUnlessOk,
} from "@repo/api-sdk";
import type { components } from "@repo/api-sdk";
import { useFrappClient } from "./use-frapp-client";
import { invalidatePointReads } from "./use-points";
import { studyHoursKeys } from "./use-study-hours";

/**
 * Take attendance (#6449, `spec/behavior/events.md` § Take attendance): the
 * organizer's list of everyone the event invites, one person's Here, Late or
 * Excused (or a cleared mark), and Mark all here. For the new tree's Take /
 * Edit attendance (3A7, #7006) on web and phone.
 *
 * Whether to offer the button at all is the event read's
 * `can_take_attendance` (#7000), the server's own rule; these routes refuse
 * by the same one.
 *
 * Every key sits under `["attendance", eventId]`, as the excuses' do
 * (`use-event-excuses.ts`): a mark rewrites the member's attendance row and
 * can approve their excuse, so one invalidation of the event's attendance
 * refreshes the roster, the excuses and the member's own reads, and web's
 * `attendance:<eventId>` realtime ping reaches this list too.
 */

export type AttendanceRoster = components["schemas"]["AttendanceRosterDto"];
export type AttendanceRosterRow =
  components["schemas"]["AttendanceRosterRowDto"];
/** A mark an organizer sets; `null` clears the one that stands. */
export type AttendanceMark =
  components["schemas"]["SetAttendanceMarkDto"]["status"];
export type MarkAllHereResult =
  components["schemas"]["MarkAttendanceHereResultDto"];

export const takeAttendanceKeys = {
  roster: (eventId: string) => ["attendance", eventId, "roster"] as const,
};

/**
 * The organizer's list. A viewer who doesn't organize the event gets a 403,
 * which the app's query retry policy doesn't repeat, so a screen reads it
 * only when the event says `can_take_attendance`.
 */
export function useAttendanceRoster(
  eventId: string,
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  return useQuery({
    queryKey: takeAttendanceKeys.roster(eventId),
    queryFn: async ({ signal }): Promise<AttendanceRoster> => {
      const result = await client.GET(
        "/v1/events/{eventId}/attendance/roster",
        { signal, params: { path: { eventId } } },
      );
      throwUnlessOk(result);
      return result.data as AttendanceRoster;
    },
    staleTime: 15_000,
    enabled: (options.enabled ?? true) && !!eventId,
  });
}

/**
 * Each write invalidates the event's whole attendance family, on success and
 * on a refusal that means the list was behind (a 403 for someone no longer
 * invited, a 409 for an officer's Absent), so the screen re-reads what stands.
 * A mark moves points (Here and Late earn them, Excused and a cleared mark
 * take them back), so the points reads refresh too (`invalidatePointReads`),
 * as the roll call's tick does, and at a study event it gives hours.
 */
function useTakeAttendanceWrite<V extends { eventId: string }, R>(
  name: string,
  write: (variables: V) => Promise<R>,
) {
  const queryClient = useQueryClient();
  const refresh = (eventId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["attendance", eventId] }),
      invalidatePointReads(queryClient),
      queryClient.invalidateQueries({ queryKey: studyHoursKeys.all }),
    ]);
  return useMutation({
    mutationKey: ["attendance", name],
    mutationFn: write,
    onSuccess: (_data, { eventId }) => refresh(eventId),
    onError: (error, { eventId }) => {
      const status = statusOf(error);
      // With no answer the mark may have landed, so what stands is read too.
      if (status === undefined || status === 403 || status === 409) {
        void refresh(eventId);
      }
    },
  });
}

/**
 * Set one person's mark, or clear it with `status: null`; at an event that
 * counts study hours, `minutes` is how long they studied. Answers their row
 * as the list now shows it.
 */
export function useSetAttendanceMark() {
  const client = useFrappClient();
  return useTakeAttendanceWrite(
    "mark",
    async ({
      eventId,
      userId,
      status,
      minutes,
    }: {
      eventId: string;
      userId: string;
      status: AttendanceMark;
      minutes?: number | null;
    }): Promise<AttendanceRosterRow> => {
      const result = await client.PUT(
        "/v1/events/{eventId}/attendance/marks/{userId}",
        {
          params: { path: { eventId, userId } },
          body: { status, ...(minutes ? { study_minutes: minutes } : {}) },
        },
      );
      throwUnlessOk(result);
      return result.data as AttendanceRosterRow;
    },
  );
}

/**
 * Mark everyone listed Here who has no mark yet. It only fills in, so a
 * member marked meanwhile keeps that mark (`already_marked`).
 */
export function useMarkAllHere() {
  const client = useFrappClient();
  return useTakeAttendanceWrite(
    "mark-all-here",
    async ({
      eventId,
      userIds,
    }: {
      eventId: string;
      userIds: string[];
    }): Promise<MarkAllHereResult> => {
      const result = await client.POST(
        "/v1/events/{eventId}/attendance/marks/here",
        { params: { path: { eventId } }, body: { user_ids: userIds } },
      );
      throwUnlessOk(result);
      return result.data as MarkAllHereResult;
    },
  );
}

/**
 * The words for each refusal the marks routes give, in case a refusal
 * arrives without the server's own message. The server's message wins: it
 * says which organizer rule refused (no rights at all, or a points event).
 */
export const TAKE_ATTENDANCE_REFUSALS = {
  "attendance.organizer_only":
    "Only whoever made this event, or an officer who can edit events, takes its attendance.",
  "attendance.mark.not_open": "Attendance opens when check-in does.",
  "attendance.mark.not_invited": "This member isn't on this event's list.",
  "attendance.mark.own_excused":
    "An officer who can edit events decides whether you are excused.",
  "attendance.mark.excused_not_yours":
    "Whoever made this event, or an officer who can edit events, decides who is excused.",
  "attendance.mark.absent_by_officer":
    "An officer marked this member absent, so an officer who can edit events changes it.",
} as const satisfies Record<string, string>;

/**
 * Words a screen shows when a Take attendance write is refused by one of the
 * marks routes' own codes; `null` for anything else (offline, a 500), which
 * the screen's own failure line covers.
 */
export function takeAttendanceRefusal(error: unknown): string | null {
  const code = codeOf(error);
  if (!code || !(code in TAKE_ATTENDANCE_REFUSALS)) return null;
  return (
    serverMessageOf(error) ??
    TAKE_ATTENDANCE_REFUSALS[code as keyof typeof TAKE_ATTENDANCE_REFUSALS]
  );
}
