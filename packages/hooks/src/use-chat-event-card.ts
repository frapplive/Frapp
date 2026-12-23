"use client";

import { statusOf } from "@repo/api-sdk";
import {
  eventCardFacts,
  eventCardType,
  liveEventCard,
  type LiveEventFields,
} from "@repo/chat-core/card-lines";
import type { EventPayload } from "@repo/chat-core/cards";
import {
  ATTENDANCE_READ_PERMISSIONS,
  canAny,
  CHAT_CARD_WORDS,
  eventTypeColorKeyOrNull,
} from "@repo/validation";
import { checkedInUserIds, useAttendance } from "./use-attendance";
import {
  eventCardRequiresViewer,
  useRequiredOfViewer,
} from "./use-event-excuses";
import { useEventTypes } from "./use-event-types";
import { useEvent } from "./use-events";
import { useMemberDisplayNames } from "./use-members";
import { useNow } from "./use-now";
import { usePointWords } from "./use-point-words";
import { useMyPermissions } from "./use-user";

/** Faces of who checked in, before the count says the rest. */
const FACES_SHOWN = 3;

/**
 * An event posted in a conversation (R6Cards), on web and the phone: its
 * type and colour, its name, when and where and its points, and who checked
 * in.
 *
 * Read from the event as it is now where it has been read, else from the
 * snapshot the card was posted with, so an edit shows and a slow read still
 * draws the card. Its type comes from the event; the snapshot carries none.
 * Who checked in is the roster, which only `events:update` and
 * `events:view_attendance` may read (a member sees no count rather than a
 * wrong one), and there are no sign-ups to count: the API has none. A
 * tentative event, and one that requires the viewer, say so on the type line.
 *
 * An event the API answers 404 for is `gone`: it says it isn't available,
 * with no page to open. That is an event deleted since, and also one aimed at
 * roles the viewer isn't in: the API 404s it rather than 403 so as not to
 * confirm it exists (`EventService.findById`), so the card mustn't call it
 * deleted.
 */
export function useChatEventCard(
  payload: EventPayload,
  nameOf: (userId: string) => string,
) {
  const words = usePointWords();
  const now = useNow();
  const requiredOf = useRequiredOfViewer();
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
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

  return {
    gone,
    /** Its type's colour, for the card's edge. */
    stripe: eventTypeColorKeyOrNull(type?.color_key) ?? ("plain" as const),
    type: eventCardType(type?.name, {
      tentative: !!event.is_tentative,
      required: eventCardRequiresViewer(payload, requiredOf),
    }),
    name: event.name,
    facts: eventCardFacts(event, new Date(now), words),
    /** The first of who checked in, for whoever may read the roster. */
    faces: (there ?? []).slice(0, FACES_SHOWN).map((userId) => ({
      userId,
      name: nameOf(userId),
      src: avatarFor(userId),
      tint: avatarTintFor(userId),
    })),
    /** "12 checked in", or `null` for a viewer who may not read the roster. */
    checkedIn: there ? CHAT_CARD_WORDS.checkedIn(there.length) : null,
  };
}
