import { Children, type ComponentProps, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { opacity, size, space } from "@repo/theme/phone";
import { ClassCard } from "@repo/ui/phone/class-card";
import { pressTag } from "@repo/ui/phone/press-name";

/** A class under a finger (`@repo/ui`'s `ClassCard`). */
export function PressedClassCard({
  track,
  label,
  onOpen,
  ...drawn
}: {
  track: string;
  /** All it says, in one line. */
  label: string;
  onOpen: () => void;
} & Pick<
  ComponentProps<typeof ClassCard>,
  "code" | "name" | "line" | "color"
>) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <ClassCard {...drawn} />
    </Pressable>
  );
}

/** Classes in one line, running off the screen's edge to be swiped along. */
export function ClassStrip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="list"
      accessibilityLabel={label}
      contentContainerStyle={styles.strip}
    >
      {Children.map(children, (child) => (
        <View style={styles.inStrip}>{child}</View>
      ))}
    </ScrollView>
  );
}

/** Below this, in points of the words' own size, a class has the whole line. */
const TWO_ACROSS_FROM = 300;

/** Classes two to a line, or one where the words are set too large for two. */
export function ClassGrid({ children }: { children: ReactNode }) {
  const { width, fontScale } = useWindowDimensions();
  const across = width / fontScale < TWO_ACROSS_FROM ? 1 : 2;
  const cards = Children.toArray(children);
  const lines = Array.from(
    { length: Math.ceil(cards.length / across) },
    (_, line) => cards.slice(line * across, (line + 1) * across),
  );
  return (
    <View style={styles.grid}>
      {lines.map((line, at) => (
        <View key={at} style={styles.line}>
          {line.map((card, place) => (
            <View key={place} style={styles.inLine}>
              {card}
            </View>
          ))}
          {line.length < across ? <View style={styles.inLine} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // As tall as the tallest beside it.
  card: { flexGrow: 1 },
  pressed: { opacity: opacity.pressed },
  strip: { gap: space[2.5], paddingHorizontal: size.screenInset },
  inStrip: { width: size.classCardWide },
  grid: { gap: space[3], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[3] },
  inLine: { flex: 1 },
});
