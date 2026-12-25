import {
  ART_HEIGHT,
  ART_WIDTH,
  drawArt,
  EMPTY_ART,
  type DrawnArt,
  type DrawnShape,
  type EmptyArtName,
} from "@repo/theme/empty-art";
import { useEffect, useId, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { curve, emptyPiece, motion } from "@repo/theme/phone";
import { useUi } from "./provider";

const POP = Easing.bezier(...curve.pop);

/** The pictures whose piece has dropped in since the app was opened. */
const landed = new Set<EmptyArtName>();

/**
 * An empty place's picture (`EMPTY_ART`), `width` points wide. Its missing
 * piece drops in the first time it is seen, then holds still. The + in the
 * piece is drawn only with `plus`, for someone who can add it. Web's twin:
 * `apps/web/frapp/ui/empty-art.tsx`.
 *
 * The piece is a drawing of its own laid over the rest, so it moves as a view
 * does, off the JavaScript thread.
 */
export function EmptyArt({
  name,
  plus,
  width,
}: {
  name: EmptyArtName;
  plus: boolean;
  width: number;
}) {
  const id = useId();
  const { reduceMotion } = useUi();
  const still = reduceMotion || landed.has(name);
  const shown = useSharedValue(still ? 1 : 0);
  const art = EMPTY_ART[name];
  const drawn = useMemo(
    () => ({
      back: drawArt(art.back, `${id}back`, plus),
      piece: art.piece ? drawArt(art.piece, `${id}piece`, plus) : null,
      front: art.front ? drawArt(art.front, `${id}front`, plus) : null,
    }),
    [art, id, plus],
  );

  useEffect(() => {
    if (still) {
      shown.set(1);
      return;
    }
    landed.add(name);
    shown.set(
      withDelay(
        emptyPiece.wait,
        withTiming(1, { duration: motion.signature.duration, easing: POP }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `still` turns true as it lands, which must not cut the landing short.
  }, [name, reduceMotion, shown]);

  const drop = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.get()),
    transform: [
      { translateY: interpolate(shown.get(), [0, 1], [-emptyPiece.rise, 0]) },
      { scale: interpolate(shown.get(), [0, 1], [emptyPiece.from, 1]) },
    ],
  }));

  const [x, y] = art.piece ? art.middle : [0, 0];
  const middle = {
    transformOrigin: [
      `${(100 * x) / ART_WIDTH}%`,
      `${(100 * y) / ART_HEIGHT}%`,
      0,
    ],
  };
  return (
    <View
      style={{ width, height: (width * ART_HEIGHT) / ART_WIDTH }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Layer art={drawn.back} />
      {drawn.piece ? (
        <Animated.View style={[StyleSheet.absoluteFill, middle, drop]}>
          <Layer art={drawn.piece} />
        </Animated.View>
      ) : null}
      {drawn.front ? <Layer art={drawn.front} /> : null}
    </View>
  );
}

function Layer({ art }: { art: DrawnArt }) {
  return (
    <Svg
      viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}
      fill="none"
      style={StyleSheet.absoluteFill}
    >
      <Defs>
        {art.gradients.map((gradient) => {
          const stops = gradient.stops.map((stop, index) => (
            <Stop
              key={index}
              offset={String(index)}
              stopColor={stop.color}
              stopOpacity={stop.opacity}
            />
          ));
          return gradient.kind === "fade" ? (
            <LinearGradient
              key={gradient.id}
              id={gradient.id}
              x1="0"
              y1="0"
              x2={String(gradient.x2)}
              y2={String(gradient.y2)}
            >
              {stops}
            </LinearGradient>
          ) : (
            <RadialGradient key={gradient.id} id={gradient.id}>
              {stops}
            </RadialGradient>
          );
        })}
      </Defs>
      <Shapes shapes={art.shapes} />
    </Svg>
  );
}

const SHAPE = {
  path: Path,
  rect: Rect,
  circle: Circle,
  ellipse: Ellipse,
  g: G,
} as const;

function Shapes({ shapes }: { shapes: readonly DrawnShape[] }) {
  return shapes.map(({ shape, attributes, children }, index) => {
    const Shape = SHAPE[shape];
    return (
      <Shape key={index} {...attributes}>
        {children.length > 0 ? <Shapes shapes={children} /> : null}
      </Shape>
    );
  });
}
