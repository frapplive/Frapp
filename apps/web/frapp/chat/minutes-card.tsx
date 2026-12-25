"use client";

import { useEventTypeColorKey } from "@repo/hooks";
import {
  eventWebHref,
  MINUTES_CARD_WORDS,
  minutesCardLine,
  type MinutesCardPayload,
} from "@repo/validation";
import { ChatCard } from "@repo/ui/web/chat-card";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";

/**
 * Posted minutes sent to a channel (#7285, board R15Meetings "The card a
 * channel gets"): Minutes, the meeting's name, its day and kind, and Open.
 * A link, never the minutes' words, because a channel can hold people the
 * meeting didn't invite (`spec/behavior/meetings.md` § Sending minutes to a
 * channel). The note the sender typed is the row's, drawn above the card
 * (`drawnCardNote`).
 *
 * The stripe is the event's type colour, as the event card's is, read from
 * the event as it is now: the board's yellow is a Chapter meeting's type.
 * Where the event can't be read (a member it doesn't invite, which the API
 * 404s, or one deleted since) the stripe is plain, and Open lands on the
 * event page's own "isn't available". Minutes whose event is gone have no
 * Open at all.
 */
export function MinutesCard({ payload }: { payload: MinutesCardPayload }) {
  const stripe = useEventTypeColorKey(payload.event_id) ?? "plain";
  const title = payload.title.trim();

  return (
    <ChatCard stripe={stripe}>
      <CardType>{MINUTES_CARD_WORDS.type}</CardType>
      {title ? <CardTitle text={title} /> : null}
      <div className="fr:mt-1 fr:flex fr:items-center fr:gap-3">
        <CardLine className="fr:min-w-0 fr:flex-1">
          {minutesCardLine(payload)}
        </CardLine>
        {payload.event_id ? (
          <CardLink href={eventWebHref(payload.event_id)}>
            {MINUTES_CARD_WORDS.open}
          </CardLink>
        ) : null}
      </div>
    </ChatCard>
  );
}
