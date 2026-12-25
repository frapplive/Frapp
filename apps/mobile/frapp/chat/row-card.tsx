import { StyleSheet, View } from "react-native";
import { MESSAGE_WORDS } from "@repo/validation";
import { opacity } from "@repo/theme/phone";
import { MessageCard } from "./message-card";
import { accessibilityActionProps, type RowAction } from "./row-actions";
import type { RowParts } from "./use-row-parts";

/**
 * A message's card, in place of its words or under its note. One still
 * sending is dimmed (Bubbles has no bubble to dim, so the card takes it) and
 * says so to a screen reader, as web's row does: a row with a card isn't one
 * element, so its label isn't read.
 */
export function RowCard({ parts }: { parts: RowParts }) {
  const { message, kit, card, own, sending, onChip, sheet } = parts;
  if (!card) return null;
  return (
    <View
      style={[
        styles.card,
        own && styles.cardOwn,
        kit.density === "bubbles" && sending && styles.sending,
      ]}
    >
      <MessageCard
        message={message}
        card={card}
        kit={kit}
        onChip={onChip}
        onHold={sheet.hold}
      />
      {sending ? (
        <View
          accessible
          accessibilityLabel={MESSAGE_WORDS.sending}
          style={styles.spokenOnly}
        />
      ) : null}
    </View>
  );
}

/**
 * A card row isn't one element (its options are each a control), so what the
 * row would say and its actions (its press-and-hold sheet among them, #7036)
 * ride one point a screen reader lands on before the card.
 */
export function CardSpoken({
  spoken,
  actions,
}: {
  spoken: string;
  actions: readonly RowAction[];
}) {
  return (
    <View
      testID="card-row-actions"
      accessible
      accessibilityLabel={spoken}
      {...accessibilityActionProps(actions)}
      style={styles.spokenOnly}
    />
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: "stretch" },
  cardOwn: { alignItems: "flex-end" },
  sending: { opacity: opacity.inFlight },
  // Heard, not seen: a point a screen reader can land on.
  spokenOnly: {
    position: "absolute",
    width: StyleSheet.hairlineWidth,
    height: StyleSheet.hairlineWidth,
  },
});
