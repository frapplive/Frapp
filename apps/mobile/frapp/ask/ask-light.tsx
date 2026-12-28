import { useEffect, useId } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import {
  askLight,
  type AskLight as Strength,
  askLightPlace,
  color,
  motion,
} from "@repo/theme/phone";
import { useUi } from "@repo/ui/phone/around";

/**
 * Frapp's gold light, rising from under where it is asked (#9151): brightest
 * before the first question and while it thinks. It takes the place of the
 * wash every other screen has.
 */
export function AskLight({ strength }: { strength: Strength }) {
  const id = useId();
  const { reduceMotion } = useUi();
  const to = askLight.strength[strength];
  const light = useSharedValue<number>(to);
  useEffect(() => {
    light.value = reduceMotion
      ? to
      : withTiming(to, { duration: motion.context.duration });
  }, [light, to, reduceMotion]);
  const lit = useAnimatedStyle(() => ({ opacity: light.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.light, lit]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="ask-light"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id}>
            <Stop offset="0" stopColor={color.houseGold} />
            <Stop
              offset={String(askLight.gone)}
              stopColor={color.houseGold}
              stopOpacity={0}
            />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  light: { position: "absolute", ...askLightPlace },
});
