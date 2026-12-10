"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  useDeleteRoleTier,
  useReorderRoleTiers,
  useUpdateRoleTier,
} from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  roleHoldersValue,
  switchLockedReason,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { usePermissionOverlay } from "@repo/hooks/permission-overlay";
import {
  byDisplayOrder,
  reachesTier,
  type TierRow,
} from "@repo/hooks/role-tiers";
import { lockedReasonFor } from "@repo/hooks/use-roles-data";
import {
  CONTROL_WORDS,
  ROLE_TIER_NAME_MAX_LENGTH,
  deleteTierConfirm,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Switch } from "../ui/switch";
import { RowValue } from "./notifications-page";
import {
  ColorDot,
  GoneLine,
  LockedLine,
  PermissionSwitches,
  RolesLoadFailed,
  ViewHead,
  ViewSkeleton,
  failed,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * A tier, opened (R15Settings "A tier, opened"; `?view=tier&item=<id>`):
 * its name, Can be @mentioned, Roles in this tier, then one switch per
 * permission by place in the app. A switch changes every role in the tier
 * at once; a role set apart from its tier keeps that difference (the API
 * rewrites each role "with its own overrides applied"). Move up, Move down
 * and Delete sit in the ⋯; Delete waits until the tier is empty, as the API
 * does.
 *
 * Reads take `members:view` (`GET /v1/roles`, `GET /v1/role-tiers`); every
 * write here takes `roles:manage` and the rank rules, so a viewer without
 * them reads the page with nothing to change.
 *
 * The phone's screen is `TierScreen` in
 * `apps/mobile/frapp/settings/roles-tier.tsx`.
 */
export function TierView({
  data,
  tierId,
  onBack,
  onOpenRole,
}: {
  data: RolesPageData;
  tierId: string | undefined;
  onBack: () => void;
  onOpenRole: (roleId: string) => void;
}) {
  const { rolesQuery, tiersQuery, tiers, words } = data;
  const tier = tiers.find((candidate) => candidate.id === tierId) ?? null;
  const head = (title?: string, menu?: readonly MenuEntry[]) => (
    <ViewHead
      backTo={ROLES_PAGE_WORDS.title}
      onBack={onBack}
      title={title}
      menu={menu}
    />
  );
  if (rolesQuery.isPending || tiersQuery.isPending) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {head()}
        <ViewSkeleton />
      </div>
    );
  }
  if (!tiersQuery.data && (tiersQuery.isError || rolesQuery.isError)) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {head()}
        <RolesLoadFailed data={data} />
      </div>
    );
  }
  if (!tier) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {head()}
        <GoneLine
          what={words.singular}
          backTo={ROLES_PAGE_WORDS.title}
          onBack={onBack}
        />
      </div>
    );
  }
  return (
    <TierBody
      key={tier.id}
      data={data}
      tier={tier}
      onBack={onBack}
      onOpenRole={onOpenRole}
      head={head}
    />
  );
}

