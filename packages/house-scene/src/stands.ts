import { clamp } from "./draw/maths";
import type { HouseFrame } from "./view";

/** The narrowest free space that is laid out as a computer's. */
export const WIDE = 600;
/** How far the dark that the words are read on reaches up over them, in points, at the least. */
export const DUSK = 26;
/** How tall the house stands from its flag to its lawn, in its own units. */
export const HOUSE_TALL = 229;

/** How big the house's own unit is on a phone, with this much width free. */
export const phoneUnit = (free: number): number => Math.min(free / 390, 1.15);

/** How much of the screen is free, from top to bottom, and not yet in the dark over the words. */
export const clearIn = (
  height: number,
  { top, bottom, left }: Pick<HouseFrame, "top" | "bottom" | "left">,
): number =>
  // On a computer the words are at the side.
  Math.max(80, height - bottom - top - (left > 0 ? 0 : DUSK));

/** How big the whole house is drawn in the free part of the screen. */
export const houseScale = (unit: number, clear: number): number =>
  clamp(clear / 262, 0.4 * unit, unit);

/**
 * Where the whole house stands over the words, seen from the street: how big,
 * at most `most`, and the line its flag reaches up to. The phone puts its
 * still picture of the house at the same place (`apps/mobile/frapp/house`).
 */
export function streetStands(
  unit: number,
  height: number,
  frame: Pick<HouseFrame, "top" | "bottom" | "left">,
  most = Infinity,
): { scale: number; top: number } {
  const clear = clearIn(height, frame);
  const scale = Math.min(1.13 * houseScale(unit, clear), most);
  const spare = Math.max(5, (clear - HOUSE_TALL * scale) * 0.55);
  return { scale, top: frame.top + spare };
}
