import {
  ROLE_COLOR_PALETTE,
  roleColorOrNull,
  type RoleColorHex,
} from "@repo/validation";

/**
 * Which color an initials avatar wears when a member has no photo (#3860, Paul
 * approved 2026-11-10; `spec/ui/design-system/components.md` §7 and §11).
 *
 * Officers whose role colors their name get that same role color, so avatar
 * and name always match and both change when the role does. Everyone else gets
 * a stable hue from {@link MEMBER_HASH_HUES}, keyed on their user id, so the
 * same member wears the same color on every surface, device and app.
 *
 * This module says who gets which hue or slot, and holds no look: the fill
 * and the letters' color are each UI tree's own (#6515). Legacy paints a hue
 * with `@repo/theme/member-avatar-tint` ({@link memberAvatarPaintByHue}); the
 * new tree picks from its own `faceTint` tokens by the member's slot
 * ({@link memberAvatarPaintBySlot}). A tree hands its paint to the hooks
 * through `MemberAvatarPaintContext` (`./member-avatar-paint`).
 */

/**
 * The hashed hues, in this order: `ROLE_COLOR_PALETTE` minus Sand and Slate,
 * which read close to gray beside the neutral fallback. The order is part of
 * the hash contract: reordering it recolors every member, so the spec pins it.
 */
export const MEMBER_HASH_HUES: readonly RoleColorHex[] =
  ROLE_COLOR_PALETTE.filter(
    (swatch) => swatch.key !== "sand" && swatch.key !== "slate",
  ).map((swatch) => swatch.hex);

/**
 * 32-bit FNV-1a over the string's UTF-16 code units, as an unsigned integer.
 * User ids are ASCII UUIDs, so this equals FNV-1a over their UTF-8 bytes.
 */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * A member's stable slot in a set of `count` tints: FNV-1a of the lowercased
 * id, mod `count`. The new tree indexes its own face tints with it, so the
 * same member is the same color everywhere without a color leaving a tree.
 */
export function memberHashIndex(userId: string, count: number): number {
  return fnv1a32(userId.toLowerCase()) % count;
}

/** The stable hashed hue for a member: their slot among the eight hues. */
export function memberHashHue(userId: string): RoleColorHex {
  const hues = MEMBER_HASH_HUES;
  return hues[memberHashIndex(userId, hues.length)]!;
}

/**
 * The hue a member's initials avatar wears: the role color that paints their
 * name when there is one (pass `roleColorFor(userId)`, the same resolution the
 * name uses), otherwise their stable hashed hue.
 */
export function memberAvatarHue(
  userId: string,
  roleColor: string | null | undefined,
): string {
  return roleColorOrNull(roleColor) ?? memberHashHue(userId);
}

/** An initials avatar's paint: the circle's fill and the initials' color. */
export interface MemberAvatarTint {
  /** The circle's fill. */
  fill: string;
  /** The initials' color on it. */
  text: string;
}

/**
 * A UI tree's paint for a member with no photo: their id and the role color
 * that paints their name (`roleColorFor(userId)`), in; the tint, out.
 */
export type MemberAvatarPaint = (
  userId: string,
  roleColor: string | null | undefined,
) => MemberAvatarTint;

/**
 * A paint for a tree that tints by hue: resolves the member's hue
 * ({@link memberAvatarHue}) and hands it to the tree's own `tintOf`.
 */
export function memberAvatarPaintByHue(
  tintOf: (hue: string) => MemberAvatarTint,
): MemberAvatarPaint {
  return (userId, roleColor) => tintOf(memberAvatarHue(userId, roleColor));
}

/**
 * A paint for a tree that keeps a fixed set of tints: every member gets
 * their stable slot in it ({@link memberHashIndex}), whatever their role.
 * The new tree mounts its `faceTint` tokens through this.
 */
export function memberAvatarPaintBySlot(
  tints: readonly [MemberAvatarTint, ...MemberAvatarTint[]],
): MemberAvatarPaint {
  return (userId) => tints[memberHashIndex(userId, tints.length)]!;
}