function TierBody({
  data,
  tier,
  onBack,
  onOpenRole,
  head,
}: {
  data: RolesPageData;
  tier: TierRow;
  onBack: () => void;
  onOpenRole: (roleId: string) => void;
  head: (title?: string, menu?: readonly MenuEntry[]) => React.ReactNode;
}) {
  const { roles, tiers, reach, canManage, words, memberCounts, holders, hues } =
    data;
  const { isOffline } = useNetwork();
  const updateTier = useUpdateRoleTier();
  const reorderTiers = useReorderRoleTiers();
  const deleteTier = useDeleteRoleTier();
  const [rolesOpen, setRolesOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const holdersList = useMemo(() => [tier], [tier]);
  const overlay = usePermissionOverlay(
    holdersList,
    (holder, next) =>
      updateTier.mutateAsync({ id: holder.id, body: { permissions: next } }),
    (holder, error) => failed(ROLES_PAGE_WORDS.saveFailed(holder.name), error),
  );
  const tierRoles = roles
    .filter((role) => role.tier_id === tier.id)
    .sort(byDisplayOrder);
  const editable = canManage && reachesTier(reach, tier);
  const lockedReason = lockedReasonFor(
    { canManage, reach },
    editable,
    words.singular,
  );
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
      .then(onBack, (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(tier.name), error),
      );
  };

  // Only what the viewer may do is listed (R4Menus); Delete waits, greyed
  // with its reason, while the tier still holds roles.
  const menu: MenuEntry[] = editable
    ? [
        ...(above && reachesTier(reach, above)
          ? [
              {
                label: ROLES_PAGE_WORDS.moveUp,
                icon: <ArrowUp />,
                disabled: isOffline || reorderTiers.isPending,
                onSelect: () => move(-1),
              },
            ]
          : []),
        ...(below && reachesTier(reach, below)
          ? [
              {
                label: ROLES_PAGE_WORDS.moveDown,
                icon: <ArrowDown />,
                disabled: isOffline || reorderTiers.isPending,
                onSelect: () => move(1),
              },
            ]
          : []),
        "separator",
        {
          label: ROLES_PAGE_WORDS.deleteTier(words.singular),
          icon: <Trash2 />,
          danger: true,
          detail:
            tierRoles.length > 0
              ? ROLES_PAGE_WORDS.deleteTierHasRoles
              : undefined,
          disabled: isOffline || tierRoles.length > 0,
          onSelect: () => setConfirming(true),
        },
      ]
    : [];
  const confirmWords = deleteTierConfirm(
    tier.name,
    words.singular,
    words.plural,
  );

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {head(tier.name, menu)}
      {lockedReason ? <LockedLine>{lockedReason}</LockedLine> : null}
      <SavedField
        label={ROLES_PAGE_WORDS.name}
        value={tier.name}
        maxLength={ROLE_TIER_NAME_MAX_LENGTH}
        required
        disabled={!editable || isOffline}
        onSave={(name) =>
          savedOrSaid(
            () => updateTier.mutateAsync({ id: tier.id, body: { name } }),
            ROLES_PAGE_WORDS.renameFailed(tier.name),
          )
        }
      />
      <Group>
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.mention}
          trailing={
            <Switch
              label={ROLES_PAGE_WORDS.mention}
              checked={tier.mentionable}
              disabled={!editable || isOffline || updateTier.isPending}
              onCheckedChange={(on) =>
                void updateTier
                  .mutateAsync({ id: tier.id, body: { mentionable: on } })
                  .catch((error: unknown) =>
                    failed(ROLES_PAGE_WORDS.saveFailed(tier.name), error),
                  )
              }
            />
          }
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.rolesInTier(words.singular)}
          onOpen={
            tierRoles.length > 0 ? () => setRolesOpen(!rolesOpen) : undefined
          }
          trailing={
            <>
              <RowValue>{tierRoles.length}</RowValue>
              {tierRoles.length > 0 ? (
                rolesOpen ? (
                  <ChevronDown
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                ) : (
                  <ChevronRight
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                )
              ) : null}
            </>
          }
        />
        {rolesOpen
          ? tierRoles.map((role) => (
              <Row
                key={role.id}
                size="compact"
                lead={<ColorDot hex={hues.get(role.id)} />}
                title={role.name}
                onOpen={() => onOpenRole(role.id)}
                trailing={
                  <RowValue>
                    {roleHoldersValue(
                      memberCounts ? (memberCounts.get(role.id) ?? 0) : null,
                      holders.get(role.id) ?? [],
                    )}
                  </RowValue>
                }
              />
            ))
          : null}
      </Group>
      <PermissionSwitches
        holderName={tier.name}
        extra={held}
        isOn={(permission) => held.includes(permission)}
        onToggle={(permission, on) => void overlay.toggle(tier, permission, on)}
        lockedReason={lockedReason}
        rowLockedReason={(permission, on) =>
          switchLockedReason(reach, permission, on)
        }
        pendingPermission={
          overlay.pending?.id === tier.id ? overlay.pending.permission : null
        }
        disabled={isOffline}
      />
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={confirmWords.title}
        line={confirmWords.body}
        actions={
          <>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="danger" onClick={remove}>
              {confirmWords.action}
            </Button>
          </>
        }
      />
    </div>
  );
}
