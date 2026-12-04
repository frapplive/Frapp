"use client";

import Link from "next/link";
import { statusOf } from "@repo/api-sdk";
import {
  eventCardFacts,
  eventCardType,
  liveEventCard,
  type LiveEventFields,
} from "@repo/chat-core/card-lines";
import type { EventPayload } from "@repo/chat-core/cards";
import {
  checkedInUserIds,
  useAttendance,
  useEvent,
  useEventTypes,
  useMyPermissions,
  useNow,
} from "@repo/hooks";
import {
  ATTENDANCE_READ_PERMISSIONS,
  canAny,
  CHAT_CARD_WORDS,
  eventWebHref,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { eventColorOf } from "../ui/chip";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { CardLine, CardShell, CardTitle, CardType } from "./card-shell";
import type { RowKit } from "./row-kit";

/** Faces of who checked in, before the count says the rest. */
const FACES_SHOWN = 3;

/**
 * An event posted in a conversation (R6Cards): its type and colour, its
 * name, when and where and its points, who checked in, and Open event.
 *
 * Drawn from the event as it is now where it has been read, else from the
 * snapshot the card was posted with, so an edit shows and a slow read still
 * draws the card. Its type comes from the event; the snapshot carries none.
 * Who checked in is the roster, which only `events:update` and
 * `events:view_attendance` may read (a member sees no count rather than a
 * wrong one), and there are no sign-ups to count: the API has none.
 * Checking in, and Can't make it, are on the event's page (Open event,
 * today's Events sheet; the new look keeps the address when Calendar is
 * built, #6451).
 *
 * An event the API answers 404 for says it isn't available, with no page to
 * open. That is an event deleted since, and also one aimed at roles the
 * viewer isn't in: the API 404s it rather than 403 so as not to confirm it
 * exists (`EventService.findById`), so the card mustn't call it deleted.
 */
export function EventCard({
  payload,
  kit,
}: {
  payload: EventPayload;
  kit: RowKit;
}) {
  const now = useNow();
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
  const facts = eventCardFacts(event, new Date(now));

  return (
    <CardShell stripe={eventColorOf(type?.color_key) ?? "plain"}>
      <CardType>{eventCardType(type?.name)}</CardType>
      <CardTitle text={event.name} />
      {facts ? <CardLine>{facts}</CardLine> : null}
      {gone ? (
        <CardLine className="fr:mt-2.5">
          {CHAT_CARD_WORDS.eventUnavailable}
        </CardLine>
      ) : (
        <div className="fr:mt-2.5 fr:flex fr:items-center fr:gap-3.5">
          {there && there.length > 0 ? (
            <span className="fr:flex" aria-hidden="true">
              {there.slice(0, FACES_SHOWN).map((userId) => (
                <Face
                  key={userId}
                  name={kit.nameOf(userId)}
                  size="small"
                  className="fr:-ml-1.5 fr:ring-2 fr:ring-raised fr:first:ml-0"
                />
              ))}
            </span>
          ) : null}
          {there ? (
            <span className="fr:min-w-0 fr:flex-1 fr:text-meta fr:text-text-muted">
              {CHAT_CARD_WORDS.checkedIn(there.length)}
            </span>
          ) : (
            <span className="fr:flex-1" />
          )}
          <Link
            href={eventWebHref(payload.event_id)}
            className={cn(
              "fr:shrink-0 fr:rounded-chip fr:text-label fr:font-semibold fr:text-accent-text fr:no-underline fr:hover:underline",
              FOCUS_CLASS,
            )}
          >
            {CHAT_CARD_WORDS.openEvent}
          </Link>
        </div>
      )}
    </CardShell>
  );
}
