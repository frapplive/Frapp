"use client";

import { useQuery } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk";
import { useFrappClient } from "./use-frapp-client";

export interface AttendanceOptions {
  /** `false` holds the read back, for a viewer it would refuse. */
  enabled?: boolean;
  /**
   * Re-read the roster on a timer, in ms, or `false` for no timer (the
   * default). For a screen that shows a count while members arrive, such as
   * mobile's host check-in (s22). A roster change is pushed: web's event
   * sheet subscribes to the `attendance:<eventId>` realtime ping and
   * invalidates this query (and the member's own row under it). Mobile doesn't subscribe, and there only this
   * client's own check-in and status writes invalidate it, so the timer is
   * how mobile shows another member's check-in for now. The caller turns it
   * off while the screen is out of sight.
   */
  refetchInterval?: number | false;
}

export function useAttendance(
  eventId: string,
  options: AttendanceOptions = {},
) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["attendance", eventId],
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/events/{eventId}/attendance", {
        signal,
        params: { path: { eventId } },
      });
      // On the status, not `error` (see `throwUnlessOk`). An empty-bodied 5xx
      // still failed this read before (TanStack rejects a queryFn that
      // returns `undefined`), but with an error that carried no status, so
      // `statusOf` and `isRetryableFailure` couldn't tell what it was.
      throwUnlessOk(result);
      return result.data;
    },
    staleTime: 30_000,
    enabled: (options.enabled ?? true) && !!eventId,
    refetchInterval: options.refetchInterval ?? false,
  });
}

/**
 * The signed-in member's own attendance for an event: the row, or `null`
 * when they have none. Any member may read it (unlike the roster above), and
 * it is what lets mobile's event page say "Checked in at 7:52 PM" instead of
 * offering the scanner again (#3703).
 *
 * Keyed under `["attendance", eventId]`, so a check-in's invalidation, or an
 * officer's status write, refreshes it with the roster.
 */
export function useMyAttendance(
  eventId: string,
  /** `false` to read only on `refetch()` (s18 asks on a 409). */
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["attendance", eventId, "me"],
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/events/{eventId}/attendance/me", {
        signal,
        params: { path: { eventId } },
      });
      throwUnlessOk(result);
      return result.data;
    },
    staleTime: 30_000,
    enabled: (options.enabled ?? true) && !!eventId,
  });
}

/** The statuses the server stores on an `event_attendance` row, per the SDK. */
export type AttendanceRowStatus =
  components["schemas"]["EventAttendanceDto"]["status"];

// A `Record` over the SDK's union, so a status the API adds fails the
// typecheck here until it is named, rather than parsing to "no row".
const ATTENDANCE_ROW_STATUS_SET: Record<AttendanceRowStatus, true> = {
  PRESENT: true,
  LATE: true,
  EXCUSED: true,
  ABSENT: true,
};

const ATTENDANCE_ROW_STATUSES = Object.keys(
  ATTENDANCE_ROW_STATUS_SET,
) as AttendanceRowStatus[];

/** The viewer's own row, as {@link useMyAttendance} answers it. */
export interface OwnAttendanceRow {
  status: AttendanceRowStatus;
  /** The raw `check_in_time`, or `null` when the row has none. */
  checkInTime: string | null;
  /** The study hours the host gave, in minutes, or `null` (#8758). */
  studyMinutes: number | null;
}

/**
 * {@link useMyAttendance}'s answer (`{ attendance: row | null }`) → the row,
 * or `null` when there is none or it is unreadable. The one parser for that
 * answer: mobile's event page and scanner and web's event sheet all read
 * through it, so a status the server adds can't be known to one and not the
 * other.
 */
export function selectOwnAttendance(data: unknown): OwnAttendanceRow | null {
  if (!data || typeof data !== "object") return null;
  const row = (data as { attendance?: unknown }).attendance;
  if (!row || typeof row !== "object") return null;
  const { status, check_in_time, study_minutes } = row as Record<
    string,
    unknown
  >;
  if (
    typeof status !== "string" ||
    !(ATTENDANCE_ROW_STATUSES as readonly string[]).includes(status)
  ) {
    return null;
  }
  return {
    status: status as AttendanceRowStatus,
    checkInTime: typeof check_in_time === "string" ? check_in_time : null,
    studyMinutes: typeof study_minutes === "number" ? study_minutes : null,
  };
}

/**
 * Who of a roster is there (`PRESENT` or `LATE`), by member id in the
 * roster's order. `null` when the
 * data isn't a roster. The new chat's event card shows the first few faces.
 */
export function checkedInUserIds(data: unknown): string[] | null {
  return (
    checkedInRows(data)?.flatMap((row) =>
      typeof row.user_id === "string" ? [row.user_id] : [],
    ) ?? null
  );
}

function checkedInRows(data: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(data)) return null;
  return data.filter((row: unknown): row is Record<string, unknown> => {
    if (!row || typeof row !== "object") return false;
    const status = (row as Record<string, unknown>).status;
    return status === "PRESENT" || status === "LATE";
  });
}
