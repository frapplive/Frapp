import type { CSSProperties } from "react";
import type { HouseInput } from "@repo/validation/house-layout";
import {
  foundingMarkChapter,
  foundingMarkInk,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { accent, color } from "@repo/theme/tokens";

/**
 * The house before the chapter exists, standing (not the outline): no one
 * home yet, and the founder's own room kept by the door, its edge in the
 * colour they pick. Nobody is invited yet, so it has no dark rooms to show
 * (`M-Found` 2 draws a full house; the count stays honest, as
 * `FOUND_WORDS`' note asks).
 */
export const FOUNDER_SEAT_HOUSE: HouseInput = Object.freeze({
  classes: [],
  residents: [],
  invitedPending: 0,
  viewer: { seatClassId: null },
}) as HouseInput;

/**
 * The picked colour on the founder's screens, live as they pick it, before
 * the API runs it through the accent engine (the engine's generator is
 * server code, `@repo/chapter-theme`'s barrel). The mark's fill and the
 * seat's edge are the seed itself, and the mark's letters whichever of the
 * house's two inks reads better on it. Once the chapter exists its own
 * palette takes over (`useChapterAccent`).
 */
export function pickedAccentStyle(hex: string): CSSProperties | undefined {
  const on = foundingMarkInk(hex, { light: color.text, dark: accent.onPrimary });
  if (!on) return undefined;
  return {
    "--accent-primary": hex,
    "--accent-on-primary": on,
  } as CSSProperties;
}

/** The chapter as the house's gable draws it: its name, letters and logo. */
export function foundingMark(
  choice: FoundingChoice,
  logoUrl: string | null,
): {
  name: string;
  branding: Record<string, unknown>;
  logoUrl: string | null;
} {
  return { ...foundingMarkChapter(choice), logoUrl };
}
