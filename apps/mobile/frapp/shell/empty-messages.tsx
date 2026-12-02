import { Pressable, StyleSheet, Text } from "react-native";

import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Group, Row } from "../ui/row";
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
          action={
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
      <Group>
        <Row
          size="base"
          title="Gallery"
          trailing={<Symbol name="open" tint={color.textFaint} />}
          onOpen={onGallery}
        />
        <Row
          size="base"
          title="Glass test"
          trailing={<Symbol name="open" tint={color.textFaint} />}
          onOpen={onGlassTest}
        />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { ...text("label", "semibold") },
});
