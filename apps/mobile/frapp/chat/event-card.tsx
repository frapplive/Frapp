import type { EventPayload } from "@repo/chat-core/cards";
import { askDrawnDetails } from "@repo/hooks/ask-symbols";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { recordMentionToken } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { Ticket } from "@repo/ui/phone/ticket";
import { CardStand } from "@repo/ui/phone/chat-card";
import { CardPress } from "@repo/ui/phone/card-press";
import { Symbol } from "@repo/ui/phone/symbol";
import { openBodyLink } from "./open-link";

/**
 * An event as its ticket, read as it is now (`useChatEventCard`, which web
 * shares): posted in a conversation, or just made by Frapp Intelligence. All
 * of it opens the event's page, where checking in and Can't make it are.
 */
export function PostedEvent({
  payload,
  onHold,
}: {
  payload: EventPayload;
  /** Press and hold on the message, which the ticket covers. */
  onHold?: () => void;
}) {
  const { gone, ticket, details, label } = useChatEventCard(payload);
  return (
    <CardPress
      track="Chat event"
      accessibilityRole={gone ? undefined : "button"}
      label={label}
      corners="control"
      accessibilityState={gone ? { disabled: true } : undefined}
      onPress={
        gone
          ? undefined
          : () => openBodyLink(recordMentionToken("event", payload.event_id))
      }
      onLongPress={onHold}
    >
      <Ticket
        {...ticket}
        details={askDrawnDetails(details, (name) => (
          <Symbol name={name} size="small" tint={paper.inkLightMuted} />
        ))}
      />
    </CardPress>
  );
}

/** An event posted in a conversation, web's `EventCard` on the phone. */
export function EventCard(props: Parameters<typeof PostedEvent>[0]) {
  return (
    <CardStand>
      <PostedEvent {...props} />
    </CardStand>
  );
}
