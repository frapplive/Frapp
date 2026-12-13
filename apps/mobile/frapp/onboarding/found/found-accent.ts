import { normalizeHex, parseHex, pickAccessibleColor } from "@repo/color";
import type { ChapterAccentRoles } from "@repo/hooks";
import { color } from "../../theme";

/**
 * The colour a founder is picking, as the roles the house's mark paints with
 * (`mf1`: tapping a colour repaints the chapter mark at once). The chapter
 * doesn't exist yet, so nothing has derived its palette: the mark's fill is
 * the picked colour, and its letters whichever of the ground or the text
 * reads on it. The other roles stay as `base` has them. A colour that isn't
 * one leaves `base` as it is.
 */
export function previewAccent(
  seed: string,
  base: ChapterAccentRoles,
): ChapterAccentRoles {
  const hex = normalizeHex(seed);
  const rgb = hex ? parseHex(hex) : null;
  if (!hex || !rgb) return base;
  return {
    ...base,
    primary: hex,
    hover: hex,
    onPrimary:
      pickAccessibleColor([color.ground, color.text], rgb, { minimum: 3 }) ??
      color.ground,
  };
}
