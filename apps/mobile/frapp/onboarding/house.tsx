import { useEffect, useId, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";
import { useHouseDrawing } from "@repo/hooks/use-house-drawing";
import {
  HOUSE_BREATH,
  HOUSE_FLICKER,
  HOUSE_PLACES,
  HOUSE_SIZE,
  HOUSE_TIMING,
  houseLabel,
  type HouseCounts,
  type HouseGradient,
  type HouseMotion,
  type HousePaint,
  type HouseState,
} from "@repo/validation/house";
import { ChapterMark } from "../shell/chapter-mark";
import { accent as houseGold, opacity, radius, size } from "../theme";
import { AccentPreview, useAccent, useUi } from "../ui/provider";
import { previewAccent } from "./picked-accent";

/**
 * The chapter house on the phone (#8609): web's
 * `apps/web/frapp/onboarding/house.tsx`, painted from the same drawing
 * (`drawHouse` in `@repo/validation`), so the two apps show one house.
 *
 * Its motion is opacity only and runs on the UI thread. Reduce Motion shows
 * the still house, and nothing waits on the motion.
 */
export function House({
  counts = null,
  state,
  chapter,
  width = HOUSE_SIZE.width,
  height = Infinity,
}: {
  /** Who is home (`houseCountsFrom`); none draws the house dark. */
  counts?: HouseCounts | null;
  state: HouseState;
  /** The chapter whose mark stands over the door. */
  chapter?: {
    name: string | null;
    branding?: Record<string, unknown> | null;
    logoUrl?: string | null;
    /**
     * Its colour, on a screen that isn't dressed in it (an invite, a bid, a
     * colour being picked); null when it has none, for Frapp's gold.
     */
    accent?: string | null;
  } | null;
  width?: number;
  /**
   * The most height it may take: drawn smaller than `width` asks when the
   * space left on a screen is short, so the screen never has to scroll.
   */
  height?: number;
}) {
  const drawing = useHouseDrawing(state, counts);
  // Reanimated's answer is there on the first frame; the provider's arrives
  // a moment later. Either one asks for the still house.
  const systemReduce = useReducedMotion();
  const still = useUi().reduceMotion || systemReduce;
  const base = useAccent();
  const seed = chapter?.accent;
  const accent = useMemo(
    () => (seed === undefined ? base : previewAccent(seed ?? "", houseGold)),
    [seed, base],
  );
  // A screen beneath this one may draw a house too, and a phone looks a
  // gradient up by its id.
  const scope = useId();

  const scale = Math.min(width / HOUSE_SIZE.width, height / HOUSE_SIZE.height);
  const drawn = {
    width: HOUSE_SIZE.width * scale,
    height: HOUSE_SIZE.height * scale,
  };
  const greyed = state === "greyed";
  const paint = (value: HousePaint | undefined) =>
    value === undefined
      ? "none"
      : value === "accent"
        ? accent.primary
        : typeof value === "string"
          ? value
          : `url(#${scope}${value.gradient})`;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={houseLabel(state, counts)}
      testID={`house-${state}`}
      style={drawn}
    >
      <Svg
        {...drawn}
        viewBox={`0 0 ${HOUSE_SIZE.width} ${HOUSE_SIZE.height}`}
        style={styles.drawing}
      >
        <Defs>
          {drawing.gradients.map((gradient) => (
            <Gradient
              key={gradient.id}
              id={`${scope}${gradient.id}`}
              gradient={gradient}
            />
          ))}
        </Defs>
        {drawing.layers.map(({ key, shapes, motion }) => {
          const paths = shapes.map((shape, index) => (
            <Path
              key={index}
              d={shape.d}
              fill={paint(shape.fill)}
              stroke={paint(shape.stroke)}
              strokeWidth={shape.strokeWidth}
              strokeLinejoin="round"
              opacity={shape.opacity}
            />
          ));
          return motion && !still ? (
            <Light key={`${key}-${motion.kind}-${motion.delay}`} {...motion}>
              {paths}
            </Light>
          ) : (
            <G key={key}>{paths}</G>
          );
        })}
      </Svg>
      {drawing.mark ? (
        <View
          style={[
            styles.mark,
            {
              left: MARK.x * scale,
              top: MARK.y * scale,
              transform: [{ scale: (MARK.width * scale) / size.faceLarge }],
            },
            greyed && styles.markGreyed,
          ]}
        >
          <AccentPreview accent={accent}>
            <ChapterMark
              name={chapter?.name ?? null}
              branding={chapter?.branding ?? null}
              logoUrl={chapter?.logoUrl ?? null}
              size="house"
              tone={greyed ? "neutral" : "accent"}
            />
          </AccentPreview>
        </View>
      ) : null}
    </View>
  );
}

const MARK = HOUSE_PLACES.mark;
const AnimatedG = Animated.createAnimatedComponent(G);

/** One layer coming on, from dark, by its own `motion`. */
function Light({
  kind,
  delay,
  children,
}: HouseMotion & { children: ReactNode }) {
  const light = useSharedValue(kind === "breathe" ? 1 : 0);
  useEffect(() => {
    const duration = HOUSE_TIMING[kind];
    light.set(withDelay(delay, comingOn(kind, duration)));
    return () => cancelAnimation(light);
  }, [light, kind, delay]);
  const animatedProps = useAnimatedProps(() => ({ opacity: light.get() }));
  return <AnimatedG animatedProps={animatedProps}>{children}</AnimatedG>;
}

function comingOn(kind: HouseMotion["kind"], duration: number): number {
  if (kind === "breathe")
    return withRepeat(
      withTiming(HOUSE_BREATH, {
        duration: duration / 2,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    );
  if (kind === "ring") return withTiming(1, { duration });
  const { at, opacity: levels } = HOUSE_FLICKER;
  return withSequence(
    ...levels.slice(1).map((level, index) =>
      withTiming(level, {
        duration: (at[index + 1]! - at[index]!) * duration,
        easing: Easing.linear,
      }),
    ),
  );
}

function Gradient({ id, gradient }: { id: string; gradient: HouseGradient }) {
  const stops = gradient.stops.map((stop) => (
    <Stop
      key={stop.at}
      offset={stop.at}
      stopColor={stop.color}
      stopOpacity={stop.opacity}
    />
  ));
  if (gradient.kind === "round")
    return (
      <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
        {stops}
      </RadialGradient>
    );
  const across = gradient.kind === "across";
  return (
    <LinearGradient
      id={id}
      x1="0"
      y1="0"
      x2={across ? "1" : "0"}
      y2={across ? "0" : "1"}
    >
      {stops}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  // The lights' glow reaches a little past the house.
  drawing: { overflow: "visible" },
  mark: {
    position: "absolute",
    transformOrigin: "top left",
    borderRadius: radius.full,
    overflow: "hidden",
  },
  markGreyed: { opacity: opacity.away },
});
