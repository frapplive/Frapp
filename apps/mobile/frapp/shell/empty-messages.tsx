import { Pressable, StyleSheet, Text, View } from "react-native";

import { color, radius, size, space, text } from "../theme";
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Screen } from "../ui/screen";
import { Symbol } from "../ui/symbol";

/**
 * Messages in the new Frapp, empty on purpose: Stage 0 proved the switch,
 * the fence and the shell, and Stage 2 draws the screen from its board
 * (`spec/ui/reference/`, Messages). Until then it holds the ways out of the
 * preview: "Current Frapp", the phone's half of web's "Back to the current
 * Frapp", and the two preview-only screens.
 */
export function EmptyMessages({
  onBack,
  onGlassTest,
  onGallery,
  leaving,
}: {
  onBack: () => void;
  /** Opens the glass test (#3545); here until it has its answer. */
  onGlassTest: () => void;
  /** Opens the component gallery (#6446). */
  onGallery: () => void;
  leaving: boolean;
}) {
  const accent = useAccent();
  return (
    <Screen
      header={
        <Header
          title="Messages"
          actions={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Current Frapp"
              accessibilityState={{ disabled: leaving }}
              disabled={leaving}
              onPress={onBack}
              hitSlop={space[2]}
            >
              <Text
                style={[
                  styles.back,
                  { color: leaving ? color.textFaint : accent.text },
                ]}
              >
                Current Frapp
              </Text>
            </Pressable>
          }
        />
      }
    >
      <View style={styles.pane}>
        <Pressable
          accessibilityRole="button"
          onPress={onGallery}
          style={({ pressed }) => [styles.row, pressed && styles.rowHeld]}
        >
          <Text style={styles.rowText}>Gallery</Text>
          <Symbol name="open" tint={color.textFaint} />
        </Pressable>
        <View style={styles.rule} />
        <Pressable
          accessibilityRole="button"
          onPress={onGlassTest}
          style={({ pressed }) => [styles.row, pressed && styles.rowHeld]}
        >
          <Text style={styles.rowText}>Glass test</Text>
          <Symbol name="open" tint={color.textFaint} />
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { ...text("label", "semibold") },
  pane: {
    marginTop: space[3],
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: size.rowLarge,
    paddingHorizontal: space[3.5],
  },
  rowHeld: { backgroundColor: color.fillHover },
  rowText: { ...text("bodyLarge", "semibold"), color: color.text },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
});
