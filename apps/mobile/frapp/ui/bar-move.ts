import { useEffect } from "react";
import {
  Easing,
  FadeIn,
  ReduceMotion,
  type SharedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { curve, motion, size } from "@repo/theme/phone";
import { useUi } from "@repo/ui/phone/around";

/** The bar's own margin round a control in its first row. */
export const BAR_EDGE = (size.barRow - size.barControl) / 2;

/**
 * A place or a size that follows `to` on the overlay kit's curve; Reduce Motion
 * cuts to it. `fromNothing` false: it is simply there when it was at 0.
 */
export function useMove(to: number, fromNothing = true): SharedValue<number> {
  const { reduceMotion } = useUi();
  const at = useSharedValue(to);
  useEffect(() => {
    at.set(
      reduceMotion || (!fromNothing && at.get() === 0)
        ? to
        : withTiming(to, {
            duration: motion.context.duration,
            easing: Easing.bezier(...curve.settle),
            reduceMotion: ReduceMotion.Never,
          }),
    );
  }, [at, to, reduceMotion, fromNothing]);
  return at;
}

/**
 * How much of something shows, 0 to 1. It fades along with what moves beside
 * it, and on its own, shorter, for someone who asked for less motion. `from`:
 * what it comes up at, when that isn't where it is going.
 */
export function useFade(to: 0 | 1, from = to): SharedValue<number> {
  const { reduceMotion } = useUi();
  const at = useSharedValue<number>(from);
  useEffect(() => {
    at.set(
      withTiming(to, {
        duration: (reduceMotion ? motion.standard : motion.context).duration,
        easing: Easing.bezier(...curve.settle),
        reduceMotion: ReduceMotion.Never,
      }),
    );
  }, [at, to, reduceMotion]);
  return at;
}

/** What the bar holds giving way to something else: a fade for everyone. */
export const swapIn = FadeIn.duration(motion.standard.duration).reduceMotion(
  ReduceMotion.Never,
);
