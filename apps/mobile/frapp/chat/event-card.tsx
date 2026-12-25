import { StyleSheet, Text, View } from "react-native";
import type { EventPayload } from "@repo/chat-core/cards";
import { useChatEventCard } from "@repo/hooks/use-chat-event-card";
import { CHAT_CARD_WORDS, recordMentionToken } from "@repo/validation";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { color, radius, space, text } from "@repo/theme/phone";
import { Face } from "../ui/face";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import type { RowKit } from "./row-kit";
import { openBodyLink } from "./open-link";

/**
 * An event posted in a conversation (R6Cards), web's `EventCard` on the
 * phone: its type and colour, its name, when and where and its points, who
 * checked in (`useChatEventCard`, which both share), and Open event. Checking
 * in, and Can't make it, are on the event's screen, which Open event pushes
 * (`openBodyLink`, as `RecordPill` opens an event, #7005).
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
        <CardLine style={styles.foot}>
          {CHAT_CARD_WORDS.eventUnavailable}
        </CardLine>
      ) : (
        <View style={[styles.foot, styles.footRow]}>
          {event.faces.length > 0 ? (
            <View
              style={styles.faces}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {event.faces.map((face, index) => (
                <View
                  key={face.userId}
                  style={[styles.faceRing, index > 0 && styles.faceTucked]}
                >
                  <Face
                    name={face.name}
                    src={face.src}
                    tint={face.tint}
                    size="small"
                  />
                </View>
              ))}
            </View>
          ) : null}
          <Text style={styles.count}>{event.checkedIn}</Text>
          <CardLink
            label={CHAT_CARD_WORDS.openEvent}
            onPress={() =>
              openBodyLink(recordMentionToken("event", payload.event_id))
            }
          />
        </View>
      )}
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  foot: { marginTop: space[2.5] },
  footRow: { flexDirection: "row", alignItems: "center", gap: space[3.5] },
  faces: { flexDirection: "row" },
  // Each face ringed in the card's own fill, overlapping the one before.
  faceRing: {
    borderRadius: radius.full,
    borderWidth: space[0.5],
    borderColor: color.raised,
  },
  faceTucked: { marginLeft: -space[1.5] },
  count: { ...text("meta"), color: color.textMuted, flex: 1, minWidth: 0 },
});
