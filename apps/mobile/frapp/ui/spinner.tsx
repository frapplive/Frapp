import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { color, size, timing } from "@repo/theme/phone";
import { useUi } from "./provider";

const LINE = 2;
const MIDDLE = size.icon / 2;
const RADIUS = (size.icon - LINE) / 2;
const AROUND = 2 * Math.PI * RADIUS;
const WHOLE_TURN = 360;

/**
 * A small turning ring at the end of a row whose own thing is on its way (a
 * file going up). It stands in room the row already has, so nothing moves
 * when it comes or goes, and it is silent: the row says what is happening.
 * Still for whoever asked for less motion. Web's twin is
 * `apps/web/frapp/ui/spinner.tsx`.
 */
export function Spinner() {
  const { reduceMotion } = useUi();
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = 0;
    if (reduceMotion) return;
    turn.value = withRepeat(
      withTiming(WHOLE_TURN, {
        duration: timing.spin,
        easing: Easing.linear,
      }),
      -1,
    );
    return () => cancelAnimation(turn);
  }, [reduceMotion, turn]);
  const turned = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.value}deg` }],
  }));
  return (
    <Animated.View
      style={[{ width: size.icon, height: size.icon }, turned]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size.icon} height={size.icon}>
        <Circle
          cx={MIDDLE}
          cy={MIDDLE}
          r={RADIUS}
          fill="none"
          stroke={color.textOff}
          strokeWidth={LINE}
        />
        <Circle
          cx={MIDDLE}
          cy={MIDDLE}
          r={RADIUS}
          fill="none"
          stroke={color.text}
          strokeWidth={LINE}
          strokeLinecap="round"
          strokeDasharray={[AROUND / 3, AROUND]}
        />
      </Svg>
    </Animated.View>
  );
}
