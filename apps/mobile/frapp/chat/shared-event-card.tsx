import { StyleSheet, Text, View } from "react-native";
import { statusOf } from "@repo/api-sdk";
import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { eventPayloadOf } from "@repo/chat-core/cards";
import { sharedRecordShown, useEvent, useRecordMention } from "@repo/hooks";
import { RECORD_MENTION_REMOVED_LABELS } from "@repo/validation";
import { color, space, text } from "../theme";
import { CardLine, CardShell } from "../ui/message-card";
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
  const read = useRecordMention({ kind: "event", id: payload.record_id });
  const shown = sharedRecordShown("event", read.data);
  const live = useEvent(shown.state === "ok" ? payload.record_id : "");
  const event = live.data
    ? eventPayloadOf({ ...live.data, event_id: payload.record_id })
    : null;
  if (shown.state === "ok" && event) {
    return <EventCard payload={event} kit={kit} />;
  }
  // Deleted between the two reads: the event read's 404 says so.
  const gone = shown.state === "ok" && statusOf(live.error) === 404;
  const state = gone
    ? "removed"
    : shown.state === "ok"
      ? "loading"
      : shown.state;
  const title = gone ? RECORD_MENTION_REMOVED_LABELS.event : shown.title;
  return (
    <CardShell>
      <View testID={`shared-event-card-${state}`} style={styles.face}>
        <Symbol
          name={state === "hidden" ? "lock" : "event"}
          tint={color.textMuted}
        />
        <View style={styles.words}>
          <Text style={[styles.quiet, state === "loading" && styles.loading]}>
            {title}
          </Text>
          {state === "hidden" && shown.line ? (
            <CardLine>{shown.line}</CardLine>
          ) : null}
        </View>
      </View>
    </CardShell>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: "row", alignItems: "flex-start", gap: space[2.5] },
  words: { flex: 1, minWidth: 0 },
  quiet: { ...text("body", "semibold"), color: color.textMuted },
  loading: { color: color.textFaint },
});
