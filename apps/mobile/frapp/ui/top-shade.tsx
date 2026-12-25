import { StyleSheet, View } from "react-native";
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, opacity, space } from "@repo/theme/phone";

/** How far under the clock the page is still going away. */
const FADES_OVER = space[6];

/**
 * What a page goes away under as it is read (#9141): the ground behind the
 * clock, fading into the page. At the top of the page there is nothing over
 * it to hide, so the shade isn't there; it comes with the first of the
 * scroll. `y` is where the page is.
 */
export function TopShade({ y }: { y: SharedValue<number> }) {
  const { top } = useSafeAreaInsets();
  const shown = useAnimatedStyle(() => ({
    opacity: interpolate(
      y.get(),
      [0, FADES_OVER],
      [opacity.hidden, opacity.shown],
      "clamp",
    ),
  }));
  return (
    <Animated.View
      pointerEvents="none"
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
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shade: { position: "absolute", top: 0, left: 0, right: 0 },
  ground: { backgroundColor: color.ground },
});
