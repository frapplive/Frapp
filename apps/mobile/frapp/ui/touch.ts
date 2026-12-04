import type { Insets } from "react-native";
import { size } from "../theme";

/**
 * What a control's `hitSlop` adds so a touch lands across `size.touch` (44)
 * without growing what is drawn (review checklist P7.5). Give the drawn
 * height, and the width too when that is under 44 (a symbol): a wide pill
 * reaches only up and down, so it never takes a press meant for the chip
 * beside it.
 */
export function touchReach(height: number, width?: number): Insets {
  const up = Math.max(0, (size.touch - height) / 2);
  const side = width === undefined ? 0 : Math.max(0, (size.touch - width) / 2);
  return { top: up, bottom: up, left: side, right: side };
}
