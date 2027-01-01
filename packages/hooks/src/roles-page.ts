"use client";

import { useMemo, useState } from "react";
import {
  CHAPTER_GROUP_KINDS,
  CLASS_MENTION_COPY,
  everyoneKeepsPermission,
  EVERYONE_KEEPS_PERMISSION,
  groupPermissionsByModule,
  type ChapterGroupKind,
  type PermissionGroup,
} from "@repo/validation";
import { memberLabel } from "./display-names";
import {
  byDisplayOrder,
  mayGrant,
  permissionRows,
  type PermissionRow,
  type Reach,
  type TieredRole,
  type TierRow,
} from "./role-tiers";
import { planRoleStep, type RoleStep } from "./role-step";
import { useMembers, type MemberProfile } from "./use-members";
import { useReorderRoles } from "./use-roles";
import { useChapterRolesData } from "./use-who-can";

/*
 * Settings › Chapter › Roles and permissions in the new Frapp (3F5, #7447;
 * R15Settings "Roles and permissions", "A tier, opened", "A role, opened"):
 * the words both apps say and the pure readings both draw from, so web's
 * page (`apps/web/frapp/settings/roles-page.tsx`) and the phone's
 * (`apps/mobile/frapp/settings/roles-screen.tsx`) can't drift. The rank and
 * grant rules are `role-tiers.ts`'s; the writes are today's hooks.
 */

/** The page's words, in the board's. `tier` is the chapter's own word. */
export const ROLES_PAGE_WORDS = {
  title: "Roles and permissions",
  /** On a tier's heading, and what opens it: "23 permissions". */
  permissions: (count: number) =>
    count === 0
      ? "No permissions"
      : count === 1
        ? "1 permission"
        : `${count} permissions`,
  /** The line a role is typed on, and what it is read out as. */
  role: "Role",
  addRole: (place: string) => `Add a role to ${place}`,
  addTier: (tier: string) => `Add a ${tier}`,
  groups: "Groups",
  transferPresidency: "Transfer presidency",
  name: "Name",
  mention: "Can be @mentioned",
  everyoneMention: "Anyone can use @everyone and @here",
  rolesInTier: (tier: string) => `Roles in this ${tier}`,
  color: "Color",
  heldBy: "Held by",
  everyone: "Everyone",
  nonChapterBusiness: "Non-chapter business",
  noneYet: "None yet",
  /** Who holds a role, when the members couldn't be read. */
  unknown: "—",
  /** A role nobody holds, on its row. */
  nobody: "None",
  /** The fold under a long tier: "4 more". */
  more: (count: number) => `${count} more`,
  fewer: "Show fewer",
  sameAsTier: "Same as the tier",
  on: "On",
  off: "Off",
  /** Under a permission a role holds apart from its tier: the cue beside the colour. */
  setForRole: "Set for this role",
  lockedOwn: "Not in your role",
  /** The lock's hover word on the role that holds everything. */
  wildcardLocked: "Changes with Transfer presidency",
  /** The locks on what Frapp keeps as it is: the Everyone role's name. */
  builtIn: "Built-in role",
  /** The lock on a role's tier where the chapter has none. */
  noTiers: (tiers: string) => `No ${tiers} yet`,
  /** Why a role can't be Non-chapter business yet: the lock's word. */
  notPickable: {
    tier: (tiers: string) => `Outside the ${tiers} only`,
    permissions: "Only with no permissions",
    leavesOut: "Only when fully included",
  },
  moveUp: "Move up",
  moveDown: "Move down",
  /** A role row's ⋯: the tiers it can go to, beside it (web) or in a sheet (phone). */
  moveTo: "Move to",
  deleteRole: "Delete role",
  deleteTier: (tier: string) => `Delete ${tier}`,
  /** Why a tier with roles can't go yet, beside its Delete. */
  deleteTierHasRoles: "Move its roles out first",
  moreFor: (name: string) => `More for ${name}`,
  loadFailed: "Couldn't load roles",
  gone: (what: string) => `This ${what} was deleted`,
  goneLine: "Someone may have deleted it.",
  notYours: "Your role can't see roles.",
  offline: "You're offline. Reconnect to change roles.",
  saved: "Saved",
  saveFailed: (name: string) => `Couldn't update ${name}`,
  renameFailed: (name: string) => `Couldn't rename ${name}`,
  addRoleFailed: "Couldn't add the role",
  addTierFailed: (tier: string) => `Couldn't add the ${tier}`,
  deleteFailed: (name: string) => `Couldn't delete ${name}`,
  moveFailed: (name: string) => `Couldn't move ${name}`,
  deleted: (name: string) => `${name} was deleted`,
  groupsFailed: "Couldn't load groups",
  groupKinds: {
    pledge_class: "Classes",
    class_year: CLASS_MENTION_COPY.classYearsHeading,
    major: CLASS_MENTION_COPY.majorsHeading,
  } satisfies Record<ChapterGroupKind, string>,
  // Transfer presidency (spec/behavior/rbac.md § Presidency Transfer).
  currentPresident: "President now",
  newPresident: "New President",
  pickPresident: "Pick the new President",
  nobodyElse: "Nobody else is in the chapter yet.",
  presidentOnly: "Only the President can hand on the presidency.",
  membersFailed: "Couldn't load members",
  transferred: (name: string) => `${name} is now President`,
  transferFailed: "Couldn't transfer presidency",
} as const;

