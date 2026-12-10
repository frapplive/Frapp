"use client";

import { useMemo } from "react";
import { memberViewVocabulary } from "@repo/org-archetypes";
import {
  everyoneKeepsPermission,
  EVERYONE_KEEPS_PERMISSION,
} from "@repo/validation";
import {
  modulePermissions,
  whoCanHolders,
  whoCanSummary,
} from "./module-settings";
import {
  usePermissionOverlay,
  type PermissionHolder,
} from "./permission-overlay";
import {
  byDisplayOrder,
  isWildcardRole,
  mayGrant,
  reachesRole,
  reachesTier,
  type TierRow,
  type TieredRole,
} from "./role-tiers";
import { useCurrentChapter } from "./use-chapters";
import { useMembers } from "./use-members";
import { useRoleTiers, useUpdateRoleTier } from "./use-role-tiers";
import { useRoles, useUpdateRole } from "./use-roles";
import { CANT_GIVE, useRolesDataFrom } from "./use-roles-data";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * The Roles pages' reads for the chapter the app has active, with the
 * chapter's own word for a tier from its member view (#4074). The phone's
 * Roles screens and the new Settings' Who can rows (3F7, #7449) read this,
 * so neither app makes the five reads its own way.
 */
export function useChapterRolesData() {
  return useRolesDataFrom({
    rolesQuery: useRoles(),
    tiersQuery: useRoleTiers(),
    membersQuery: useMembers(),
    permissionsQuery: useMyPermissions(),
    viewerUserId: useViewerUserId(),
    vocabulary: memberViewVocabulary(useCurrentChapter().data),
  });
}

/** How an app says a permission didn't change: its own toast or alert. */
export type PermissionToggleError = (
  holder: PermissionHolder,
  error: unknown,
) => void;

/**
 * Switch one permission on or off for a role, saved at once as the role's
 * whole list (`PATCH /v1/roles/:id`). The tier and role pages and a feature
 * page's Who can all write through this, so they write the same way; the
 * overlay keeps two quick flips from overwriting each other.
 */
export function useRolePermissionToggle(
  roles: readonly PermissionHolder[],
  onError: PermissionToggleError,
) {
  const updateRole = useUpdateRole();
  return usePermissionOverlay(
    roles,
    (role, next) =>
      updateRole.mutateAsync({ id: role.id, body: { permissions: next } }),
    onError,
  );
}

/**
 * One tier's permissions (`PATCH /v1/role-tiers/:id`): the API rewrites every
 * role in the tier, each with its own overrides kept.
 */
export function useTierPermissionToggle(
  tiers: readonly PermissionHolder[],
  onError: PermissionToggleError,
) {
  const updateTier = useUpdateRoleTier();
  return usePermissionOverlay(
    tiers,
    (tier, next) =>
      updateTier.mutateAsync({ id: tier.id, body: { permissions: next } }),
    onError,
  );
}

/** What a toggle failure says, in both apps' words. */
export function permissionToggleFailed(holder: { name: string }): string {
  return `Couldn't update ${holder.name}. The permission was not changed.`;
}

/** The words of Who can, on a feature page and a permission's own view. */
export const WHO_CAN_WORDS = {
  heading: "Who can",
  failed: "Couldn't load your chapter's roles.",
  loading: "Loading",
  rolesApart: "Roles set apart",
  addRole: "Add a role",
  findRole: "Find a role",
  takeAway: (name: string) => `Take it away from ${name}`,
  aboveYou: "At or above your rank, so your role can't change it.",
  cantChange: "Your role can't change these.",
} as const;

/** One Who can row on a feature page: a permission and who holds it. */
export type WhoCanRow = {
  permission: string;
  label: string;
  description: string;
  /** "Exec board, Officers and chairs", or "Loading" before the reads land. */
  value: string;
};

/** A tier on a permission's view: held or not, and why it can't change. */
export type WhoCanTier = {
  tier: TierRow;
  held: boolean;
  /** Why the viewer can't switch it, or null when they can. */
  reason: string | null;
  pending: boolean;
};

/** A role holding the permission apart from its tier. */
export type WhoCanRole = {
  role: TieredRole;
  hue: string | null;
  /** Everyone keeps it: the Member role's floor (#5728). */
  kept: boolean;
  removable: boolean;
  pending: boolean;
};

