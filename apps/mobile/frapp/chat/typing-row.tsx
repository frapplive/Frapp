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
  type SharedValue,
} from "react-native-reanimated";
import type { BlockState } from "@repo/chat-core/blocks";
import { useTypingRow, type TypingFace } from "@repo/hooks";
import {
  color,
  radius,
  size,
  space,
  text,
  typingDots,
} from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";

/**
 * Who is typing, under the conversation's last message: the channel's (in
 * its list's foot, so it scrolls with the messages) and a thread's (Paul's
 * pick, 2026-12-18). It reads as a message on its way: the typist's face in
 * the avatar column, two faces stacked there for more than one, three dots
 * pulsing in a pill where a message's words start, then their names
 * (`useTypingRow`). In a one-to-one
 * conversation the header already names them, so `named={false}` leaves the
 * words out; a screen reader still hears them.
 *
 * It takes room only while someone types, so the last message otherwise
 * rests just over the composer (Paul, 2026-12-22); the messages move up one
 * line for it as they do for a message, whose place it is holding. The view
 * itself stays, empty, so a screen reader hears the words change in it. It
 * takes no touches: they reach the messages.
 */
export function TypingRow({
  typingUsers,
  blockState,
  viewerId,
  named = true,
  onTypists,
}: {
  typingUsers: readonly string[];
  blockState: BlockState;
  viewerId: string | null;
  named?: boolean;
  /** Told who it draws; null in a thread, which checks nothing. */
  onTypists: Parameters<typeof useTypingRow>[3];
}) {
  const { line, faces } = useTypingRow(
    typingUsers,
    blockState,
    viewerId,
    onTypists,
  );
  const [first, second] = faces;
  const face = (typist: TypingFace, step: "base" | "small") => (
    <Face name={typist.name} src={typist.src} tint={typist.tint} size={step} />
  );
  return (
    <View
      pointerEvents="none"
      style={[styles.row, line !== null && styles.someone]}
      accessible={line !== null}
      accessibilityLabel={line?.spoken}
      accessibilityLiveRegion="polite"
      testID="typing-row"
    >
      {first ? (
        <>
          {second ? (
            <View style={styles.cluster} testID="typing-faces">
              <View style={styles.back}>{face(first, "small")}</View>
              <View style={styles.front}>{face(second, "small")}</View>
            </View>
          ) : (
            <View style={styles.lead} testID="typing-faces">
              {face(first, "base")}
            </View>
          )}
          <TypingDots />
          {named && line ? (
            <Text numberOfLines={1} style={styles.words} testID="typing-words">
              {line.parts.map((part, index) => (
                <Text key={index} style={part.name ? styles.name : null}>
                  {part.text}
                </Text>
              ))}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/**
 * The three dots, pulsing in turn (`typingDots`); held still at a steady
 * grey while the device asks for less motion.
 */
export function TypingDots() {
  const reduce = useReducedMotion();
  const one = useSharedValue<number>(typingDots.still);
  const two = useSharedValue<number>(typingDots.still);
  const three = useSharedValue<number>(typingDots.still);
  useEffect(() => {
    const dots = [one, two, three];
    for (const [index, dot] of dots.entries()) {
      cancelAnimation(dot);
      if (reduce) {
        dot.value = typingDots.still;
        continue;
      }
      // A quarter of the loop up, a quarter down, then a rest, so each dot
      // has its moment and the three read as a wave.
      const quarter = typingDots.loop / 4;
      const ease = Easing.inOut(Easing.ease);
      dot.value = typingDots.dim;
      dot.value = withDelay(
        index * typingDots.stagger,
        withRepeat(
          withSequence(
            withTiming(typingDots.bright, { duration: quarter, easing: ease }),
            withTiming(typingDots.dim, { duration: quarter, easing: ease }),
            withTiming(typingDots.dim, { duration: quarter * 2 }),
          ),
          -1,
        ),
      );
    }
    return () => dots.forEach((dot) => cancelAnimation(dot));
  }, [reduce, one, two, three]);
  return (
    <View
      style={styles.pill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Dot value={one} />
      <Dot value={two} />
      <Dot value={three} />
    </View>
  );
}

function Dot({ value }: { value: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const lit =
      (value.value - typingDots.dim) / (typingDots.bright - typingDots.dim);
    return {
      opacity: value.value,
      transform: [{ translateY: -typingDots.rise * Math.max(0, lit) }],
    };
  });
  return <Animated.View style={[styles.dot, style]} testID="typing-dot" />;
}

const styles = StyleSheet.create({
  // The message row's own frame: the screen's edge, the face's column, then
  // the gap to where the words start.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
  },
  someone: { minHeight: size.faceMedium },
  lead: { width: size.face, alignItems: "center" },
  // Two faces stacked in the face's column, the second over the first,
  // ringed in the ground so they read apart; it leans a little past the
  // column on both sides so each face can be a full small face.
  cluster: { width: size.face, height: size.faceMedium },
  back: { position: "absolute", top: 0, left: -space[0.5] },
  front: {
    position: "absolute",
    top: space[1.5],
    left: space[1.5],
    padding: space[0.5],
    borderRadius: radius.full,
    backgroundColor: color.ground,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    height: size.chip,
    paddingHorizontal: space[2.5],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  dot: {
    width: size.typingDot,
    height: size.typingDot,
    borderRadius: radius.full,
    backgroundColor: color.textMuted,
  },
  words: { ...text("meta"), color: CONVERSATION_QUIET_INK, flexShrink: 1 },
  name: { ...text("meta", "semibold"), color: color.text },
});
