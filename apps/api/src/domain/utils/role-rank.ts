/**
 * Rank among a chapter's roles and tiers (#4071), and the rules that use it.
 * What a rank is, and the reach rules both apps predict, are
 * `@repo/validation`'s (`rank-reach.ts`, #5881); this file adapts them to the
 * API's {@link ActorReach} and keeps the rules only the API enforces.
 */
import {
  assignsAtRank,
  assignsRoleOnMemberAtRank,
  type RankCaller,
  ranksAtOrAbove,
  reachesRank,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';

export {
  holderRank,
  OUTSIDE_TIERS_RANK,
  ranksAtOrAbove,
  roleRank,
  tierPositionsOf as tierPositions,
  WILDCARD_RANK,
} from '@repo/validation';

/**
 * Who is acting, for the rank rules: what they hold and how high they rank.
 * Built by `RbacService.getRankContext` from one read of the chapter's roles
 * and tiers.
 */
export interface ActorReach {
  /** The member's own id in the chapter, or `null` when they have no membership. */
  memberId: string | null;
  rank: number;
  permissions: ReadonlySet<string>;
  /**
   * Holds `*`: exempt from every rank rule, as the President is. Presidency
   * itself still moves only through Transfer presidency.
   */
  wildcard: boolean;
}

/**
 * Whether the actor may edit, delete, assign or take away something at
 * `targetRank`: only what ranks strictly below them. Nobody edits a role or
 * tier ranked at or above their own, so a chair cannot edit the chairs' tier
 * or their own role, and an exec officer cannot edit the President's.
 */
export function canReach(actor: ActorReach, targetRank: number): boolean {
  return reachesRank(actor, targetRank);
}

/** The shared rules' view of an actor. */
function rankCaller(actor: ActorReach): RankCaller {
  return {
    wildcard: actor.wildcard,
    rank: actor.rank,
    assignsOwnLevel: actor.permissions.has(
      SystemPermissions.ROLES_ASSIGN_OWN_LEVEL,
    ),
  };
}

/**
 * Whether the actor may give or take away a role at `targetRank` on a member
 * at or below their own rank (on a member ranked above them, it is
 * {@link canAssignRoleOnMemberAt}'s): what {@link canReach} allows, plus
 * their own rank when they hold `roles:assign_own_level` (Paul, 2026-11-20,
 * #5725). A chapter turns that on for its cabinet so one officer can make
 * another Stewardship Chair. A caller outside the tiers reaches nothing
 * either way.
 */
export function canAssignAt(actor: ActorReach, targetRank: number): boolean {
  return assignsAtRank(rankCaller(actor), targetRank);
}

/**
 * Whether the actor may give or take away a role at `roleRank` on another
 * member at `memberRank`. Each edit on a member keeps its own rule, so
 * widening one never widens another:
 *
 * - roles (this one): on a member below the caller or at their own rank,
 *   {@link canAssignAt} (a peer since #5843). On a member ranked above them,
 *   the President included, only roles ranked strictly below the caller
 *   ({@link canReach}), never their own rank even with
 *   `roles:assign_own_level` (Paul's option 3, relayed by Shawn, 2026-11-23,
 *   #5903), so an officer can put the President on a committee and never
 *   touch a role at or above their own. A base-role swap the save makes
 *   takes a role away, so it is checked here like any other;
 * - pledge class and order number: {@link canSetPledgeClassOf};
 * - name and graduation year: {@link canCorrectProfileAt};
 * - removal: {@link canReach}.
 *
 * A caller outside the tiers reaches no other member. The `*` role never
 * moves here at all: `MemberService.updateRoles` refuses it before this runs.
 */
export function canAssignRoleOnMemberAt(
  actor: ActorReach,
  roleRank: number,
  memberRank: number,
): boolean {
  return assignsRoleOnMemberAtRank(rankCaller(actor), roleRank, memberRank);
}

/**
 * Whether the actor may fix the name and graduation year of a member at
 * `memberRank` (`MemberService.correctProfile` and the profile read's
 * `viewer_can_edit_profile`): one ranked below them or at their own rank
 * (#5900), never above, so an officer cannot rename the President (#5903
 * kept this). A caller outside the tiers reaches no other member.
 */
export function canCorrectProfileAt(
  actor: ActorReach,
  memberRank: number,
): boolean {
  if (actor.wildcard) return true;
  return Number.isFinite(actor.rank) && ranksAtOrAbove(actor.rank, memberRank);
}

/**
 * Whether the actor may set another member's pledge class and order number
 * (`PledgeClassService`): any member, the President included (Paul's option
 * 3, relayed by Shawn, 2026-11-23, #5903), since those are chapter records
 * an officer keeps, not the member's standing. A caller outside the tiers
 * reaches no other member.
 */
export function canSetPledgeClassOf(actor: ActorReach): boolean {
  return actor.wildcard || Number.isFinite(actor.rank);
}

/**
 * The permissions in `granted` the actor does not hold. Nobody grants a
 * permission they do not hold; a wildcard holder holds them all.
 */
export function permissionsNotHeld(
  actor: ActorReach,
  granted: Iterable<string>,
): string[] {
  if (actor.wildcard) return [];
  return [...new Set(granted)]
    .filter((permission) => !actor.permissions.has(permission))
    .sort();
}

/**
 * A role's effective permissions: its tier's, plus overrides that are `true`,
 * minus overrides that are `false`; sorted and distinct. The same rule as the
 * database's `role_effective_permissions` (migration `20261111140000`), which
 * is what actually writes `roles.permissions`; this copy only predicts the
 * result so the rank rules can check it before the write.
 */
export function effectivePermissions(
  tierPermissions: readonly string[],
  overrides: Readonly<Record<string, boolean>>,
): string[] {
  const result = new Set(tierPermissions);
  for (const [permission, on] of Object.entries(overrides)) {
    if (on === true) result.add(permission);
  }
  for (const [permission, on] of Object.entries(overrides)) {
    if (on === false) result.delete(permission);
  }
  return [...result].sort();
}

/** What `after` holds that `before` does not, sorted. */
export function addedPermissions(
  before: readonly string[],
  after: readonly string[],
): string[] {
  const was = new Set(before);
  return [...new Set(after)].filter((p) => !was.has(p)).sort();
}
