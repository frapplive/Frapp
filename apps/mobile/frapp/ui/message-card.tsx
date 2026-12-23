import type { ReactNode } from "react";
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import type { EventTypeColorKey } from "@repo/validation";
import { color, eventTypeColor, radius, size, space, text } from "../theme";
import { emojiText } from "./emoji";
import { LinkButton } from "./section-header";
import { OnRaised } from "./surface";

/**
 * The frame of a card in a message (R6Cards), web's `CardShell`: a raised
 * surface with a hairline edge, no wider than a dialog, under the sender's
 * name. Shared by the event, poll and task cards (`frapp-ui.md`
 * § MessageCard). A card in chat is the board's own design, not a list row,
 * so "Rows, not cards" doesn't apply to it.
 */
export function CardShell({
  stripe,
  flush = false,
  children,
}: {
  /**
   * An event's stripe down the left, in its type's colour, or `"plain"`
   * where it has none. Polls and tasks have no stripe.
   */
  stripe?: EventTypeColorKey | "plain";
  /** No padding of its own, for a card that is a list of `Row`s. */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      testID="message-card"
      style={[
        styles.card,
        flush ? styles.flush : stripe ? styles.striped : styles.plain,
      ]}
    >
      {stripe ? (
        <View
          testID={`card-stripe-${stripe}`}
          style={[
            styles.stripe,
            {
              backgroundColor:
                stripe === "plain" ? color.lineStrong : eventTypeColor[stripe],
            },
          ]}
        />
      ) : null}
      <OnRaised.Provider value>{children}</OnRaised.Provider>
    </View>
  );
}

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
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  return <Text style={[styles.line, style]}>{children}</Text>;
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
  card: {
    marginTop: space[1.5],
    width: "100%",
    maxWidth: size.dialog,
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  plain: { paddingVertical: space[3], paddingHorizontal: space[3.5] },
  // Room on the left for an event's stripe.
  striped: {
    paddingVertical: space[3],
    paddingLeft: space[6],
    paddingRight: space[3.5],
  },
  // Rows run edge to edge, clipped to the corners as a `Group`'s are.
  flush: { overflow: "hidden" },
  stripe: {
    position: "absolute",
    top: space[3],
    bottom: space[3],
    left: space[2],
    width: space[1],
    borderRadius: radius.bar,
  },
  type: { ...text("small", "semibold"), color: color.textMuted },
  title: { ...text("body", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
});
