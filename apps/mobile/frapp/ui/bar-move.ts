import { useEffect } from "react";
import {
  Easing,
  ReduceMotion,
  type SharedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { curve, motion, size } from "@repo/theme/phone";
import { useUi } from "./provider";

/** The bar's own margin round a control in its first row. */
export const BAR_EDGE = (size.barRow - size.barControl) / 2;

/**
 * A value that follows `to` on the overlay kit's curve; Reduce Motion cuts to
 * it. `fromNothing` false: it is simply there when it was at 0.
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
