import { Pressable, StyleSheet, View } from "react-native";
import type { EventPayload } from "@repo/chat-core/cards";
import { eventOwnTicketLabel } from "@repo/hooks/event-ticket";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { CHAT_CARD_WORDS, recordMentionToken } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { opacity, size, space } from "@repo/theme/phone";
import { Ticket } from "@repo/ui/phone/ticket";
import { pressTag } from "../ui/press-name";
import { Symbol, type SymbolName } from "../ui/symbol";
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
  const { gone, ticket, checkedIn } = useChatEventCard(payload);
  const said: { symbol: SymbolName; words: string } | null = gone
    ? { symbol: "unavailable", words: CHAT_CARD_WORDS.eventUnavailable }
    : checkedIn
      ? { symbol: "attendance", words: checkedIn }
      : null;
  const label = [eventOwnTicketLabel(ticket), said?.words]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      {...pressTag("Chat event")}
      accessibilityRole={gone ? undefined : "button"}
      accessibilityLabel={label}
      accessibilityState={gone ? { disabled: true } : undefined}
      onPress={
        gone
          ? undefined
          : () => openBodyLink(recordMentionToken("event", payload.event_id))
      }
      onLongPress={onHold}
      style={({ pressed }) => pressed && !gone && styles.pressed}
    >
      <Ticket
        {...ticket}
        details={
          said
            ? [
                {
                  icon: (
                    <Symbol
                      name={said.symbol}
                      size="small"
                      tint={paper.inkLightMuted}
                    />
                  ),
                  words: said.words,
                },
              ]
            : undefined
        }
      />
    </Pressable>
  );
}

/** An event posted in a conversation, web's `EventCard` on the phone. */
export function EventCard(props: Parameters<typeof PostedEvent>[0]) {
  return (
    <View style={styles.card}>
      <PostedEvent {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  // As a `ChatCard` stands under its sender.
  card: { marginTop: space[1.5], width: "100%", maxWidth: size.dialog },
  pressed: { opacity: opacity.pressed },
});
