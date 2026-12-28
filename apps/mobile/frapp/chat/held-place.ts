import { space } from "@repo/theme/phone";
import type { Box } from "@repo/ui/phone/popover";

/** The gap between a held message and what opens over and under it. */
export const HELD_GAP = space[2];

/** Room over and under a held message, whose own row ends where its words do. */
export const HELD_AIR = space[1.5];

/** How much of the room a held message keeps, at most, when its menu is long. */
const HELD_SHARE = 1 / 3;

export type HeldPlace = {
  /** Where what is left of the message to see starts, and how tall it is. */
  top: number;
  height: number;
  /** How far the conversation moves to put it there: up is negative. */
  shift: number;
};

/**
 * Where a held message is read while its menu is open under it (#9165): where
 * it was, unless its reactions over it or its menu under it would be off the
 * screen. Then the conversation moves just far enough, and goes back as the
 * menu closes. A message too tall for all three keeps in view as much as
 * fits, of the part that was being read, and never less than a third of the
 * room: a long menu scrolls before a short message is cut.
 */
export function heldPlace(
  message: Pick<Box, "y" | "height">,
  {
    over,
    menu,
    ceiling,
    seen,
    floor,
  }: {
    /** How tall what stands over it is, its gap included. */
    over: number;
    /** How tall its menu is. */
    menu: number;
    /** As high as what stands over it goes. */
    ceiling: number;
    /** As high as the message goes: under the conversation's own header. */
    seen: number;
    floor: number;
  },
): HeldPlace {
  const first = Math.max(ceiling + over, seen);
  const last = floor - menu - HELD_GAP;
  const room = Math.max(last - first, (floor - first) * HELD_SHARE);
  if (message.height <= room) {
    const top = Math.max(first, Math.min(message.y, last - message.height));
    return { top, height: message.height, shift: top - message.y };
  }
  const end = message.y + message.height;
  const shift = Math.min(first - message.y, Math.max(0, first + room - end));
  return { top: first, height: room, shift };
}
