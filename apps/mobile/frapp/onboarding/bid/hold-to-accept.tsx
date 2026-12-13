import { useCallback, useEffect, useRef } from "react";
import {
  type AccessibilityActionEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { BID_WORDS } from "@repo/validation";
import { commitHaptic, pressHaptic } from "@/lib/haptics";
import { color, motion, radius, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { useAccent, useUi } from "../../ui/provider";
import { BID_LOCAL_WORDS } from "./bid-local-words";

/**
 * How long the press is held before it accepts (`M-Bid` 2: "fills in the
 * chapter colour over 1.3 seconds").
 * TODO(#6561): move to `timing.holdToAccept` in `@repo/theme/tokens`; the
 * phone builder may not edit packages, so the lint's ask waits for that.
 */
// eslint-disable-next-line no-restricted-syntax -- TODO(#6561): token pending in @repo/theme
export const HOLD_TO_ACCEPT_MS = 1300;

/**
 * Hold to accept (`M-Bid` 2; Cutover 4.3, #6561): a white bar that fills in
 * the chapter's colour while it is pressed and held, and accepts once it is
 * full. Letting go early empties it again, so a brush of the thumb never
 * says yes.
 *
 * The finish is timed on the JS side, not on the fill's own end: the fill
 * is only the picture, and a dropped frame can't swallow the yes.
 *
 * A screen reader's double tap, and a keyboard's Enter or Space through
 * Full Keyboard Access, reach it as the accessibility action `activate`,
 * which accepts at once: holding is a guard against a stray touch, not a
 * test. Under Reduce Motion it is a plain button that accepts on a press,
 * with no fill.
 */
export function HoldToAccept({
  onAccept,
  pending = false,
}: {
  onAccept: () => void;
  /** The yes is on its way: held, and nothing starts again. */
  pending?: boolean;
}) {
  const accent = useAccent();
  const systemReduce = useReducedMotion();
  const reduced = useUi().reduceMotion || systemReduce;
  const fill = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const accept = useCallback(() => {
    stop();
    commitHaptic();
    onAccept();
  }, [onAccept, stop]);

  const pressIn = useCallback(() => {
    if (pending) return;
    pressHaptic();
    cancelAnimation(fill);
    fill.set(
      withTiming(1, { duration: HOLD_TO_ACCEPT_MS, easing: Easing.linear }),
    );
    stop();
    timer.current = setTimeout(() => {
      timer.current = null;
      accept();
    }, HOLD_TO_ACCEPT_MS);
  }, [accept, fill, pending, stop]);

  const pressOut = useCallback(() => {
    if (!timer.current) return;
    // Let go early: it empties, and nothing is sent.
    stop();
    cancelAnimation(fill);
    fill.set(withTiming(0, { duration: motion.standard.duration }));
  }, [fill, stop]);

  // The fill and the rest share the bar: their flex grows are its shares.
  const filled = useAnimatedStyle(() => ({ flexGrow: fill.get() }));
  const rest = useAnimatedStyle(() => ({ flexGrow: 1 - fill.get() }));

  if (reduced) {
    return (
      <Button
        wide
        variant="main"
        label={BID_LOCAL_WORDS.accept}
        accessibilityLabel={BID_WORDS.holdToAccept}
        pending={pending}
        onPress={accept}
      />
    );
  }

  return (
    <Pressable
      testID="hold-to-accept"
      accessibilityRole="button"
      accessibilityLabel={BID_WORDS.holdToAccept}
      accessibilityHint={BID_LOCAL_WORDS.holdHint}
      accessibilityState={{ disabled: pending, busy: pending }}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={(event: AccessibilityActionEvent) => {
        if (event.nativeEvent.actionName === "activate" && !pending) accept();
      }}
      onPressIn={pressIn}
      onPressOut={pressOut}
      disabled={pending}
      style={[styles.bar, pending && styles.held]}
    >
      <View pointerEvents="none" style={styles.track}>
        <Animated.View
          style={[styles.share, { backgroundColor: accent.primary }, filled]}
        />
        <Animated.View style={[styles.share, rest]} />
      </View>
      <View pointerEvents="none" style={styles.words}>
        <Text style={styles.label} numberOfLines={1}>
          {BID_WORDS.holdToAccept}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignSelf: "stretch",
    height: size.controlLarge,
    borderRadius: radius.button,
    backgroundColor: color.mainButton,
    overflow: "hidden",
    justifyContent: "center",
  },
  held: { backgroundColor: color.mainButtonOff },
  track: { ...StyleSheet.absoluteFill, flexDirection: "row" },
  share: { flexBasis: 0 },
  words: { alignItems: "center", paddingHorizontal: space[5] },
  label: { ...text("body", "bold"), color: color.onMainButton },
});
