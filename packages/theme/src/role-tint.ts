import { applyAlpha } from "@repo/color";
import { color } from "./tokens";

/**
 * A role's colour as a surface (#3726 follow-up, Paul 2026-12-17: "make the
 * roles feel more special"): the band behind a member's face on their card
 * and the fill of their title's chip. Both are the role's own colour at a
 * share over the surface it sits on, flattened to an opaque hex, so a
 * chapter's custom hue paints the same way a palette one does on both apps.
 *
 * The role's colour itself stays text-safe (`roleColorOrNull` admits only a
 * colour that reads on every surface), and these shares are low enough that
 * it still reads on its own chip (`role-tint.spec.ts`).
 */
export const ROLE_TINT = {
  /** The band behind the face on a member's card. */
  band: 0.3,
  /** The title chip's fill, under the title in the role's colour. */
  chip: 0.14,
} as const;

/**
 * The band behind a member's face: their title's colour over the card, or
 * the held grey when the title has no colour (or they hold no office).
 */
export function roleBand(
  hue: string | null,
  surface: string = color.float,
): string {
  return hue ? applyAlpha(hue, ROLE_TINT.band, surface) : color.held;
}

/** The fill of a member's title chip: the role's colour over `surface`. */
export function roleChipFill(hue: string, surface: string): string {
  return applyAlpha(hue, ROLE_TINT.chip, surface);
}
