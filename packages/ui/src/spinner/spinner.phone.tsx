import { timing } from "@repo/theme/phone";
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
import { useUi } from "../around/around.phone";
import { phoneLook } from "../look/phone";
import { spinnerLook } from "./spinner.look";
import { SPINNER } from "./spinner.model";

const ui = phoneLook(spinnerLook);
const WHOLE_TURN = 360;

/**
 * A thing on its way, at the end of its own row: a file going up. The row has
 * room for it already, so nothing moves when it comes or goes, and the row
 * says what is happening.
 */
export function Spinner() {
  const { reduceMotion } = useUi();
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.set(0);
    if (reduceMotion) return;
    turn.set(
      withRepeat(
        withTiming(WHOLE_TURN, {
          duration: timing.spin,
          easing: Easing.linear,
        }),
        -1,
      ),
    );
    return () => cancelAnimation(turn);
  }, [reduceMotion, turn]);
  const turned = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.get()}deg` }],
  }));
  const frame = ui("frame");
  return (
    <Animated.View
      testID={frame.testID}
      style={[frame.style, turned]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg viewBox={SPINNER.view} width="100%" height="100%">
        <Circle {...SPINNER.circle} {...ui("track")} />
        <Circle {...SPINNER.circle} {...SPINNER.turning} {...ui("turning")} />
      </Svg>
    </Animated.View>
  );
}
