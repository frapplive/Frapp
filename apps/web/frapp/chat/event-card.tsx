"use client";

import type { EventPayload } from "@repo/chat-core/cards";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { CHAT_CARD_WORDS, eventWebHref } from "@repo/validation";
import { ChatCard } from "@repo/ui/web/chat-card";
import { Face } from "../ui/face";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import type { RowKit } from "./row-kit";

/**
 * An event posted in a conversation (R6Cards): its type and colour, its
 * name, when and where and its points, who checked in
 * (`useChatEventCard`, which web and the phone share), and Open event.
 * Checking in, and Can't make it, are on the event's page.
 */
export function EventCard({
  payload,
  kit,
}: {
  payload: EventPayload;
  kit: RowKit;
}) {
  const event = useChatEventCard(payload, kit.nameOf);
  return (
    <ChatCard stripe={event.stripe}>
      <CardType>{event.type}</CardType>
      <CardTitle text={event.name} />
      {event.facts ? <CardLine>{event.facts}</CardLine> : null}
      {event.gone ? (
        <CardLine className="fr:mt-2.5">
          {CHAT_CARD_WORDS.eventUnavailable}
        </CardLine>
      ) : (
        <div className="fr:mt-2.5 fr:flex fr:items-center fr:gap-3.5">
          {event.faces.length > 0 ? (
            <span className="fr:flex" aria-hidden="true">
              {event.faces.map((face) => (
                <Face
                  key={face.userId}
                  name={face.name}
                  src={face.src}
                  tint={face.tint}
                  size="small"
                  className="fr:-ml-1.5 fr:ring-2 fr:ring-raised fr:first:ml-0"
                />
              ))}
            </span>
          ) : null}
          {event.checkedIn ? (
            <span className="fr:min-w-0 fr:flex-1 fr:text-meta fr:text-text-muted">
              {event.checkedIn}
            </span>
          ) : (
            <span className="fr:flex-1" />
          )}
          <CardLink href={eventWebHref(payload.event_id)}>
            {CHAT_CARD_WORDS.openEvent}
          </CardLink>
        </div>
      )}
    </ChatCard>
  );
}
