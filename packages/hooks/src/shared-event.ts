"use client";

import { statusOf } from "@repo/api-sdk";
import { eventPayloadOf } from "@repo/chat-core/cards";
import type { EventPayload } from "@repo/chat-core/cards";
import { RECORD_MENTION_REMOVED_LABELS } from "@repo/validation";
import {
  sharedRecordShown,
  useRecordMention,
  type SharedRecordShown,
} from "./record-mentions";
import { useEvent } from "./use-events";

/** A shared event's card for one reader: what it says, and the event to draw. */
export interface SharedEventShown extends SharedRecordShown {
  /** The event as this reader reads it, when it shows itself to them. */
  event: EventPayload | null;
}

/**
 * An event that leaves people out, sent to a conversation (#8279), as one
 * reader's card: the message carries only its address, so the resolve says
 * whether it shows itself to this reader, and only then is the event read,
 * to draw its whole card from the event as it is now. A reader it doesn't
 * invite gets "Private event" and never its details; a 404 between the two
 * reads means it was deleted meanwhile. Web's and the phone's
 * `SharedEventCard` both read it here.
 */
export function useSharedEvent(eventId: string): SharedEventShown {
  const read = useRecordMention({ kind: "event", id: eventId });
  const shown = sharedRecordShown("event", read.data);
  const live = useEventAsPosted(shown.state === "ok" ? eventId : "");
  if (shown.state !== "ok") return { ...shown, event: null };
  const { event, gone } = live;
  if (event) return { ...shown, event };
  if (gone) {
    return {
      state: "removed",
      title: RECORD_MENTION_REMOVED_LABELS.event,
      line: null,
      event: null,
    };
  }
  return { ...shown, state: "loading", event: null };
}

/**
 * An event known only by its id, as a posted one is: what its card is drawn
 * from, once it is read. `gone` when there is none, or none for this reader.
 */
export function useEventAsPosted(eventId: string): {
  event: EventPayload | null;
  gone: boolean;
} {
  const { data, error } = useEvent(eventId);
  return {
    event: data ? eventPayloadOf({ ...data, event_id: eventId }) : null,
    gone: statusOf(error) === 404,
  };
}
