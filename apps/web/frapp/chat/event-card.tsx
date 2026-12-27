"use client";

import Link from "next/link";
import type { EventPayload } from "@repo/chat-core/cards";
import { askDrawnDetails } from "@repo/hooks/ask-symbols";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { Ticket } from "@repo/ui/web/ticket";
import { eventWebHref } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { PAPER_CLASS } from "../ui/paper";
import { pressAttributes } from "@repo/ui/web/press-name";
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
