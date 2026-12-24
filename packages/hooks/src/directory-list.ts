/**
 * The Directory's list rules (#6454, 3D1): which members a filter keeps, the
 * order view's sort value, and a row's one line. Both apps read them through
 * `useDirectory`.
 *
 * The search is not here: it is `useMemberSearch` (`GET /v1/members/search`),
 * a server-side search over names, emails and custom fields that both apps
 * already share.
 */
import {
  matchesPhoneReachFilter,
  officeTitle,
  type PhoneReach,
  type PhoneReachFilter,
  type RankableRole,
  type TierPositions,
} from "@repo/validation";
import { factKey } from "./fact-options";
import { matchesRoleFilter } from "./member-assignments";

/** A member's Status: onboarded, or still to finish signing up. */
export type DirectoryStatus = "active" | "pending";

/** The Directory's filters; `null` on each means any. */
export interface DirectoryFilter {
  /** A role id, or `NO_BASE_ROLE_FILTER` for members holding no base role. */
  roleId: string | null;
  /** The years they graduated between, both included; `null` leaves an end open. */
  graduationYears: { from: number | null; to: number | null };
  /** Where alumni are now and what they studied (#8922), as `factKey` reads it. */
  city: string | null;
  company: string | null;
  major: string | null;
  pledgeClassId: string | null;
  status: DirectoryStatus | null;
  /** Whether Frapp's notifications reach the member's phone (officers only). */
  phoneReach: PhoneReachFilter | null;
}

/** The fields of a `GET /v1/members` row the filters read. */
export type DirectoryListMember = {
  user_id?: unknown;
  role_ids?: unknown;
  graduation_year?: unknown;
  current_city?: unknown;
  current_company?: unknown;
  major?: unknown;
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
  if (filter.phoneReach !== null) {
    const reach = userId ? reachOf?.(userId) : undefined;
    if (!matchesPhoneReachFilter(reach, filter.phoneReach)) return false;
  }
  if (!matchesRoleFilter(chapterRoles, roleIdsOf(member), filter.roleId)) {
    return false;
  }
  const { from, to } = filter.graduationYears;
  if (from !== null || to !== null) {
    const year = member.graduation_year;
    if (typeof year !== "number") return false;
    if (from !== null && year < from) return false;
    if (to !== null && year > to) return false;
  }
  if (filter.city !== null && factKey(member.current_city) !== filter.city) {
    return false;
  }
  if (
    filter.company !== null &&
    factKey(member.current_company) !== filter.company
  ) {
    return false;
  }
  if (filter.major !== null && factKey(member.major) !== filter.major) {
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
