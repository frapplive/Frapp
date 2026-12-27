import { MORE_CARD_WORDS } from "@repo/validation";
import { StyleSheet, Text } from "react-native";
import { pointsChange, type PointsPayload } from "@repo/chat-core/cards";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { color, space, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { CardType } from "../ui/message-card";
import { CardQuote } from "./card-quote";

/**
 * A points change in a conversation (`kind: "points"`, #3383), today's phone
 * card in the new look (R6Cards): who granted or deducted how many points
 * from whom, and why. A read-only record the server posts after the ledger
 * write commits; a correction is a new entry, never an edit. The names are
 * the snapshot taken at that write, so a member who has since left still
 * reads by name. The sentence is `pointsChange` (`@repo/chat-core/cards`),
 * the words every surface uses: a grant in the good colour, a deduction in
 * the bad one with the typographic minus.
 */
export function PointsCard({ payload }: { payload: PointsPayload }) {
  const change = pointsChange(payload);
  return (
    <ChatCard>
      <CardType>{MORE_CARD_WORDS.points}</CardType>
      <Text style={styles.sentence}>
        {emojiText(payload.actor_name, "body")}
        <Text style={styles.muted}> {change.verb} </Text>
        <Text style={change.fine ? styles.fine : styles.grant}>
          {change.amount}
        </Text>
        <Text style={styles.muted}> {change.preposition} </Text>
        {emojiText(payload.recipient_name, "body")}
      </Text>
      {payload.reason.trim() ? <CardQuote text={payload.reason} /> : null}
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  sentence: {
    ...text("body", "semibold"),
    color: color.text,
    marginTop: space[0.5],
  },
  muted: { ...text("body"), color: color.textMuted },
  grant: { color: color.ok },
  fine: { color: color.bad },
});
