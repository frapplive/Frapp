import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { color, opacity, text } from "@repo/theme/phone";

/** How far the bar's words grow with the phone's text size: it is one height. */
export const BAR_WORD_MAX_SCALE = 1.3;

/** How small a button's words, or a pill's, get before they are cut instead. */
export const BAR_WORD_LEAST = 0.8;

/** Wider than any of the bar's words get, so they are measured unwrapped. */
const MEASURE_ROOM = 1000;

/** One line of the bar's words, at the size the whole bar stops growing at. */
export function LineWords({
  typed = false,
  tint = color.textMuted,
  children,
}: {
  typed?: boolean;
  tint?: string;
  children: ReactNode;
}) {
  return (
    <Text
      style={[styles.words, { color: tint }, typed && styles.typed]}
      numberOfLines={1}
      maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
    >
      {children}
    </Text>
  );
}

/**
 * The first of `words` that fit on one line, so a name is never cut. Unseen
 * copies, free to be as wide as they like, say how much room each needs at
 * the member's text size. When none does, the last is drawn whatever the
 * room; one ending in `null` leaves that to `instead`.
 */
export function FitWords({
  words,
  tint,
  centered = false,
  instead = null,
}: {
  words: readonly ReactNode[];
  tint?: string;
  centered?: boolean;
  /** Drawn when no words fit: a symbol that says it alone. */
  instead?: ReactNode;
}) {
  const [room, setRoom] = useState<number | null>(null);
  const [needs, setNeeds] = useState<Readonly<Record<number, number>>>({});
  const fitting = words.findIndex(
    (_, at) => room === null || (needs[at] ?? 0) <= room,
  );
  const shown = words[fitting < 0 ? words.length - 1 : fitting];
  return (
    <View
      style={[styles.fit, centered && styles.centered]}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      {shown ? <LineWords tint={tint}>{shown}</LineWords> : instead}
      <Unseen>
        {words.slice(0, -1).map((each, at) => (
          <View
            key={at}
            style={styles.measured}
            onLayout={({ nativeEvent }) =>
              setNeeds((before) => ({
                ...before,
                [at]: nativeEvent.layout.width,
              }))
            }
          >
            <LineWords>{each}</LineWords>
          </View>
        ))}
      </Unseen>
    </View>
  );
}

/** Holds copies drawn only to be measured, out of sight and out of reach. */
export function Unseen({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.unseen}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { ...text("label") },
  typed: { flex: 1, color: color.text },
  fit: { flex: 1, overflow: "hidden" },
  centered: { alignItems: "center" },
  unseen: {
    position: "absolute",
    left: 0,
    top: 0,
    width: MEASURE_ROOM,
    opacity: opacity.hidden,
  },
  measured: { alignSelf: "flex-start" },
});
