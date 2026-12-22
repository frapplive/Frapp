import type { CSSProperties } from "react";
import { houseMarkInk } from "@repo/validation/house";

/**
 * A chapter's colour where its derived palette isn't known: the founder's, live
 * as they pick it, and an invite's or a bid's, whose reads carry the colour
 * alone (the engine's generator is server code, `@repo/chapter-theme`'s
 * barrel). The mark's fill, the door and your window are the seed itself, and
 * the mark's letters whichever of the two inks reads better on it
 * (`houseMarkInk`).
 */
export function pickedAccentStyle(hex: string): CSSProperties | undefined {
  const on = houseMarkInk(hex);
  if (!on) return undefined;
  return {
    "--accent-primary": hex,
    "--accent-on-primary": on,
  } as CSSProperties;
}