/** A role's value on its row: its one holder's name, how many, or None. */
export function roleHoldersValue(
  count: number | null,
  holders: readonly string[],
): string {
  if (count === null) return "";
  if (count === 0) return ROLES_PAGE_WORDS.nobody;
  if (count === 1 && holders[0]) return holders[0];
  return String(count);
}

/** Who holds each role, by name, A to Z. */
export function roleHolderNames(
  members: readonly Pick<
    MemberProfile,
    "user_id" | "display_name" | "role_ids"
  >[],
): Map<string, string[]> {
  const byRole = new Map<string, string[]>();
  for (const member of members) {
    const name = memberLabel(member.display_name, member.user_id);
    for (const roleId of member.role_ids ?? []) {
      if (!byRole.has(roleId)) byRole.set(roleId, []);
      byRole.get(roleId)!.push(name);
    }
  }
  for (const names of byRole.values()) names.sort((a, b) => a.localeCompare(b));
  return byRole;
}

/**
 * The page's groups, top to bottom: a group per tier with its roles in list
 * order, then the roles outside the tiers, then the ones members pick
 * themselves (Non-chapter business, #4958). A role naming a tier the list
 * doesn't have reads as outside, as the API ranks it.
 */
export function rolesOverview(
  roles: readonly TieredRole[],
  tiers: readonly TierRow[],
): {
  tiers: { tier: TierRow; roles: TieredRole[] }[];
  outside: TieredRole[];
  pickable: TieredRole[];
} {
  const tierIds = new Set(tiers.map((tier) => tier.id));
  const sorted = [...roles].sort(byDisplayOrder);
  const outsideAll = sorted.filter(
    (role) => !role.tier_id || !tierIds.has(role.tier_id),
  );
  return {
    tiers: tiers.map((tier) => ({
      tier,
      roles: sorted.filter((role) => role.tier_id === tier.id),
    })),
    outside: outsideAll.filter((role) => !role.self_assignable),
    pickable: outsideAll.filter((role) => role.self_assignable),
  };
}

/** A tier with more roles than this folds the rest under "N more" (the board). */
export const TIER_ROLES_SHOWN = 6;

/** A tier's roles, folded: a long tier's last row says how many more. */
export function foldTierRoles<T>(
  roles: readonly T[],
  open: boolean,
): { shown: readonly T[]; hidden: number } {
  if (open || roles.length <= TIER_ROLES_SHOWN) {
    return { shown: roles, hidden: 0 };
  }
  const shown = roles.slice(0, TIER_ROLES_SHOWN - 1);
  return { shown, hidden: roles.length - shown.length };
}

/** The switches a holder's page lists, one group per place in the app. */
export function permissionGroups(
  extra: readonly string[],
  isHidden: (permission: string) => boolean,
): PermissionGroup<PermissionRow>[] {
  return groupPermissionsByModule(permissionRows(extra, isHidden));
}

/**
 * Why one switch on a tier's or an outside role's page can't change, or
 * null when it can: switching on what the caller doesn't hold (#4071), or
 * switching off what the Everyone role keeps.
 */
export function switchLockedReason(
  reach: Reach,
  permission: string,
  on: boolean,
  role?: Pick<TieredRole, "system_key" | "name" | "permissions"> | null,
): string | null {
  if (on && role && everyoneKeepsPermission(role, permission)) {
    return EVERYONE_KEEPS_PERMISSION;
  }
  if (!on && !mayGrant(reach, permission)) return ROLES_PAGE_WORDS.lockedOwn;
  return null;
}

/** One override pick: On, Off, or the tier's answer (`null`). */
export type OverrideChoice = "tier" | "on" | "off";

/**
 * One permission row on a role in a tier: what the role ends up with,
 * whether it is set apart from its tier, and which of the three answers the
 * caller may pick (the API's rule, #4071: an override switched on, or any
 * pick that leaves the role holding something new, needs the caller to hold
 * it; Off is always allowed).
 */
