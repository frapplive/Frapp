import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { color, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { LinkButton } from "@repo/ui/phone/link-button";

/** The type line a card leads with: "Event · Brotherhood", "Poll", "Task". */
export function CardType({ children }: { children: ReactNode }) {
  return <Text style={styles.type}>{children}</Text>;
}

/** The card's title, in the member's own words. */
export function CardTitle({ text: words }: { text: string }) {
  return <Text style={styles.title}>{emojiText(words, "body")}</Text>;
}

/** A line of facts or a state, quiet. */
export function CardLine({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  /** The most lines it takes, for words a member wrote. */
  numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[styles.line, style]}>
      {children}
    </Text>
  );
}

/**
 * Where a card goes for what it doesn't do itself: Open event, Open task.
 * The quiet worded link in the chapter's colour, as web's `CardLink`.
 */
export function CardLink({
  label,
  onPress,
  hint,
}: {
  label: string;
  onPress: () => void;
  /** What a press does, for a screen reader, where the label doesn't say. */
  hint?: string;
}) {
  return (
    <LinkButton
      track="message-card: label"
      label={label}
      onPress={onPress}
      hint={hint}
    />
  );
}

const styles = StyleSheet.create({
  type: { ...text("small", "semibold"), color: color.textMuted },
  title: { ...text("body", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
});
