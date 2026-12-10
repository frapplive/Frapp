import { StyleSheet, View } from "react-native";
import {
  MINUTES_CARD_WORDS,
  minutesCardLine,
  recordMentionToken,
  type MinutesCardPayload,
} from "@repo/validation";
import { space } from "../theme";
import { Button } from "../ui/button";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { openBodyLink } from "./open-link";

/**
 * Posted minutes sent to a conversation (#7285; board R15Meetings, "The card
 * a channel gets"; `spec/behavior/meetings.md` § Sending minutes to a
 * channel), web's minutes card on the phone: "Minutes", the meeting's name,
 * then its day and kind beside a small Open. A link, never the minutes'
 * words, because a conversation can hold people the meeting didn't invite.
 *
 * Its stripe is the Chapter event colour (amber), the one the board draws
 * it in, through the frame's own event stripe (`CardShell`). The day is the
 * reader's own (`minutesCardLine`).
 *
 * Open pushes the event's screen the way an event card's Open event does
 * (`openBodyLink` with the event's mention, `/x/event?id=…`); the minutes
 * are on its tabs. A member the meeting didn't invite lands on that screen's
 * own "isn't available". Minutes whose event was deleted draw no Open.
 */
export function MinutesCard({ payload }: { payload: MinutesCardPayload }) {
  const eventId = payload.event_id;
  return (
    <CardShell stripe="amber">
      <CardType>{MINUTES_CARD_WORDS.type}</CardType>
      <CardTitle text={payload.title} />
      <View style={styles.foot}>
        <CardLine style={styles.line}>{minutesCardLine(payload)}</CardLine>
        {eventId ? (
          <Button
            size="base"
            label={MINUTES_CARD_WORDS.open}
            onPress={() => openBodyLink(recordMentionToken("event", eventId))}
          />
        ) : null}
      </View>
    </CardShell>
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
