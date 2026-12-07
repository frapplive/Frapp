import { isEveryoneRole } from "./everyone-role";

/**
 * Which of a member's roles ranks highest, shared by the API and both apps so
 * every surface names the same title and draws the same order (Paul,
 * 2026-11-20: a member's title is their highest-ranked position, and the
 * member list runs from the top tier down, President first).
 *
 * A role ranks by, in turn:
 *
 * 1. Holding the wildcard `*` (the President's role), above everything,
 *    wherever it sits, as the API's rank rules have it
 *    (`apps/api/src/domain/utils/role-rank.ts`).
 * 2. Its tier's `position` (1 is highest). A role outside every tier, or
 *    naming a tier the chapter no longer has, ranks below every tier.
 * 3. Outside the tiers only, a system role (Alumni, the Everyone role) above
 *    one the chapter made or imported, whose `display_order` the chapter never
 *    set against the system roles'.
 * 4. Its own `display_order` inside the tier (the order the Roles page lists
 *    a tier's roles in).
 * 5. Its name, then its id, so two calls always agree.
 *
 * `display_order` alone is not a rank: roles imported from Discord or made
 * outside the tiers carried `0` (new roles go last since #4596; older rows
 * still can), which used to put a "First Floor" above the President and name
 * it as the member's title.
 */

/** The fields a role is ranked by. */
export interface RankableRole {
  id: string;
  name: string;
  display_order: number;
  tier_id?: string | null;
  permissions?: readonly string[] | null;
  is_system?: boolean;
  system_key?: string | null;
}

/** A tier's position by id, from the chapter's tiers. */
export type TierPositions = ReadonlyMap<string, number>;

export function tierPositionsOf(
  tiers: readonly { id: string; position: number }[],
): TierPositions {
  return new Map(tiers.map((tier) => [tier.id, tier.position]));
}

/** A role's tier position, `Infinity` outside the tiers; the wildcard ranks above all. */
function tierRankOf(role: RankableRole, positions: TierPositions): number {
  if (role.permissions?.includes("*")) return Number.NEGATIVE_INFINITY;
  if (!role.tier_id) return Number.POSITIVE_INFINITY;
  return positions.get(role.tier_id) ?? Number.POSITIVE_INFINITY;
}

