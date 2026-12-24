import { StyleSheet, Text } from "react-native";
import { MESSAGE_WORDS } from "@repo/validation";
import { rowStyles } from "./row-styles";
import type { RowParts } from "./use-row-parts";

/** Whether a card is drawn in place of the words, with no note above it. */
export const cardHidesWords = ({ card, note }: RowParts) => !!card && !note;

/**
 * Edited and Pinned, and where each is said: after the words' last line, or
 * on a line of its own `under` them. A card with no note draws no words, so
 * both go under it; a message with none (a photo, a GIF) has only Pinned to
 * put there, never in a bubble of its own.
 */
export function rowMarks(parts: RowParts): {
  inline: string[];
  under: string[];
} {
  const edited = parts.edited ? [MESSAGE_WORDS.edited] : [];
  const pinned = parts.pinned ? [MESSAGE_WORDS.pinned] : [];
  if (cardHidesWords(parts))
    return { inline: [], under: [...edited, ...pinned] };
  return !parts.parsed || parts.parsed.empty
    ? { inline: edited, under: pinned }
    : { inline: [...edited, ...pinned], under: [] };
}

/** The marks on a line of their own, under a card, a photo or a GIF. */
export function MarksLine({ parts }: { parts: RowParts }) {
  const { under } = rowMarks(parts);
  const { card, own } = parts;
  if (under.length === 0) return null;
  return (
    <Text
      testID="row-marks"
      // A card row says these from `CardSpoken`, so they're read once.
      accessibilityElementsHidden={!!card}
      importantForAccessibility={card ? "no-hide-descendants" : "auto"}
      style={[rowStyles.small, own && styles.own]}
    >
      {under.join(" ")}
    </Text>
  );
}

const styles = StyleSheet.create({ own: { alignSelf: "flex-end" } });
