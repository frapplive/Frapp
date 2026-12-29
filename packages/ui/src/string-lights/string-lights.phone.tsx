import { drawArt, type DrawnArt } from "@repo/theme/drawing";
import { curve, motion, timing } from "@repo/theme/phone";
import { STRING_LIGHTS } from "@repo/theme/string-lights";
import { type ReactNode, useEffect, useId, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useUi } from "../around/around.phone";
import { Drawing } from "../drawing/drawing.phone";
import { lightsMarks, type StringLightsProps } from "./string-lights.model";

const LIGHTS = STRING_LIGHTS.narrow;
const MARKS = lightsMarks(LIGHTS);
const EASE = Easing.bezier(...curve[motion.context.curve]);

/** Claude and Frapp under one string of lights, as wide as its box. */
export function StringLights({ lit }: StringLightsProps) {
  const id = useId();
  const drawn = useMemo(
    () => ({
      night: drawArt(LIGHTS.night, `${id}night`, false),
      lights: LIGHTS.lights.map((light, index) =>
        drawArt(light, `${id}light${index}`, false),
      ),
      tiles: drawArt(LIGHTS.tiles, `${id}tiles`, false),
    }),
    [id],
  );
  return (
    <View
      style={styles.frame}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Layer art={drawn.night} />
      {drawn.lights.map((art, index) => (
        <Light key={index} lit={lit} after={index * timing.doorLightBeat}>
          <Layer art={art} />
        </Light>
      ))}
      <Layer art={drawn.tiles}>
        {MARKS.map(({ transform, d, fill }) => (
          <Path
            key={transform}
            transform={transform}
            fill={fill}
            fillRule="evenodd"
            d={d}
          />
        ))}
      </Layer>
    </View>
  );
}

/** One light, a view of its own so it comes on off the JavaScript thread. */
function Light({
  lit,
  after,
  children,
}: {
  lit: boolean;
  after: number;
  children: ReactNode;
}) {
  const { reduceMotion } = useUi();
  const on = useSharedValue(lit ? 1 : 0);
  useEffect(() => {
    const to = lit ? 1 : 0;
    on.set(
      reduceMotion
        ? to
        : withDelay(
            after,
            withTiming(to, { duration: motion.context.duration, easing: EASE }),
          ),
    );
  }, [lit, after, reduceMotion, on]);
  const shown = useAnimatedStyle(() => ({ opacity: on.get() }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, shown]}>
      {children}
    </Animated.View>
  );
}

function Layer({ art, children }: { art: DrawnArt; children?: ReactNode }) {
  return (
    <Svg
      viewBox={`0 0 ${LIGHTS.width} ${LIGHTS.height}`}
      fill="none"
      style={StyleSheet.absoluteFill}
    >
      <Drawing art={art} />
      {children}
    </Svg>
  );
}

const styles = StyleSheet.create({
  frame: { width: "100%", aspectRatio: LIGHTS.width / LIGHTS.height },
});