/**
 * Who can, for a feature page (3F7, #7449): each permission of a module with
 * who holds it, and one permission's view, its tiers as switches and the
 * roles set apart from their tier, with what the viewer may change under the
 * rank rules (#4071). Web's window and the phone's screen draw this one
 * model; each passes how it says a failed save.
 */
export function useWhoCan(onError: PermissionToggleError) {
  const data = useChapterRolesData();
  const editableRoles = useMemo(
    () =>
      data.roles.filter((role) => !isWildcardRole(role)).sort(byDisplayOrder),
    [data.roles],
  );
  const tierToggle = useTierPermissionToggle(data.tiers, onError);
  const roleToggle = useRolePermissionToggle(editableRoles, onError);
  const tierHas = (tier: TierRow, permission: string) =>
    tierToggle.permissionsOf(tier).includes(permission);
  const roleHas = (role: TieredRole, permission: string) =>
    roleToggle.permissionsOf(role).includes(permission);
  const holdersOf = (permission: string) =>
    whoCanHolders(permission, data.tiers, editableRoles, tierHas, roleHas);
  const loading = data.rolesQuery.isPending || data.tiersQuery.isPending;
  const failed =
    !loading && (data.rolesQuery.isError || data.tiersQuery.isError);

  /** A module's Who can rows, in the registry's order and words. */
  const rowsFor = (moduleKey: string): WhoCanRow[] =>
    modulePermissions(moduleKey).map((entry) => {
      const holders = holdersOf(entry.permission);
      return {
        permission: entry.permission,
        label: entry.label,
        description: entry.description,
        value: loading
          ? WHO_CAN_WORDS.loading
          : whoCanSummary([
              ...holders.tiers.map((tier) => tier.name),
              ...holders.roles.map((role) => role.name),
            ]),
      };
    });

  /**
   * One permission's view. Editing needs `roles:manage`; a tier or role at
   * or above the viewer's own, or granting what they don't hold, is held
   * with the reason the API would refuse it.
   */
  const viewOf = (permission: string) => {
    const canEdit = data.canManage;
    const canGrant = mayGrant(data.reach, permission);
    const holders = holdersOf(permission);
    const mayEditRole = (role: TieredRole) =>
      canEdit && reachesRole(data.reach, role, data.tiers);
    const tiers: WhoCanTier[] = data.tiers.map((tier) => {
      const held = tierHas(tier, permission);
      const reason = !canEdit
        ? null
        : !reachesTier(data.reach, tier)
          ? WHO_CAN_WORDS.aboveYou
          : !held && !canGrant
            ? CANT_GIVE
            : null;
      return {
        tier,
        held,
        reason,
        pending:
          tierToggle.pending?.id === tier.id &&
          tierToggle.pending.permission === permission,
      };
    });
    const rolesApart: WhoCanRole[] = holders.roles.map((role) => {
      const kept = everyoneKeepsPermission(role, permission);
      return {
        role,
        hue: data.hues.get(role.id) ?? null,
        kept,
        removable: mayEditRole(role) && !kept,
        pending:
          roleToggle.pending?.id === role.id &&
          roleToggle.pending.permission === permission,
      };
    });
    const addable = canGrant
      ? editableRoles.filter(
          (role) =>
            !holders.roles.some((held) => held.id === role.id) &&
            !roleHas(role, permission) &&
            mayEditRole(role),
        )
      : [];
    return {
      canEdit,
      tiers,
      rolesApart,
      addable,
      tierHeading: data.words.Plural,
      keptNote: EVERYONE_KEEPS_PERMISSION,
      setTier: (tier: TierRow, held: boolean) =>
        void tierToggle.toggle(tier, permission, held),
      takeAway: (role: TieredRole) =>
        void roleToggle.toggle(role, permission, true),
      add: (role: TieredRole) =>
        void roleToggle.toggle(role, permission, false),
    };
  };

  return {
    loading,
    failed,
    retry: () => {
      void data.rolesQuery.refetch();
      void data.tiersQuery.refetch();
    },
    hues: data.hues,
    rowsFor,
    viewOf,
  };
}

export type WhoCanView = ReturnType<ReturnType<typeof useWhoCan>["viewOf"]>;
