import { useCallback } from "react";
import {
  useMarkAttendanceByHand,
  useRollCall,
  useUpdateAttendanceStatus,
} from "./use-attendance";
import { codeOf } from "@repo/api-sdk";
import type { EventRosterRow, EventRosterStatus } from "./event-roster";

/**
 * Marks one person on an event's roster, both apps. A row with an attendance
 * record is changed in place (`PATCH`); a member with none yet (the "Not
 * here" rows while check-in is open) is recorded through the by-hand route,
 * since the `PATCH` only edits a row that exists, except Present for anyone
 * but the viewer, which is the roll call's tick (`useTickEventRosterRow`).
 * The viewer's own Present stays by hand: the roll call never checks its
 * officer in (`spec/behavior/events.md` § Roll call). Rejects with words a
 * failure alert can show when the server leaves the member out.
 */
export function useMarkEventRosterRow(
  eventId: string,
  viewerId: string | null,
): (
  row: Pick<EventRosterRow, "userId" | "displayName" | "attendanceId">,
  status: Exclude<EventRosterStatus, "UNRECORDED">,
) => Promise<void> {
  const { mutateAsync: update } = useUpdateAttendanceStatus();
  const { mutateAsync: byHand } = useMarkAttendanceByHand();
  const tick = useTickEventRosterRow(eventId);
  return useCallback(
    async (row, status) => {
      const patch = () =>
        update({ eventId, userId: row.userId, body: { status } });
      if (row.attendanceId || status === "ABSENT") {
        await patch();
        return;
      }
      // Present on someone not here yet is the roll call's tick, so it
      // counts as their check-in, points included, whichever control set it.
      if (
        status === "PRESENT" &&
        viewerId !== null &&
        row.userId !== viewerId
      ) {
        await tick(row, true);
        return;
      }
      const result = await byHand({
        eventId,
        userIds: [row.userId],
        status,
      });
      if (result.marked.includes(row.userId)) return;
      // They checked in, or another officer marked them, since the roster
      // was read: the row exists now, so change it.
      if (result.already_marked > 0) {
        await patch();
        return;
      }
      throw new Error(`${row.displayName} isn't on this event's list.`);
    },
    [eventId, viewerId, update, byHand, tick],
  );
}

/**
 * Ticks or unticks one person in the roll call (#6288), both apps. A tick
 * that finds them already in (they checked in a moment ago, or another
 * officer ticked them) is the answer the officer wanted, so it resolves. One
 * that finds another status set since the roster was read (Excused, Absent)
 * changes that row to Present, as the officer asked, the way a by-hand mark
 * that lost the race does. The roster re-reads either way. Anything else
 * rejects with the API's words.
 */
export function useTickEventRosterRow(
  eventId: string,
): (row: Pick<EventRosterRow, "userId">, ticked: boolean) => Promise<void> {
  const { mutateAsync } = useRollCall();
  const { mutateAsync: update } = useUpdateAttendanceStatus();
  return useCallback(
    async (row, ticked) => {
      try {
        await mutateAsync({ eventId, userId: row.userId, ticked });
      } catch (error) {
        const code = ticked ? codeOf(error) : null;
        if (code === "attendance.already_checked_in") return;
        if (code === "attendance.roll_call.has_row") {
          await update({
            eventId,
            userId: row.userId,
            body: { status: "PRESENT" },
          });
          return;
        }
        throw error;
      }
    },
    [eventId, mutateAsync, update],
  );
}
