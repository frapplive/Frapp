import { useSafeAreaInsets } from "react-native-safe-area-context";
import { size, space } from "@repo/theme/phone";

/**
 * How far what floats at the foot (the bar, a photo's own controls) sits
 * above the screen's edge: clear of the home indicator, and never closer
 * than the boards draw it.
 */
export function useFloatingBarBottom(): number {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, size.floatingBarFoot);
}

/** How tall the bar is with its row of places. */
export const BAR_TALL = size.barRow + size.barPlaces;

/**
 * The room a screen leaves at its foot so its last row clears the bar, which
 * is `tall`, with its places, on a tab's own screen.
 */
export function useFloatingBarRoom(tall = false): number {
  return useFloatingBarBottom() + (tall ? BAR_TALL : size.barRow) + space[4];
}
