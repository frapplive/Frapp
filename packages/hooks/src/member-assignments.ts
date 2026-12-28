import { needsBaseRole } from "@repo/validation";

/**
 * The Members Role filter's pick for members holding none of New Member,
 * Actives and Alumni (#5802), most often those who joined with Everyone
 * alone. Offered on web and the phone, beside "Any role", to whoever can
 * give roles.
 */
export const NO_BASE_ROLE_FILTER = "no-base-role" as const;

/**
 * Whether a member passes the Role filter: any role (`null`), a role they
 * hold, or {@link NO_BASE_ROLE_FILTER} when they hold no base role.
 */
export function matchesRoleFilter(
  roles: readonly { id: string; system_key?: string | null }[],
  heldRoleIds: readonly string[],
  roleFilter: string | null,
): boolean {
  if (roleFilter === null) return true;
  if (roleFilter === NO_BASE_ROLE_FILTER) {
    return needsBaseRole(roles, heldRoleIds);
  }
  return heldRoleIds.includes(roleFilter);
}

/**
 * How many chips a profile's Roles or About row shows before it folds the
 * rest behind "+N more" (Shawn, 2026-11-20, #5783: a member holding a
 * position, a floor, a tree and majors had a wall of chips). Discord's
 * profile lists every role; this keeps the top three, in rank order, and
 * opens the rest in place.
 */
export const CHIP_PREVIEW_COUNT = 3;

export type ChipCut<T> = {
  /** The chips to draw now. */
  shown: T[];
  /** How many the row folds away, 0 when it shows them all. */
  hidden: number;
  /**
   * The toggle after the chips: "+N more" while folded, "Show less" once
   * opened, or `null` when the row is short enough to need neither.
   */
  toggle: { label: string; expands: boolean } | null;
};

/**
 * The cut one Roles or About row makes, the same on web and phone. Chips
 * arrive in their order (highest rank first), so the first three
 * are the member's highest. A row that would fold away only one chip shows
 * it instead: "+1 more" takes about the room of the chip it hides.
 */
export function cutChips<T>(
  chips: readonly T[],
  expanded: boolean,
): ChipCut<T> {
  if (chips.length <= CHIP_PREVIEW_COUNT + 1) {
    return { shown: [...chips], hidden: 0, toggle: null };
  }
  if (expanded) {
    return {
      shown: [...chips],
      hidden: 0,
      toggle: { label: "Show less", expands: false },
    };
  }
  const hidden = chips.length - CHIP_PREVIEW_COUNT;
  return {
    shown: chips.slice(0, CHIP_PREVIEW_COUNT),
    hidden,
    toggle: { label: `+${hidden} more`, expands: true },
  };
}