/** Negative when `a` ranks above `b`. */
export function compareRolesByRank(
  a: RankableRole,
  b: RankableRole,
  positions: TierPositions,
): number {
  // The Everyone role (#5802) is the floor every member holds, below every
  // other role, so it never names a member's title over a role of theirs.
  const floorA = isEveryoneRole(a);
  if (floorA !== isEveryoneRole(b)) return floorA ? 1 : -1;
  const tierA = tierRankOf(a, positions);
  const tierB = tierRankOf(b, positions);
  if (tierA !== tierB) return tierA < tierB ? -1 : 1;
  if (tierA === Number.POSITIVE_INFINITY && !a.is_system !== !b.is_system) {
    return a.is_system ? -1 : 1;
  }
  if (a.display_order !== b.display_order) {
    return a.display_order - b.display_order;
  }
  const byName = a.name.localeCompare(b.name);
  if (byName !== 0) return byName;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The chapter's roles, highest first. */
export function sortRolesByRank<T extends RankableRole>(
  roles: readonly T[],
  positions: TierPositions,
): T[] {
  return [...roles].sort((a, b) => compareRolesByRank(a, b, positions));
}

/** The highest-ranked of `roles`, or `null` when there are none. */
export function highestRankedRole<T extends RankableRole>(
  roles: readonly T[],
  positions: TierPositions,
): T | null {
  let best: T | null = null;
  for (const role of roles) {
    if (!best || compareRolesByRank(role, best, positions) < 0) best = role;
  }
  return best;
}

/**
 * A role as a member's title: its name, or `null` for the Everyone role,
 * which every member holds and no surface names, and for no role at all.
 */
export function roleTitle(role: RankableRole | null): string | null {
  return role && !isEveryoneRole(role) ? role.name : null;
}

/**
 * The chapter's roles a member holds: `roles` narrowed to the member's
 * `role_ids`. `role_ids` is not foreign-keyed and may hold an uppercase id,
 * so ids are matched case-insensitively, as the API's per-member reads do
 * (`RbacService.getChapterMemberAccess`). The one matcher the title and the
 * name color share, so the two can't pick from different sets.
 */
export function heldRoles<T extends { id: string }>(
  roles: readonly T[],
  roleIds: readonly string[],
): T[] {
  if (roleIds.length === 0) return [];
  const held = new Set(roleIds.map((id) => id.toLowerCase()));
  return roles.filter((role) => held.has(role.id.toLowerCase()));
}

/**
 * The title a member wears: the name of the highest-ranked role they hold
 * ({@link highestRankedRole} of {@link heldRoles}), or `null` when that is
 * the Everyone role or they hold none. `roles` is the chapter's roles and
 * `roleIds` the member's `role_ids`. Without `positions` every role counts
 * as outside the tiers.
 */
export function topRoleTitle(
  roles: readonly RankableRole[],
  roleIds: readonly string[],
  positions: TierPositions = new Map(),
): string | null {
  return roleTitle(highestRankedRole(heldRoles(roles, roleIds), positions));
}

/** The fields that decide which list a role is ordered in. */
export interface ListedRole {
  tier_id?: string | null;
  self_assignable?: boolean | null;
}

/**
 * The list a role is ordered in on Roles (#6029, #4596): its tier, or, when
 * it has none or names a tier the chapter doesn't have, outside the tiers,
 * where the roles members pick themselves (Non-chapter business) are a list
 * of their own. `display_order` orders roles only inside one list, which Move
 * up and Move down (`planRoleStep` in `@repo/hooks/role-step`) and
 * `PUT /v1/roles/order` both keep to. The Everyone role is in no list; callers
 * leave it out (`isEveryoneRole`).
 */
export function roleListKey(
  role: ListedRole,
  tierIds: ReadonlySet<string>,
): string {
  if (role.tier_id && tierIds.has(role.tier_id)) return `tier:${role.tier_id}`;
  return role.self_assignable ? "pickable" : "outside";
}

/**
 * The roles in list `key` (`roleListKey`), leaving out the Everyone role, in
 * the order given. The one definition the apps plan a move from and the API
 * checks a reorder against, so the two can't disagree on a list's members.
 */
export function rolesInList<T extends ListedRole>(
  roles: readonly T[],
  tierIds: ReadonlySet<string>,
  key: string,
): T[] {
  return roles.filter(
    (role) => !isEveryoneRole(role) && roleListKey(role, tierIds) === key,
  );
}

/**
 * A new role's `display_order`: one past the chapter's highest, so it goes
 * last in whichever list it joins (#4596), never first at `0`.
 */
export function nextRoleDisplayOrder(
  roles: readonly { display_order: number }[],
): number {
  return Math.max(0, ...roles.map((role) => role.display_order)) + 1;
}

/**
 * Whether `seenIds`, a list as a caller saw it, top first, is still how the
 * list stands: the same roles, in an order its current `display_order`s
 * allow (ties may sit either way). `PUT /v1/roles/order` refuses a move
 * planned from a list that fails this, so a stale page can't undo a newer
 * move (#4596).
 */
export function listStillReads(
  current: readonly { id: string; display_order: number }[],
  seenIds: readonly string[],
): boolean {
  const byId = new Map(current.map((role) => [role.id, role]));
  if (
    seenIds.length !== current.length ||
    new Set(seenIds).size !== current.length
  ) {
    return false;
  }
  let previous = Number.NEGATIVE_INFINITY;
  for (const id of seenIds) {
    const role = byId.get(id);
    if (!role || role.display_order < previous) return false;
    previous = role.display_order;
  }
  return true;
}

/** One `display_order` write: the role's id and its new order. */
export type RoleOrderWrite = { id: string; display_order: number };

/**
 * The writes that put one list's roles in `orderedIds`' order (#4596), shared
 * by Move up and Move down on both apps and `PUT /v1/roles/order`, so the
 * apps offer a move only when the API will make exactly these writes.
 * `current` is the list as it stands, in any order; `orderedIds` names each
 * of its roles once.
 *
 * - While the list's orders all differ, the new order takes the same numbers,
 *   smallest first, so only the roles that moved are written: a swap writes
 *   two.
 * - Two roles added at once can share an order, and handing the numbers
 *   round would leave them tied, so with any tie the list is numbered afresh
 *   from its lowest order, and only the roles whose order changes are
 *   written.
 */
export function roleOrderWrites(
  current: readonly { id: string; display_order: number }[],
  orderedIds: readonly string[],
): RoleOrderWrite[] {
  const byId = new Map(current.map((role) => [role.id, role]));
  const orders = current
    .map((role) => role.display_order)
    .sort((a, b) => a - b);
  const distinct = orders.every(
    (order, index) => index === 0 || order > orders[index - 1]!,
  );
  const start = orders[0] ?? 0;
  const writes: RoleOrderWrite[] = [];
  orderedIds.forEach((id, index) => {
    const role = byId.get(id);
    if (!role) return;
    const next = distinct ? orders[index]! : start + index;
    if (role.display_order !== next) {
      writes.push({ id, display_order: next });
    }
  });
  return writes;
}
