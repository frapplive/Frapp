import { useMemo, useState } from "react";
import { useKeptView } from "./kept-view";
import { deleteTierConfirm } from "@repo/validation";
import { savedOrSaid } from "./saved-or-said";
import { byDisplayOrder, reachesTier, type TierRow } from "./role-tiers";
import {
  ROLES_PAGE_WORDS,
  switchLockedReason,
  type RolesPageData,
} from "./roles-page";
import {
  type PermissionSwitchesProps,
  type RolesFailed,
  type RolesMenuItem,
} from "./roles-view-model";
import {
  useDeleteRoleTier,
  useReorderRoleTiers,
  useUpdateRoleTier,
} from "./use-role-tiers";
import { lockedWordFor } from "./use-roles-data";
import { useTierPermissionToggle } from "./use-who-can";

/**
 * A tier, opened (R15Settings "A tier, opened"; `view=tier&item=<id>`), on
 * web (`TierView`, `apps/web/frapp/settings/roles-tier.tsx`) and the phone
 * (`TierScreen`, `apps/mobile/frapp/settings/roles-tier.tsx`): what can
 * change, the saves, the ⋯ and the switches. A switch changes every role in
 * the tier at once; a role set apart from its tier keeps that difference
 * (the API rewrites each role "with its own overrides applied"). Delete
 * waits until the tier is empty, as the API does.
 */
export function useTierView(
  data: RolesPageData,
  tier: TierRow,
  {
    isOffline,
    failed,
    onDeleted,
  }: {
    isOffline: boolean;
    failed: RolesFailed;
    /** The tier is gone: back to the list. */
    onDeleted: () => void;
  },
) {
  const { roles, tiers, reach, canManage, words } = data;
  const updateTier = useUpdateRoleTier();
  const reorderTiers = useReorderRoleTiers();
  const deleteTier = useDeleteRoleTier();
  const [rolesOpen, setRolesOpen] = useKeptView(
    `roles:tier:${tier.id}`,
    false,
  );
  const [confirming, setConfirming] = useState(false);
  const holdersList = useMemo(() => [tier], [tier]);
  const overlay = useTierPermissionToggle(holdersList, (holder, error) =>
    failed(ROLES_PAGE_WORDS.saveFailed(holder.name), error),
  );
  const tierRoles = roles
    .filter((role) => role.tier_id === tier.id)
    .sort(byDisplayOrder);
  const editable = canManage && reachesTier(reach, tier);
  const lockedReason = lockedWordFor({ canManage, reach }, editable);
  const held = overlay.permissionsOf(tier);
  const index = tiers.findIndex((candidate) => candidate.id === tier.id);
  const above = tiers[index - 1];
  const below = tiers[index + 1];

  const move = (by: -1 | 1) => {
    const ids = tiers.map((candidate) => candidate.id);
    const target = index + by;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorderTiers
      .mutateAsync(ids)
      .catch((error: unknown) =>
        failed(ROLES_PAGE_WORDS.moveFailed(tier.name), error),
      );
  };

  const remove = () => {
    setConfirming(false);
    deleteTier
      .mutateAsync(tier.id)
      .then(onDeleted, (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(tier.name), error),
      );
  };

  // Only what the viewer may do is listed (R4Menus); Delete waits, greyed
  // with its reason, while the tier still holds roles.
  const menu: RolesMenuItem[] = [];
  if (editable) {
    if (above && reachesTier(reach, above)) {
      menu.push({
        kind: "moveUp",
        label: ROLES_PAGE_WORDS.moveUp,
        disabled: isOffline || reorderTiers.isPending,
        onSelect: () => move(-1),
      });
    }
    if (below && reachesTier(reach, below)) {
      menu.push({
        kind: "moveDown",
        label: ROLES_PAGE_WORDS.moveDown,
        disabled: isOffline || reorderTiers.isPending,
        onSelect: () => move(1),
      });
    }
    menu.push("separator", {
      kind: "delete",
      label: ROLES_PAGE_WORDS.deleteTier(words.singular),
      track: "use-tier-view: delete tier",
      danger: true,
      detail:
        tierRoles.length > 0 ? ROLES_PAGE_WORDS.deleteTierHasRoles : undefined,
      disabled: isOffline || tierRoles.length > 0,
      onSelect: () => setConfirming(true),
    });
  }

  const switches: PermissionSwitchesProps = {
    holderName: tier.name,
    extra: held,
    isOn: (permission) => held.includes(permission),
    onToggle: (permission, on) => void overlay.toggle(tier, permission, on),
    lockedReason,
    rowLockedReason: (permission, on) =>
      switchLockedReason(reach, permission, on),
    pendingPermission:
      overlay.pending?.id === tier.id ? overlay.pending.permission : null,
    disabled: isOffline,
  };

  return {
    tierRoles,
    editable,
    lockedReason,
    menu,
    switches,
    rolesOpen,
    setRolesOpen,
    confirming,
    setConfirming,
    confirmWords: deleteTierConfirm(tier.name, words.singular),
    remove,
    /** A failed rename says "Couldn't rename X" in a toast. */
    rename: (name: string) =>
      savedOrSaid(
        () => updateTier.mutateAsync({ id: tier.id, body: { name } }),
        ROLES_PAGE_WORDS.renameFailed(tier.name),
      ),
    /** Can be @mentioned: holds while any save on the tier is in flight. */
    mentionDisabled: !editable || isOffline || updateTier.isPending,
    setMentionable: (on: boolean) =>
      void updateTier
        .mutateAsync({ id: tier.id, body: { mentionable: on } })
        .catch((error: unknown) =>
          failed(ROLES_PAGE_WORDS.saveFailed(tier.name), error),
        ),
  };
}
