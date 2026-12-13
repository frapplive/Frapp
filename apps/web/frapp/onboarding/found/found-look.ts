import type { CSSProperties } from "react";
import { contrastRatio, parseHex } from "@repo/color";
import type { HouseInput } from "@repo/hooks/house-layout";
import {
  foundChapterBody,
  foundingChapterName,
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
  const rgb = parseHex(hex);
  if (!rgb) return undefined;
  const light = parseHex(color.text);
  const dark = parseHex(accent.onPrimary);
  const on =
    light && dark && contrastRatio(light, rgb) >= contrastRatio(dark, rgb)
      ? color.text
      : accent.onPrimary;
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
  return {
    name: choice.identity.name.trim() || foundingChapterName(choice.identity),
    // The body's branding: an organization that hides its letters keeps them
    // out of the mark here too.
    branding: foundChapterBody(choice).branding as Record<string, unknown>,
    logoUrl,
  };
}
