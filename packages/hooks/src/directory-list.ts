/**
 * The Directory's list rules (#6454, 3D1): which members a filter keeps, the
 * order a sort puts them in, and a row's one line. Legacy code sits behind
 * the cutover's fence, so the new tree's Directory (3D2, #7434) reads them
 * from here.
 *
 * Who calls what today: both legacy apps filter with `filterDirectoryMembers`
 * (web's Directory, the phone's Actives tab). Legacy web sorts with
 * `directorySortComparator`; the legacy phone keeps its own narrower sort
 * (Name, its order and the two "Most" standings, `spec/behavior/members.md`
 * "Sort (mobile)"), frozen until it is deleted at the cutover's Stage 5.
 * `directoryRowLine` is the new tree's row (R8Dir); the legacy rows keep
 * their own lines.
 *
 * The search is not here: it is `useMemberSearch` (`GET /v1/members/search`),
 * a server-side search over names, emails and custom fields that both apps
 * already share.
 *
 * The rows are read loosely (`DirectoryListMember`), so web's typed
 * `MemberProfile` and the phone's untyped rows of the same response both fit.
 */
import {
  matchesPhoneReachFilter,
  officeTitle,
  type PhoneReach,
  type PhoneReachFilter,
  type RankableRole,
  type TierPositions,
} from "@repo/validation";
import { matchesRoleFilter } from "./member-assignments";

/** A member's Status: onboarded, or still to finish signing up. */
export type DirectoryStatus = "active" | "pending";

/** The Directory's filters; `null` on each means any. */
export interface DirectoryFilter {
  /** A role id, or `NO_BASE_ROLE_FILTER` for members holding no base role. */
  roleId: string | null;
  graduationYear: number | null;
  pledgeClassId: string | null;
  status: DirectoryStatus | null;
  /** Whether Frapp's notifications reach the member's phone (officers only). */
  phoneReach: PhoneReachFilter | null;
  /**
   * The `user_id`s holding the picked major (#6317), or `null` while no major
   * is picked. A picked major whose members aren't known yet is an empty set,
   * which keeps nobody rather than everybody.
   */
  majorMemberIds: ReadonlySet<string> | null;
}

/** The fields of a `GET /v1/members` row the filters read. */
export type DirectoryListMember = {
  user_id?: unknown;
  role_ids?: unknown;
  graduation_year?: unknown;
  pledge_class_id?: unknown;
  has_completed_onboarding?: unknown;
};

export interface DirectoryFilterContext {
  /** The chapter's roles, for the No base role pick (#5802). */
  chapterRoles?: readonly { id: string; system_key?: string | null }[];
  /** A member's phone reach by `user_id`, for the Phone app filter. */
  reachOf?: (userId: string) => PhoneReach | undefined;
}

function userIdOf(member: DirectoryListMember): string | null {
  return typeof member.user_id === "string" && member.user_id
    ? member.user_id
    : null;
}

function roleIdsOf(member: DirectoryListMember): string[] {
  return Array.isArray(member.role_ids)
    ? member.role_ids.filter((id): id is string => typeof id === "string")
    : [];
}

/** Whether `member` passes every set filter. */
export function matchesDirectoryFilter(
  member: DirectoryListMember,
  filter: DirectoryFilter,
  { chapterRoles = [], reachOf }: DirectoryFilterContext = {},
): boolean {
  const userId = userIdOf(member);
  if (filter.majorMemberIds !== null) {
    if (!userId || !filter.majorMemberIds.has(userId)) return false;
  }
  if (filter.phoneReach !== null) {
    const reach = userId ? reachOf?.(userId) : undefined;
    if (!matchesPhoneReachFilter(reach, filter.phoneReach)) return false;
  }
  if (!matchesRoleFilter(chapterRoles, roleIdsOf(member), filter.roleId)) {
    return false;
  }
  if (
    filter.graduationYear !== null &&
    member.graduation_year !== filter.graduationYear
  ) {
    return false;
  }
  if (
    filter.pledgeClassId !== null &&
    member.pledge_class_id !== filter.pledgeClassId
  ) {
    return false;
  }
  if (filter.status !== null) {
    const onboarded = member.has_completed_onboarding === true;
    if (filter.status === "active" ? !onboarded : onboarded) return false;
  }
  return true;
}

/** The members that pass every set filter, in the order given. */
export function filterDirectoryMembers<M extends DirectoryListMember>(
  members: readonly M[],
  filter: DirectoryFilter,
  context: DirectoryFilterContext = {},
): M[] {
  return members.filter((member) =>
    matchesDirectoryFilter(member, filter, context),
  );
}

/**
 * Fraternal order: oldest class first, then each class's stored order, then
 * last name (`fraternalOrderComparator`, #6529). One direction
 * only, because the order is a ranking the chapter keeps, not a column.
 */
export const DIRECTORY_ORDER_SORT = "order:asc";

/**
 * A Directory row's one line (R8Dir): the member's highest-ranked office,
 * then their pledge class, joined by " · ", with a missing fact left out
 * rather than drawn as a placeholder. `null` when neither is known.
 *
 * The office is `officeTitle` (#7635): a role in one of the chapter's tiers,
 * never a tag outside them ("21+"), a role members pick themselves, the
 * Everyone role or the Actives base role. R8Dir's actives with no office read
 * only their class ("Spring 2025"), since every active holds Actives, while
 * New Member, in its tier, stays ("New Member · Fall 2026"), because it tells
 * a new member apart. Without `positions` only the President's wildcard
 * role counts as an office.
 */
export function directoryRowLine(input: {
  roles: readonly RankableRole[];
  roleIds: readonly string[];
  positions?: TierPositions;
  /** The member's class name, or `null` when they have none or it's unknown. */
  className: string | null;
}): string | null {
  const office = officeTitle(
    input.roles,
    input.roleIds,
    input.positions ?? new Map(),
  );
  const parts = [office, input.className].filter(
    (part): part is string => !!part,
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}
