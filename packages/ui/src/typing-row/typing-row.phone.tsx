import { color, radius, size, space, typingDots } from "@repo/theme/phone";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { phoneLook } from "../look/phone";
import { typingRowLook } from "./typing-row.look";
import { DOTS, type TypingRowProps } from "./typing-row.model";

const ui = phoneLook(typingRowLook);

/**
 * Who is typing, under the last message (Paul, 2026-12-18). It takes room only
 * while someone is; the row itself stays, empty, so a screen reader hears its
 * words change. Touches pass through it, to the messages.
 */
export function TypingRow({ line, faces, named = true }: TypingRowProps) {
  const [first, second] = faces;
  const row = ui("row");
  return (
    <View
      {...row}
      pointerEvents="none"
      style={[row.style, styles.row, line && styles.someone]}
      accessible={line !== null}
      accessibilityLabel={line?.spoken}
      accessibilityLiveRegion="polite"
    >
      {line && first ? (
        <>
          {second ? (
            <View style={styles.pair}>
              <View style={styles.back}>
                <Face {...first} size="small" />
              </View>
              <View style={styles.front}>
                <Face {...second} size="small" />
              </View>
            </View>
          ) : (
            <Face {...first} size="base" />
          )}
          <TypingDots />
          {named ? (
            <Text {...ui("words")} numberOfLines={1}>
              {line.parts.map(({ text, name }, at) =>
                name ? (
                  <Text key={at} {...ui("name")}>
                    {emojiText(text, "meta")}
                  </Text>
                ) : (
                  text
                ),
              )}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/**
 * Three dots, pulsing in turn; still and grey for someone who asked for less
 * motion.
 */
export function TypingDots() {
  return (
    <View
      {...ui("pill")}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {DOTS.map((wait) => (
        <Dot key={wait} wait={wait} />
      ))}
    </View>
  );
}

const { dim, bright, rise, loop, still } = typingDots;
/** Up for a quarter of the loop, down for one, then at rest. */
const QUARTER = loop / 4;
const turn = { duration: QUARTER, easing: Easing.inOut(Easing.ease) };

function Dot({ wait }: { wait: number }) {
  const reduce = useReducedMotion();
  const lit = useSharedValue<number>(still);
  useEffect(() => {
    cancelAnimation(lit);
    lit.set(reduce ? still : dim);
    if (!reduce) {
      lit.set(
        withDelay(
          wait,
          withRepeat(
            withSequence(
              withTiming(bright, turn),
              withTiming(dim, turn),
              withTiming(dim, { duration: QUARTER * 2 }),
            ),
            -1,
          ),
        ),
      );
    }
    return () => cancelAnimation(lit);
  }, [reduce, lit, wait]);
  const pulse = useAnimatedStyle(() => ({
    opacity: lit.get(),
    transform: [
      { translateY: -rise * Math.max(0, (lit.get() - dim) / (bright - dim)) },
    ],
  }));
  const dot = ui("dot");
  return <Animated.View {...dot} style={[dot.style, pulse]} />;
}

/** The message row's own frame: its edge, the face's column, then the words. */
const styles = StyleSheet.create({
  row: { gap: space[2.5], paddingHorizontal: size.screenInset },
  someone: { minHeight: size.faceMedium },
  // Two whole small faces in one's column, so they lean a little past it.
  pair: { width: size.face, height: size.faceMedium },
  back: { position: "absolute", top: 0, left: -space[0.5] },
  front: {
    position: "absolute",
    top: space[1.5],
    left: space[1.5],
    padding: space[0.5],
    borderRadius: radius.full,
    backgroundColor: color.ground,
  },
});
