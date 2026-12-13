import type { ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, opacity, radius, size, space } from "../../theme";
import { Wash } from "../../ui/wash";

/**
 * What each of the founder's screens stands on, on the phone (`M-Found`,
 * the "Marcus founding" lane of `O-Paths`): the ground and Frapp's wash, the
 * words at the top, the house, what the screen asks under it, and the
 * buttons in the panel at the foot. Joining's `JoinFrame` with a body
 * between the house and the panel, since Find your chapter, the colours and
 * the channels sit there on the boards. It scrolls, so a small phone or a
 * large text size still reaches every button.
 *
 * `dimmed` sinks the screen under a sheet (`mf3`: Bring them in slides up
 * over the dimmed house); the sheet itself is drawn in the layer above.
 */
export function FoundFrame({
  label,
  heading,
  house,
  body,
  foot,
  dimmed = false,
}: {
  /** What this screen is, for a screen reader. */
  label: string;
  heading: ReactNode;
  /** The house, at the width the frame gives it. */
  house: (width: number) => ReactNode;
  body?: ReactNode;
  /** The buttons; null draws no panel. */
  foot: ReactNode;
  dimmed?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const houseWidth = Math.max(0, width - size.screenInset * 2);
  return (
    <View
      style={styles.frame}
      accessibilityLabel={label}
      importantForAccessibility={dimmed ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={dimmed}
    >
      <Wash />
      <ScrollView
        style={[styles.fill, dimmed && styles.dimmed]}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + space[6],
            paddingBottom: insets.bottom + space[4],
          },
        ]}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!dimmed}
      >
        <View style={styles.heading}>{heading}</View>
        <View style={styles.house}>{house(houseWidth)}</View>
        {body ? <View style={styles.body}>{body}</View> : null}
        {foot ? <View style={styles.foot}>{foot}</View> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  dimmed: { opacity: opacity.away },
  content: {
    flexGrow: 1,
    gap: space[6],
    paddingHorizontal: size.screenInset,
  },
  heading: { gap: space[2] },
  house: { alignItems: "center" },
  body: { gap: space[3] },
  foot: {
    marginTop: "auto",
    gap: space[3],
    padding: size.panePad,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
});
