import { Pressable, StyleSheet, Text, View } from "react-native";

import { accent, color, radius, size, space, text } from "../theme";

/**
 * Messages in the new Frapp, empty on purpose: Stage 0 proves the switch, the
 * fence and the shell, and Stage 1 draws the screen from its board
 * (`spec/ui/reference/`, Messages). The header's "Current Frapp" is the way
 * back, the phone's half of web's "Back to the current Frapp".
 */
export function EmptyMessages({
  onBack,
  onGlassTest,
  leaving,
}: {
  onBack: () => void;
  /** Opens the glass test (#3545); here until it has its answer. */
  onGlassTest: () => void;
  leaving: boolean;
}) {
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Messages
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Current Frapp"
          accessibilityState={{ disabled: leaving }}
          disabled={leaving}
          onPress={onBack}
          hitSlop={space[2]}
        >
          <Text style={[styles.back, leaving && styles.backHeld]}>
            Current Frapp
          </Text>
        </Pressable>
      </View>
      <View style={styles.pane}>
        <Pressable
          accessibilityRole="button"
          onPress={onGlassTest}
          style={styles.paneRow}
        >
          <Text style={styles.paneRowText}>Glass test</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space[4] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space[3],
  },
  title: { ...text("displayLarge"), color: color.text },
  back: { ...text("label", "semibold"), color: accent.text },
  backHeld: { color: color.textFaint },
  pane: {
    flex: 1,
    marginBottom: space[4],
    borderRadius: radius.pane,
    backgroundColor: color.pane,
  },
  paneRow: {
    minHeight: size.rowLarge,
    justifyContent: "center",
    paddingHorizontal: size.screenPad,
  },
  paneRowText: { ...text("bodyLarge", "semibold"), color: color.text },
});
