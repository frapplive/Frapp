import { motion, opacity } from "@repo/theme/phone";
import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useUi } from "../around/around.phone";
import { phoneLook } from "../look/phone";
import { liveDotLook } from "./live-dot.look";
import type { LiveDotProps } from "./live-dot.model";

const ui = phoneLook(liveDotLook);
/** One breath out; it comes back at the same pace. */
const BREATH = {
  duration: motion.signature.duration,
  easing: Easing.inOut(Easing.ease),
  reduceMotion: ReduceMotion.Never,
};

/** A recording's dot, which breathes while it is live. */
export function LiveDot({ tone, label }: LiveDotProps) {
  const { reduceMotion } = useUi();
  const breathes = tone === "live" && !reduceMotion;
  const shown = useSharedValue<number>(opacity.shown);
  useEffect(() => {
    if (breathes)
      shown.set(
        withRepeat(
          withTiming(opacity.disabled, BREATH),
          -1,
          true,
          undefined,
          ReduceMotion.Never,
        ),
      );
    return () => {
      cancelAnimation(shown);
      shown.set(opacity.shown);
    };
  }, [breathes, shown]);
  const breath = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const dot = ui("dot", { tone });
  return (
    <Animated.View
      testID={dot.testID}
      {...(label
        ? { accessible: true, accessibilityLabel: label }
        : {
            accessibilityElementsHidden: true,
            importantForAccessibility: "no-hide-descendants",
          })}
      style={[dot.style, breath]}
    />
  );
}
