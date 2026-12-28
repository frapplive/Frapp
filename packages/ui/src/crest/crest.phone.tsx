import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { color, crestBreath } from "@repo/theme/phone";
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
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { useUi } from "../around/around.phone";
import { phoneLook } from "../look/phone";
import { crestLook } from "./crest.look";
import { CREST_LIGHT, type CrestProps } from "./crest.model";

const ui = phoneLook(crestLook);

const { dim, small, loop } = crestBreath;

/** The light, breathing. It holds still under Reduce Motion. */
function Breath({ children }: { children: ReactNode }) {
  const { reduceMotion } = useUi();
  const breath = useSharedValue(1);
  useEffect(() => {
    breath.set(1);
    if (reduceMotion) return;
    breath.set(
      withRepeat(
        withTiming(0, {
          duration: loop / 2,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(breath);
  }, [breath, reduceMotion]);
  const breathing = useAnimatedStyle(() => ({
    opacity: dim + (1 - dim) * breath.get(),
    transform: [{ scale: small + (1 - small) * breath.get() }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, breathing]}>
      {children}
    </Animated.View>
  );
}

/** Frapp's crest. It says nothing by itself: the words beside it do. */
export function Crest({ size, light }: CrestProps) {
  const id = useId();
  const { strength, gone } = CREST_LIGHT[size === "large" ? "large" : "line"];
  const glow = (
    <Svg {...ui("fade")}>
      <Defs>
        <RadialGradient id={id}>
          <Stop offset="0" stopColor={color.houseGold} stopOpacity={strength} />
          <Stop
            offset={String(gone)}
            stopColor={color.houseGold}
            stopOpacity={0}
          />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
  return (
    <View
      {...ui("frame", { size })}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {light ? (
        <View {...ui("light", { size })} pointerEvents="none">
          {light === "breathing" ? <Breath>{glow}</Breath> : glow}
        </View>
      ) : null}
      <Svg viewBox={FRAPP_CREST_VIEW_BOX} {...ui("mark", { size })}>
        <Path d={FRAPP_CREST_PATH} fillRule="evenodd" {...ui("shape")} />
      </Svg>
    </View>
  );
}
