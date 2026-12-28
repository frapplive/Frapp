import { curve, motion } from "@repo/theme/phone";
import { useEffect } from "react";
import {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useUi } from "../around/around.phone";
import { phoneLook } from "../look/phone";
import { floatLook } from "./float.look";

const ui = phoneLook(floatLook);

/**
 * What a floating panel wears, with room round the rows in it unless what it
 * holds has its own. `casts` is off
 * over the dark round a thing held down (`Held`), where its shadow would fall
 * on the thing.
 */
export const floatPanel = ({
  casts = true,
  rows = true,
}: { casts?: boolean; rows?: boolean } = {}) =>
  ui("panel", {
    by: "touch",
    holds: rows ? "rows" : undefined,
    casts: casts ? "page" : undefined,
  });

/** How far under its size a menu or a bubble starts before it grows. */
const GROW_FROM = 0.92;

/**
 * How a menu or a bubble opens: once it is `ready` (placed, measured) it
 * grows out of the control it came from, with a small settle past its size
 * (`curve.pop`), fading in as it does. Its view sets `transformOrigin` to
 * the corner nearest the control. Reduce Motion fades it in place instead
 * (Paul, 2026-12-18).
 */
export function useGrow(ready: boolean) {
  const { reduceMotion } = useUi();
  const shown = useSharedValue(0);
  useEffect(() => {
    // Closed, or not placed yet: small and clear, ready to grow next time.
    if (!ready) {
      shown.set(0);
      return;
    }
    shown.set(
      withTiming(
        1,
        reduceMotion
          ? {
              duration: motion.micro.duration,
              reduceMotion: ReduceMotion.Never,
            }
          : {
              duration: motion.standard.duration,
              easing: Easing.bezier(...curve.pop),
              reduceMotion: ReduceMotion.Never,
            },
      ),
    );
  }, [ready, reduceMotion, shown]);
  return useAnimatedStyle(() => {
    const grown = shown.get();
    // The curve passes 1 on its way to rest; the fade never does.
    const opacity = Math.min(1, grown * 2);
    return reduceMotion
      ? { opacity }
      : {
          opacity,
          transform: [{ scale: GROW_FROM + (1 - GROW_FROM) * grown }],
        };
  });
}
