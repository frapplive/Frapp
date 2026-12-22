/** People the event page lists before "Show all", both apps. */
export const EVENT_PEOPLE_SHOWN = 8;

/** The four states the server stores, plus "no row yet". */
export type EventRosterStatus =
  "PRESENT" | "LATE" | "EXCUSED" | "ABSENT" | "UNRECORDED";

/** Whether a roster row came (checked in, on time or late). */
export function rosterRowCame(row: { status: EventRosterStatus }): boolean {
  return row.status === "PRESENT" || row.status === "LATE";
}
