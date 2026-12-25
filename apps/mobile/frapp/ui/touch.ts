import type { Insets } from "react-native";
import { size } from "@repo/theme/phone";

/** How far past one drawn edge a touch has to answer for the span to be 44. */
const short = (drawn: number) =>
  Math.max(0, Math.ceil((size.touch - drawn) / 2));

/**
 * The `hitSlop` that brings a control drawn under the touch size
 * (`size.touch`, 44 points) up to it, without growing what is drawn: a small
 * button, a chip, a pill, a chevron, a line of words.
 *
 * Up and down always. Sideways only when asked, because most controls are
 * wider than 44 and a sideways reach takes presses meant for a neighbour:
 *
 * - `width`: the control is this narrow (a round X, a chevron), so it
 *   reaches 44 across as well;
 * - `sideways`: a floor for a control as wide as its words, which may be one
 *   short word ("All", "Done").
 *
 * The reach passes a parent drawn the control's own size (React Native
 * counts a child's `hitSlop` into its parent's overflow), and stops at an
 * ancestor that clips: `overflow: "hidden"`, or a scroll view's edge.
 */
export function touchReach(
  height: number,
  { width, sideways = 0 }: { width?: number; sideways?: number } = {},
): Required<Insets> {
  const upDown = short(height);
  const across = Math.max(width === undefined ? 0 : short(width), sideways);
  return { top: upDown, bottom: upDown, left: across, right: across };
}

/**
 * The reach of a control that is one small symbol and nothing else: the
 * chevron a title's door or a section's fold ends with.
 */
export const SMALL_SYMBOL_REACH = touchReach(size.iconSmall, {
  width: size.iconSmall,
});
