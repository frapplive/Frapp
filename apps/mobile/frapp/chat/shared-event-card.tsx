import { StyleSheet, Text, View } from "react-native";
import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { useSharedEvent } from "@repo/hooks/shared-event";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { color, space, text } from "@repo/theme/phone";
import { CardLine } from "../ui/message-card";
import { Symbol } from "../ui/symbol";
import { EventCard } from "./event-card";
import type { RowKit } from "./row-kit";

/**
 * An event that leaves people out, sent to a conversation (#8279; the
 * concept Paul approved 2026-12-19), web's `SharedEventCard` on the phone.
 * The message carries only the event's address, so each reader draws the
 * card from their own read: one the event shows itself to gets the whole
 * event card, drawn from the event as it is now; anyone else gets a lock
 * and "Private event", and never its name, day, place or points. "Removed
 * event" once it is gone.
 */
export function SharedEventCard({
  payload,
  kit,
}: {
  payload: SharedRecordPayload;
  kit: RowKit;
}) {
  const shown = useSharedEvent(payload.record_id);
  if (shown.event) return <EventCard payload={shown.event} kit={kit} />;
  return (
    <ChatCard>
      <View testID={`shared-event-card-${shown.state}`} style={styles.face}>
        <Symbol
          name={shown.state === "hidden" ? "lock" : "event"}
          tint={color.textMuted}
        />
        <View style={styles.words}>
          <Text
            style={[styles.quiet, shown.state === "loading" && styles.loading]}
          >
            {shown.title}
          </Text>
          {shown.line ? <CardLine>{shown.line}</CardLine> : null}
        </View>
      </View>
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: "row", alignItems: "flex-start", gap: space[2.5] },
  words: { flex: 1, minWidth: 0 },
  quiet: { ...text("body", "semibold"), color: color.textMuted },
  loading: { color: color.textFaint },
});