export function overrideRow({
  tierPermissions,
  storedOverride,
  override,
  permission,
  canGive,
}: {
  tierPermissions: readonly string[];
  /** The override the server holds now, before any pick in flight. */
  storedOverride: boolean | undefined;
  /** The override on screen: the overlay's, or the stored one. */
  override: boolean | null;
  permission: string;
  canGive: boolean;
}): {
  tierHas: boolean;
  holds: boolean;
  setApart: boolean;
  choice: OverrideChoice;
  choices: OverrideChoice[];
} {
  const tierHas = tierPermissions.includes(permission);
  const holds = override ?? tierHas;
  const onRefused = !canGive && storedOverride !== true;
  const tierRefused = !canGive && tierHas && !holds;
  const choices: OverrideChoice[] = [];
  if (!tierRefused) choices.push("tier");
  if (!onRefused) choices.push("on");
  choices.push("off");
  return {
    tierHas,
    holds,
    setApart: override !== null,
    choice: override === null ? "tier" : override ? "on" : "off",
    choices,
  };
}

/** An override pick as the API takes it. */
export function overrideFromChoice(choice: OverrideChoice): boolean | null {
  return choice === "tier" ? null : choice === "on";
}

/**
 * The kinds Groups lists: class years and majors, which members set on
 * themselves and so have no page of their own (#6317).
 */
const GROUP_PAGE_KINDS = CHAPTER_GROUP_KINDS.filter(
  (kind) => kind !== "pledge_class",
);

/**
 * The chapter's groups with someone in them, by kind, in the board's order:
 * class years and majors; a kind nobody is in is left out.
 */
export function groupsByKind<
  G extends { kind: string; member_ids: readonly string[] },
>(
  groups: readonly G[] | null | undefined,
): { kind: ChapterGroupKind; heading: string; groups: G[] }[] {
  // A pledge class's @mention switch is on the class, under Members and
  // invites › Pledge class: one setting, one place.
  return GROUP_PAGE_KINDS.map((kind) => ({
    kind,
    heading: ROLES_PAGE_WORDS.groupKinds[kind],
    groups: (groups ?? []).filter(
      (group) => group.kind === kind && group.member_ids.length > 0,
    ),
  })).filter((list) => list.groups.length > 0);
}

/** How many groups the Groups row counts: the ones its page lists. */
export function groupsCount(
  groups:
    | readonly { kind: string; member_ids: readonly string[] }[]
    | null
    | undefined,
): number {
  return groupsByKind(groups).reduce(
    (sum, list) => sum + list.groups.length,
    0,
  );
}

/**
 * Who the presidency can go to: every other member, A to Z by name. The
 * API refuses the caller themselves.
 */
export function presidencyCandidates<
  M extends Pick<MemberProfile, "id" | "user_id" | "display_name">,
>(
  members: readonly M[] | null | undefined,
  viewerUserId: string | null | undefined,
): { member: M; name: string }[] {
  return (members ?? [])
    .filter((member) => member.id && member.user_id !== viewerUserId)
    .map((member) => ({
      member,
      name: memberLabel(member.display_name, member.user_id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Everything the page reads, on web and the phone: `useRolesDataFrom` over
 * the shared reads, the chapter's word for a tier from its member view, and
 * who holds each role by name.
 */
export function useRolesPageData() {
  // The same five reads as a feature page's Permissions (3F7), plus who holds
  // each role; the members read is shared, so this adds no request.
  const data = useChapterRolesData();
  const membersQuery = useMembers();
  const holders = useMemo(
    () =>
      membersQuery.isSuccess
        ? roleHolderNames(membersQuery.data ?? [])
        : new Map<string, string[]>(),
    [membersQuery.data, membersQuery.isSuccess],
  );
  return { ...data, membersQuery, holders };
}

export type RolesPageData = ReturnType<typeof useRolesPageData>;

/**
 * Move a role one place up or down its own list (its tier, outside the
 * tiers, or Non-chapter business), from the role's ⋯: the list's new order
 * is `planRoleStep`, sent as one `PUT /v1/roles/order` with the order it was
 * planned from (#4596). A step is offered only when the caller reaches every
 * role it writes, and not while another is saving.
 */
export function useStepRole(
  roles: readonly TieredRole[],
  tiers: readonly { id: string }[],
  canWrite: (role: TieredRole) => boolean,
) {
  const reorderRoles = useReorderRoles();
  const [busy, setBusy] = useState(false);

  function plan(role: TieredRole, by: -1 | 1): RoleStep | null {
    return planRoleStep(roles, new Set(tiers.map((tier) => tier.id)), role, by);
  }

  function canStep(role: TieredRole, by: -1 | 1): boolean {
    if (busy) return false;
    const step = plan(role, by);
    if (!step) return false;
    const byId = new Map(roles.map((candidate) => [candidate.id, candidate]));
    return step.writes.every((write) => {
      const target = byId.get(write.id);
      return !!target && canWrite(target);
    });
  }

  async function step(role: TieredRole, by: -1 | 1): Promise<void> {
    const planned = canStep(role, by) ? plan(role, by) : null;
    if (!planned) return;
    setBusy(true);
    try {
      await reorderRoles.mutateAsync({
        roleIds: planned.roleIds,
        previousRoleIds: planned.previousRoleIds,
      });
    } finally {
      setBusy(false);
    }
  }

  return { canStep, step, pending: busy };
}
