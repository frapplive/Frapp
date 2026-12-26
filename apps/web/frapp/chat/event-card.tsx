"use client";

import Link from "next/link";
import type { EventPayload } from "@repo/chat-core/cards";
import { eventOwnTicketLabel } from "@repo/hooks/event-ticket";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { Ticket } from "@repo/ui/web/ticket";
import { CHAT_CARD_WORDS, eventWebHref } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { PAPER_CLASS } from "../ui/paper";
import { pressAttributes } from "../ui/press-name";
import { S, type SymbolIcon } from "../ui/symbol";

/**
 * An event as its ticket, read as it is now (`useChatEventCard`, which the
 * phone shares): posted in a conversation, or just made by Frapp
 * Intelligence. All of it opens the event's page, where checking in and Can't
 * make it are.
 */
export function PostedEvent({ payload }: { payload: EventPayload }) {
  const { gone, ticket, checkedIn } = useChatEventCard(payload);
  const said: { icon: SymbolIcon; words: string } | null = gone
    ? { icon: S.unavailable, words: CHAT_CARD_WORDS.eventUnavailable }
    : checkedIn
      ? { icon: S.attendance, words: checkedIn }
      : null;
  const label = [eventOwnTicketLabel(ticket), said?.words]
    .filter(Boolean)
    .join(", ");
  const drawn = (
    <Ticket
      {...ticket}
      details={
        said
          ? [
              {
                icon: (
                  <said.icon
                    aria-hidden="true"
                    className="fr:size-icon-small fr:shrink-0"
                  />
                ),
                words: said.words,
              },
            ]
          : undefined
      }
    />
  );
  return gone ? (
    <div role="group" aria-label={label}>
      {drawn}
    </div>
  ) : (
    <Link
      {...pressAttributes("Chat event")}
      href={eventWebHref(payload.event_id)}
      aria-label={label}
      className={cn(PAPER_CLASS, "fr:rounded-control", FOCUS_CLASS)}
    >
      {drawn}
    </Link>
  );
}

/** An event posted in a conversation, as a `ChatCard` stands under its sender. */
export function EventCard(props: Parameters<typeof PostedEvent>[0]) {
  return (
    <div className="fr:mt-1.5 fr:w-full fr:max-w-dialog">
      <PostedEvent {...props} />
    </div>
  );
}
