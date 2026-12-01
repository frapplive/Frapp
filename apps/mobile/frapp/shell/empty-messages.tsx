import { Pressable, StyleSheet, Text, View } from "react-native";

import { color, radius, space, type } from "../theme";

/**
 * Messages in the new Frapp, empty on purpose: Stage 0 proves the switch, the
 * fence and the shell, and Stage 1 draws the screen from its board
 * (`spec/ui/reference/`, Messages). The header's "Current Frapp" is the way
 * back, the phone's half of web's "Back to the current Frapp".
 */
export function EmptyMessages({
  onBack,
  leaving,
}: {
  onBack: () => void;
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
          accessibilityState={{ disabled: leaving }}
          disabled={leaving}
          onPress={onBack}
          hitSlop={space(2)}
        >
          <Text style={[styles.back, leaving && styles.backHeld]}>
            Current Frapp
          </Text>
        </Pressable>
      </View>
      <View style={styles.pane} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space(4) },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space(3),
  },
  title: { ...type.title, color: color.text },
  back: { ...type.meta, color: color.chapter },
  backHeld: { color: color.faint },
  pane: {
    flex: 1,
    marginBottom: space(4),
    borderRadius: radius.pane,
    backgroundColor: color.pane,
  },
});
