"use client";

import { useMeetingsOn } from "./chapter-gates";
import { useMeetings } from "./use-meetings";
import type { NoticesShown } from "./use-notifications";

/**
 * What a page shows, for its notices to be read, with an event's minutes, which
 * its page holds: the notice of the tasks suggested from them names the minutes
 * alone. It is the event's page's own read of them.
 */
export function useWithItsMinutes(shown: NoticesShown): NoticesShown {
  const event = "to" in shown && shown.to === "event" ? shown.id : undefined;
  const on = useMeetingsOn();
  const { data } = useMeetings({
    eventId: event,
    enabled: on && event !== undefined,
    fromList: true,
  });
  return event !== undefined && data
    ? { to: "event", id: event, meetingIds: data.map(({ id }) => id) }
    : shown;
}
