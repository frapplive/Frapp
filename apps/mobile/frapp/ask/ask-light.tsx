import { type ReactNode, useEffect, useId } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import {
  askLight,
  type AskLight as Strength,
  askLightPlace,
  color,
  crestBreath,
  motion,
} from "@repo/theme/phone";
import { Crest } from "@repo/ui/phone/crest";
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

/** The light behind the crest, breathing. */
function Breath({ children }: { children: ReactNode }) {
  const { reduceMotion } = useUi();
  const breath = useSharedValue(1);
  useEffect(() => {
    breath.value = 1;
    if (reduceMotion) return;
    breath.value = withRepeat(
      withTiming(0, {
        duration: crestBreath.loop / 2,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    );
    return () => cancelAnimation(breath);
  }, [breath, reduceMotion]);
  const breathing = useAnimatedStyle(() => ({
    opacity: crestBreath.dim + (1 - crestBreath.dim) * breath.value,
    transform: [
      { scale: crestBreath.small + (1 - crestBreath.small) * breath.value },
    ],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, breathing]}>
      {children}
    </Animated.View>
  );
}

const breathes = (light: ReactNode) => <Breath>{light}</Breath>;

/** Frapp's crest while it thinks. It holds still under Reduce Motion. */
export function ThinkingCrest() {
  return (
    <View testID="ask-thinking">
      <Crest light={breathes} />
    </View>
  );
}

const styles = StyleSheet.create({
  light: { position: "absolute", ...askLightPlace },
});
