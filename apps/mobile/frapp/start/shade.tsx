import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { color, opacity, size, startShade } from "@repo/theme/phone";

/** The fade at its top, from nothing to all of it. */
const EDGE = startShade.over + startShade.into;

/**
 * The dark under the words, for as long as they move and wherever there is no
 * drawing. The picture has its own, but hears of a move after the words have
 * begun it, and a slow phone draws it later still: without this they would
 * cross the house on their way up. It stands on the panel, so it goes with them
 * on every frame. At rest the picture's own is all there is.
 *
 * `dark` is how much of it there is, 0 to 1. `held` is all of it, with no
 * drawing up.
 */
export function Shade({
  dark,
  held,
}: {
  dark: SharedValue<number>;
  held: boolean;
}) {
  const window = useWindowDimensions();
  const style = useAnimatedStyle(() => ({
    opacity: held ? opacity.shown : dark.get(),
  }));
  // All across the window, though the words stop short of a tablet's sides.
  const beside = Math.min(0, (size.startWords - window.width) / 2);
  return (
    <Animated.View
      testID="start-shade"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.shade,
        { left: beside, right: beside, bottom: -window.height },
        style,
      ]}
    >
      <Svg width="100%" height={EDGE}>
        <Defs>
          <LinearGradient id="start-shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.ground} stopOpacity={0} />
            <Stop
              offset={String(startShade.over / 2 / EDGE)}
              stopColor={color.ground}
              stopOpacity={startShade.line * 0.42}
            />
            <Stop
              offset={String(startShade.over / EDGE)}
              stopColor={color.ground}
              stopOpacity={startShade.line}
            />
            <Stop
              offset="1"
              stopColor={color.ground}
              stopOpacity={startShade.words}
            />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#start-shade)" />
      </Svg>
      <View style={styles.rest} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shade: { position: "absolute", top: -startShade.over },
  rest: {
    flex: 1,
    backgroundColor: color.ground,
    opacity: startShade.words,
  },
});
