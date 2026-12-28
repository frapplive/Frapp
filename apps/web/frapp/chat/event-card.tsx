"use client";

import type { EventPayload } from "@repo/chat-core/cards";
import { askDrawnDetails } from "@repo/hooks/ask-symbols";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { Ticket } from "@repo/ui/web/ticket";
import { eventWebHref } from "@repo/validation";
import { CardStand } from "@repo/ui/web/chat-card";
import { CardPress, CardRead } from "@repo/ui/web/card-press";
import { Symbol } from "@repo/ui/web/symbol";
/**
 * An event as its ticket, read as it is now (`useChatEventCard`, which the
 * phone shares): posted in a conversation, or just made by Frapp
 * Intelligence. All of it opens the event's page, where checking in and Can't
 * make it are.
 */
export function PostedEvent({ payload }: { payload: EventPayload }) {
  const { gone, ticket, details, label } = useChatEventCard(payload);
  const drawn = (
    <Ticket
      {...ticket}
      details={askDrawnDetails(details, (name) => (
        <Symbol name={name} size="small" />
      ))}
    />
  );
  return gone ? (
    <CardRead label={label} corners="control">
      {drawn}
    </CardRead>
  ) : (
    <CardPress
      track="Chat event"
      href={eventWebHref(payload.event_id)}
      label={label}
      corners="control"
    >
      {drawn}
    </CardPress>
  );
}

/** An event posted in a conversation, as a `ChatCard` stands under its sender. */
export function EventCard(props: Parameters<typeof PostedEvent>[0]) {
  return (
    <CardStand>
      <PostedEvent {...props} />
    </CardStand>
  );
}
