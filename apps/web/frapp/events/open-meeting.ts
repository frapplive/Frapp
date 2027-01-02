"use client";

import { useOpenId } from "../shell/use-address";

/**
 * Whether a meeting is what is open, so a list holds its row lit: its event's
 * page, or its minutes by their own address.
 */
export function useMeetingOpen(
  eventId: string | null,
  /** Its minutes', `null` for a meeting with none. */
  meetingId: string | null,
): boolean {
  const event = useOpenId("event");
  const minutes = useOpenId("minutes");
  return (
    (event !== null && event === eventId) ||
    (minutes !== null && minutes === meetingId)
  );
}
