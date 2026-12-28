"use client";

import { statusOf } from "@repo/api-sdk";
import {
  liveEventCard,
  type LiveEventFields,
} from "@repo/chat-core/card-lines";
import type { EventPayload } from "@repo/chat-core/cards";
import { formatPoints } from "@repo/formatting";
import type { SymbolName } from "@repo/theme/symbols";
import {
  ATTENDANCE_READ_PERMISSIONS,
  canAny,
  CHAT_CARD_WORDS,
  eventTakesAttendance,
} from "@repo/validation";
import { eventUntil } from "./calendar-view";
import { eventOwnTicket, eventOwnTicketLabel } from "./event-ticket";
import { onFirstTry } from "./first-try";
import { NO_WORDS } from "./no-words";
import { checkedInUserIds, useAttendance } from "./use-attendance";
import {
  eventCardRequiresViewer,
  useRequiredOfViewer,
} from "./use-event-excuses";
import { useEventTypes } from "./use-event-types";
import { useEvent } from "./use-events";
import { useNowDate } from "./use-now";
import { usePointWords } from "./use-point-words";
import { useMyPermissions } from "./use-user";

/**
 * An event posted in a conversation, on web and the phone: its ticket, which
 * says its hour, its day, where it is and its points, and how many checked
 * in.
 *
 * Read from the event as it is now where it has been read, else from the
 * snapshot the card was posted with, so an edit shows and a slow read still
 * draws the card. Its type comes from the event; the snapshot carries none.
 * Who checked in is the roster, which only `events:update` and
 * `events:view_attendance` may read (a member sees no count rather than a
 * wrong one), and there are no sign-ups to count: the API has none. A
 * tentative event, and one that requires the viewer, say so on the ticket.
 *
 * An event the API answers 404 for is `gone`: it says it isn't available,
 * with no page to open. That is an event deleted since, and also one aimed at
 * roles the viewer isn't in: the API 404s it rather than 403 so as not to
 * confirm it exists (`EventService.findById`), so the card mustn't call it
 * deleted.
 */
export function useChatEventCard(payload: EventPayload) {
  const words = usePointWords();
  const now = useNowDate();
  const requiredOf = useRequiredOfViewer();
  const live = useEvent(payload.event_id);
  const gone = statusOf(live.error) === 404;
  const current = live.data as
    (LiveEventFields & { event_type_id?: string | null }) | undefined;
  const typeId = current?.event_type_id ?? null;
  const types = useEventTypes({ enabled: !!typeId });
  const type = typeId
    ? (types.data ?? []).find((entry) => entry.id === typeId)
    : undefined;
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const seesRoster = canAny(ATTENDANCE_READ_PERMISSIONS, permissions);
  const roster = useAttendance(seesRoster && !gone ? payload.event_id : "");
  const there = checkedInUserIds(roster.data);
  const event = liveEventCard(payload, gone ? null : current);

  const { point_value: points } = event;
  const ticket = eventOwnTicket(
    event,
    {
      color: type?.color_key,
      required: eventCardRequiresViewer(payload, requiredOf),
      before: eventUntil(event, false, now),
      after:
        points > 0 && eventTakesAttendance(event)
          ? formatPoints(points, words)
          : null,
    },
    now,
  );
  // Its line is held while the roster is read, so nothing over the card moves.
  const counted = there
    ? CHAT_CARD_WORDS.checkedIn(there.length)
    : onFirstTry(roster)
      ? NO_WORDS
      : null;
  const details: { symbol: SymbolName; words: string }[] = gone
    ? [{ symbol: "unavailable", words: CHAT_CARD_WORDS.eventUnavailable }]
    : counted
      ? [{ symbol: "attendance", words: counted }]
      : [];
  return {
    gone,
    ticket,
    /** What stands under it: that it is gone, or how many checked in. */
    details,
    /** All of it said aloud. */
    label: [eventOwnTicketLabel(ticket), ...details.map(({ words }) => words)]
      .filter((said) => said?.trim())
      .join(", "),
  };
}
