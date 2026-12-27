import { StyleSheet, View } from "react-native";
import { useEventTypeColorKey } from "@repo/hooks";
import {
  MINUTES_CARD_WORDS,
  minutesCardLine,
  recordMentionToken,
  type MinutesCardPayload,
} from "@repo/validation";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { CardLine, CardTitle, CardType } from "../ui/message-card";
import { openBodyLink } from "./open-link";

/**
 * Posted minutes sent to a conversation (#7285; board R15Meetings, "The card
 * a channel gets"; `spec/behavior/meetings.md` § Sending minutes to a
 * channel), web's minutes card on the phone: "Minutes", the meeting's name,
 * then its day and kind beside a small Open. A link, never the minutes'
 * words, because a conversation can hold people the meeting didn't invite.
 *
 * Its stripe is the event's type colour, read from the event as it is now,
 * as web's is (`useEventTypeColorKey`): the board's yellow is a Chapter
 * meeting's type. Plain where the event can't be read (a member it doesn't
 * invite, whom the API 404s). The day is the reader's own
 * (`minutesCardLine`).
 *
 * Open pushes the event's screen the way an event card's Open event does
 * (`openBodyLink` with the event's mention, `/event?id=…`); the minutes
 * are on its tabs. A member the meeting didn't invite lands on that screen's
 * own "isn't available". Minutes whose event was already deleted when they
 * were sent draw no Open.
 */
export function MinutesCard({ payload }: { payload: MinutesCardPayload }) {
  const eventId = payload.event_id;
  const stripe = useEventTypeColorKey(eventId) ?? "plain";
  return (
    <ChatCard stripe={stripe}>
      <CardType>{MINUTES_CARD_WORDS.type}</CardType>
      <CardTitle text={payload.title} />
      <View style={styles.foot}>
        <CardLine style={styles.line}>{minutesCardLine(payload)}</CardLine>
        {eventId ? (
          <Button
            size="small"
            label={MINUTES_CARD_WORDS.open}
            onPress={() => openBodyLink(recordMentionToken("event", eventId))}
          />
        ) : null}
      </View>
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  foot: {
    marginTop: space[1],
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
  },
  line: { flex: 1, minWidth: 0 },
});
