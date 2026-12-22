"use client";

import { useMemo } from "react";
import {
  formatEventRelativeWhen,
  formatEventWhenOr,
  formatTimeOfDay,
  parseInstant,
} from "@repo/formatting";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { formatEventTime, selectNextEvent } from "./up-next";
import { useEvents } from "./use-events";
import { eventsOnNow, useEventsNow, type EventNow } from "./use-events-now";
import { useNowDate } from "./use-now";

/** An event that is on, as its row in Now says it. */
export interface NowRow {
  eventId: string;
  title: string;
  /** "Until 8:30 PM", drawn in green. */
  until: string;
  /** The member's own mark once it is taken, else where the event is. */
  rest: string | null;
  /** `rest` in web's narrower sidebar, where the mark's time would be cut. */
  narrowRest: string | null;
}

/**
 * The first section over the channel list, on both apps (#8304): Now while
 * something is on, a row for each event, else Up next with the one event
 * ahead, else nothing.
 */
export type NowOrNext =
  | { kind: "now"; rows: NowRow[] }
  | { kind: "next"; eventId: string; title: string; meta: string };

function clock(instant: string): string {
  const at = parseInstant(instant);
  return at ? formatTimeOfDay(at) : "";
}

/** One event under way, in words. */
export function nowRow(event: EventNow): NowRow {
  const marked = event.checked_in === true;
  const place = event.location?.trim() || null;
  return {
    eventId: event.id,
    title: event.name,
    until: CHANNELS_HOME_WORDS.until(clock(event.end_time)),
    rest: marked
      ? CHANNELS_HOME_WORDS.checkedIn(
          event.checked_in_at ? clock(event.checked_in_at) : null,
        )
      : place,
    narrowRest: marked ? CHANNELS_HOME_WORDS.checkedIn(null) : place,
  };
}

/** Now or Up next from what was read; `null` when there is neither. */
export function nowOrNext(
  onNow: readonly EventNow[] | undefined,
  events: unknown,
  now: Date,
): NowOrNext | null {
  const on = eventsOnNow(onNow, now.getTime());
  if (on.length > 0) return { kind: "now", rows: on.map(nowRow) };
  const next = selectNextEvent(events, now);
  if (!next) return null;
  // A dated event by its day ("Tomorrow · All day"), never a midnight.
  const when = formatEventWhenOr(
    next,
    (start) => formatEventTime(start, now),
    (shape) => formatEventRelativeWhen(shape, now),
  );
  return {
    kind: "next",
    eventId: next.id,
    title: next.name,
    meta: [when, next.location].filter(Boolean).join(" · "),
  };
}

/**
 * `nowOrNext` over the chapter's events, moving with the clock: an event
 * takes the place as it starts and gives it back as it ends. `null` until
 * what is on is known, so Up next never shows for a moment over an event
 * that is on. Pass `enabled: false` for a council, which has no events.
 */
export function useNowOrNext({
  enabled = true,
}: { enabled?: boolean } = {}): NowOrNext | null {
  const onNow = useEventsNow({ enabled });
  const events = useEvents({ enabled }).data;
  const now = useNowDate();
  const known = onNow.data !== undefined || onNow.isError;
  return useMemo(
    () => (enabled && known ? nowOrNext(onNow.data, events, now) : null),
    [enabled, known, onNow.data, events, now],
  );
}
