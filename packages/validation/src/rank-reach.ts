/**
 * The rank rules (#4071): who reaches what among a chapter's roles and tiers.
 * The API enforces them (`apps/api/src/domain/utils/role-rank.ts`) and both
 * apps predict them (`@repo/hooks/role-tiers`) to disable a control that
 * would 403, so they live here once (#5881): a rule changed on one side only
 * would make the "+ Add" list offer a row the API refuses, or disable one it
 * would accept.
 *
 * A **rank** is a number where lower ranks higher, read from the chapter's
 * own tiers: a role's rank is its tier's `position`. A role outside the tiers
 * ranks below every tier ({@link OUTSIDE_TIERS_RANK}). A role carrying the
 * wildcard ranks above everything ({@link WILDCARD_RANK}) wherever it sits,
 * because `*` moves only through Transfer presidency. A member's rank is the
 * highest of their roles'.
 *
 * Nothing here reads a tier's name or assumes how many tiers a chapter has:
 * positions come from the chapter's rows, so a chapter that renames, adds or
 * reorders its tiers moves the ranks with them.
 *
 * Which of a member's roles names their title, and the order lists run in,
 * is `./role-rank`'s (`compareRolesByRank`), a finer order than this one.
 */

/** The rank of a role carrying `*`: above every tier. */
export const WILDCARD_RANK = 0;

/** The rank of a role outside the tiers, or of a member holding none. */
export const OUTSIDE_TIERS_RANK = Number.POSITIVE_INFINITY;

/**
 * The permission that lets a holder give and take roles at their own rank,
 * not only below it (Paul, 2026-11-20, #5725).
 */
export const ASSIGN_OWN_LEVEL_PERMISSION = "roles:assign_own_level";

/** The fields a role's rank is read from. */
export type RankedRole = {
  tier_id: string | null;
  permissions: readonly string[] | null;
};

/**
 * A role's rank. A `tier_id` that names no tier of the chapter (a stale read)
 * counts as outside the tiers, which only ever ranks a role lower.
 */
export function roleRank(
  role: RankedRole,
  positions: ReadonlyMap<string, number>,
): number {
  if (role.permissions?.includes("*")) return WILDCARD_RANK;
  if (role.tier_id === null) return OUTSIDE_TIERS_RANK;
  return positions.get(role.tier_id) ?? OUTSIDE_TIERS_RANK;
}

/** A holder's rank: the highest of their roles', or outside when they hold none. */
export function holderRank(
  roles: readonly RankedRole[],
  positions: ReadonlyMap<string, number>,
): number {
  let best = OUTSIDE_TIERS_RANK;
  for (const role of roles) best = Math.min(best, roleRank(role, positions));
  return best;
}

/**
 * Whether rank `a` is at or above rank `b`. Two holders outside the tiers are
 * level.
 */
export function ranksAtOrAbove(a: number, b: number): boolean {
  return a <= b;
}

/** Who is acting, as the rank rules read them. */
export type RankCaller = {
  /** Holds `*`: exempt from every rank rule, as the President is. */
  wildcard: boolean;
  /** Their own rank: the highest of their roles'. */
  rank: number;
  /** Holds {@link ASSIGN_OWN_LEVEL_PERMISSION}. */
  assignsOwnLevel: boolean;
};

/**
 * Whether the caller may edit, delete, assign or take away something at
 * `targetRank`: only what ranks strictly below them. Nobody edits a role or
 * tier ranked at or above their own, so a chair cannot edit the chairs' tier
 * or their own role, and an exec officer cannot edit the President's.
 */
export function reachesRank(
  caller: Pick<RankCaller, "wildcard" | "rank">,
  targetRank: number,
): boolean {
  return caller.wildcard || !ranksAtOrAbove(targetRank, caller.rank);
}

/**
 * Whether the caller may give or take away a role at `targetRank` on a member
 * at or below their own rank: what {@link reachesRank} allows, plus their own
 * rank when they hold `roles:assign_own_level` (#5725). A chapter turns that
 * on for its cabinet so one officer can make another Stewardship Chair. A
 * caller outside the tiers reaches nothing either way.
 */
export function assignsAtRank(caller: RankCaller, targetRank: number): boolean {
  if (reachesRank(caller, targetRank)) return true;
  return (
    caller.assignsOwnLevel &&
    Number.isFinite(caller.rank) &&
    targetRank === caller.rank
  );
}

/**
 * Whether the caller may give or take away a role at `roleRank` on another
 * member at `memberRank`: on a member below the caller or at their own rank,
 * {@link assignsAtRank} (a peer since #5843); on a member ranked above them,
 * the President included, only roles ranked strictly below the caller
 * ({@link reachesRank}), never their own rank even with
 * `roles:assign_own_level` (#5903). A caller outside the tiers reaches no
 * other member.
 */
export function assignsRoleOnMemberAtRank(
  caller: RankCaller,
  roleRankValue: number,
  memberRank: number,
): boolean {
  if (caller.wildcard) return true;
  if (!Number.isFinite(caller.rank)) return false;
  return ranksAtOrAbove(caller.rank, memberRank)
    ? assignsAtRank(caller, roleRankValue)
    : reachesRank(caller, roleRankValue);
}
