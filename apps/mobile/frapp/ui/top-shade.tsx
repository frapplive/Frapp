import { StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { BAR_WORD_MAX_SCALE } from "@repo/ui/phone/stands-on";
import { emojiText } from "@repo/ui/phone/emoji";
import { BACK_LINE } from "@repo/ui/phone/way-back";

/** How far under the clock the page is still going away. */
const FADES_OVER = space[6];

/**
 * What a page goes away under as it is read (#9141): the ground behind the
 * clock, fading into the page. At the top of the page there is nothing over
 * it to hide, so the shade isn't there; it comes with the first of the
 * scroll. `y` is where the page is.
 *
 * On a page to come back from it is as deep as Back's line, so Back stays
 * readable over what goes by. The page's own name is on that line, so as the
 * shade takes it, it comes back small and in the middle: a page that scrolls
 * only a little is never left without one. `gone` is how far that is, for a
 * name further down (an album's, on its cover).
 */
export function TopShade({
  y,
  back = false,
  name = null,
  gone = FADES_OVER,
}: {
  y: SharedValue<number>;
  back?: boolean;
  name?: string | null;
  gone?: number;
}) {
  const insets = useSafeAreaInsets();
  const top = insets.top + (back ? BACK_LINE : 0);
  const shown = useAnimatedStyle(() => ({
    opacity: interpolate(
      y.get(),
      [0, FADES_OVER],
      [opacity.hidden, opacity.shown],
      "clamp",
    ),
  }));
  const named = useAnimatedStyle(() => ({
    opacity: interpolate(
      y.get(),
      [gone - FADES_OVER, gone],
      [opacity.hidden, opacity.shown],
      "clamp",
    ),
  }));
  return (
    <Animated.View
      pointerEvents="none"
      // The page's own name is what a screen reader reads.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.shade, shown]}
      testID="top-shade"
    >
      <View style={[styles.ground, { height: top }]} />
      <Svg width="100%" height={FADES_OVER}>
        <Defs>
          <LinearGradient id="top-shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.ground} stopOpacity={1} />
            <Stop offset="1" stopColor={color.ground} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#top-shade)" />
      </Svg>
      {back && name ? (
        <Animated.View
          style={[styles.named, { top: insets.top + space[1] }, named]}
        >
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
            style={styles.name}
          >
            {emojiText(name, "body")}
          </Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shade: { position: "absolute", top: 0, left: 0, right: 0 },
  ground: { backgroundColor: color.ground },
  named: {
    position: "absolute",
    left: size.screenInset + size.touch,
    right: size.screenInset + size.touch,
    height: size.touch,
    justifyContent: "center",
  },
  name: {
    ...text("body", "bold"),
    color: color.text,
    textAlign: "center",
  },
});
