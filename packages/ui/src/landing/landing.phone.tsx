import {
  composerCardLanded,
  markComposerCardLanded,
} from "@repo/chat-core/composer-card";
import { composerAnatomy, curve, motion, space } from "@repo/theme/phone";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useUi } from "../around/around.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { chapterLook } from "../look/phone";
import { landingLook } from "./landing.look";
import type { LandingAround, Lands } from "./landing.model";

const useLook = chapterLook(landingLook);

const SETTLE = Easing.bezier(...curve[motion.signature.curve]);
const OUT = Easing.bezier(...curve[motion.micro.curve]);
const BEAT = motion.signature.duration;
const LANDING = composerAnatomy.landing;

/**
 * How what waits in the message box arrives (#8187), a card or a GIF: up and
 * a little past, to rest, over the first half of the signature beat, with a
 * ring in the chapter's color that fades over the whole of it, and one light
 * tick. With reduced motion on it only fades in. Put `pop` on what pops and
 * `glow` on the {@link LandingRing} inside it.
 */
export function useLanding({
  card,
  popKey,
  onLand,
}: Lands & {
  /** Runs once as it lands: the words field takes the focus. */
  onLand?: () => void;
}) {
  const { reduceMotion } = useUi();
  const scale = useSharedValue(1);
  const shown = useSharedValue(1);
  const ring = useSharedValue(0);
  useEffect(() => {
    // Only its arrival pops and taps: a card already waiting shows as it is.
    if (composerCardLanded(card)) return;
    markComposerCardLanded(card);
    selectionHaptic();
    onLand?.();
    if (reduceMotion) {
      shown.set(0);
      shown.set(
        withTiming(1, {
          duration: motion.micro.duration,
          easing: OUT,
          reduceMotion: ReduceMotion.Never,
        }),
      );
      return;
    }
    const step = (to: number, share: number) =>
      withTiming(to, {
        duration: BEAT * share,
        easing: SETTLE,
        reduceMotion: ReduceMotion.Never,
      });
    scale.set(LANDING.from);
    shown.set(0);
    scale.set(
      withSequence(step(LANDING.past, LANDING.step), step(1, LANDING.step)),
    );
    shown.set(step(1, LANDING.step));
    ring.set(1);
    ring.set(step(0, 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `onLand` is the host's inline callback; the arrival is keyed to the card.
  }, [card, popKey, reduceMotion, scale, shown, ring]);
  const pop = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scale: scale.get() }],
  }));
  const glow = useAnimatedStyle(() => ({ opacity: ring.get() }));
  return { pop, glow };
}

/** The ring it lands with, just outside its edge. */
export function LandingRing({
  glow,
  around,
}: {
  glow: ReturnType<typeof useLanding>["glow"];
  around: LandingAround;
}) {
  const ring = useLook()("ring", { around });
  return (
    <Animated.View
      {...ring}
      pointerEvents="none"
      style={[ring.style, styles.ring, glow]}
    />
  );
}

const styles = StyleSheet.create({
  ring: {
    top: -space[0.5],
    bottom: -space[0.5],
    left: -space[0.5],
    right: -space[0.5],
  },
});
