import { normalizeHex } from "@repo/color";
import type { ChapterAccentRoles } from "@repo/hooks";
import { houseMarkInk } from "@repo/validation/house";

/**
 * A chapter's colour as the roles its house paints with, where its derived
 * palette isn't known: the founder's, live as they pick it, and an invite's or
 * a bid's, whose reads carry the colour alone. The mark's fill, the door and
 * your window are the colour itself, and the mark's letters whichever of the
 * two inks contrasts more with it (`houseMarkInk`, web's rule too). The other
 * roles stay as `base` has them. A colour that isn't one leaves `base` as it
 * is.
 */
export function previewAccent(
  seed: string,
  base: ChapterAccentRoles,
): ChapterAccentRoles {
  const hex = normalizeHex(seed);
  const ink = hex ? houseMarkInk(hex) : null;
  if (!hex || !ink) return base;
  return { ...base, primary: hex, hover: hex, onPrimary: ink };
}
