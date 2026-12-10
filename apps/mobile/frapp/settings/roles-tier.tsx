import { useMemo, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  useDeleteRoleTier,
  useReorderRoleTiers,
  useUpdateRoleTier,
} from "@repo/hooks";
import { usePermissionOverlay } from "@repo/hooks/permission-overlay";
import {
  ROLES_PAGE_WORDS,
  roleHoldersValue,
  switchLockedReason,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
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
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import {
  ColorDot,
  Footnote,
  GoneLine,
  PermissionSwitches,
  RoleValueTrailing,
  RolesLoadFailed,
  RowValue,
  ScreenSkeleton,
  failed,
  rolesStyles,
  useOffline,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * A tier, opened, on the phone (3F5, #7447; `view=tier&item=<id>`): the
 * same rows in the same order and words as web's `TierView`
 * (`apps/web/frapp/settings/roles-tier.tsx`): Name, Can be @mentioned,
 * Roles in this tier, then a switch per permission by place in the app.
 * Move up, Move down and Delete sit in the header's ⋯.
 */
export function TierScreen({ tierId }: { tierId: string | undefined }) {
  const data = useRolesPageData();
  const { rolesQuery, tiersQuery, tiers, words } = data;
  const tier = tiers.find((candidate) => candidate.id === tierId) ?? null;
  const header = (title?: string, more?: readonly MenuEntry[]) => (
    <Header
      lead="back"
      backTo={ROLES_PAGE_WORDS.title}
      title={title ?? words.Singular}
      more={more}
    />
  );
  if (rolesQuery.isPending || tiersQuery.isPending) {
    return (
      <Screen header={header()}>
        <ScreenSkeleton />
      </Screen>
    );
  }
  if (!tiersQuery.data && (tiersQuery.isError || rolesQuery.isError)) {
    return (
      <Screen header={header()}>
        <RolesLoadFailed data={data} />
      </Screen>
    );
  }
  if (!tier) {
    return (
      <Screen header={header()}>
        <GoneLine what={words.singular} />
      </Screen>
    );
  }
  return <TierBody key={tier.id} data={data} tier={tier} header={header} />;
}

function TierBody({
  data,
  tier,
  header,
}: {
  data: RolesPageData;
  tier: TierRow;
  header: (title?: string, more?: readonly MenuEntry[]) => React.ReactNode;
}) {
  const { roles, tiers, reach, canManage, words, memberCounts, holders, hues } =
    data;
  const isOffline = useOffline();
  const router = useRouter();
  const open = useShellNav();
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
    deleteTier.mutateAsync(tier.id).then(
      () => router.back(),
      (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(tier.name), error),
    );
  };

  const more: MenuEntry[] = editable
    ? [
        ...(above && reachesTier(reach, above)
          ? [
              {
                label: ROLES_PAGE_WORDS.moveUp,
                icon: "pinToTop" as const,
                disabled: isOffline || reorderTiers.isPending,
                onSelect: () => move(-1),
              },
            ]
          : []),
        ...(below && reachesTier(reach, below)
          ? [
              {
                label: ROLES_PAGE_WORDS.moveDown,
                icon: "unpinFromTop" as const,
                disabled: isOffline || reorderTiers.isPending,
                onSelect: () => move(1),
              },
            ]
          : []),
        "separator",
        {
          label: ROLES_PAGE_WORDS.deleteTier(words.singular),
          icon: "delete",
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
    <Screen header={header(tier.name, more)}>
      <View style={rolesStyles.groups}>
        {lockedReason ? <Footnote>{lockedReason}</Footnote> : null}
        <SavedField
          label={ROLES_PAGE_WORDS.name}
          value={tier.name}
          required
          maxLength={ROLE_TIER_NAME_MAX_LENGTH}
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
                  <Symbol
                    name={rolesOpen ? "expand" : "open"}
                    size="small"
                    tint={color.textFaint}
                  />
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
                  onOpen={() =>
                    open(
                      settingsPageRoute(
                        { id: "roles" },
                        { view: "role", item: role.id },
                      ),
                    )
                  }
                  trailing={
                    <RoleValueTrailing
                      value={roleHoldersValue(
                        memberCounts ? (memberCounts.get(role.id) ?? 0) : null,
                        holders.get(role.id) ?? [],
                      )}
                    />
                  }
                />
              ))
            : null}
        </Group>
        <PermissionSwitches
          holderName={tier.name}
          extra={held}
          isOn={(permission) => held.includes(permission)}
          onToggle={(permission, on) =>
            void overlay.toggle(tier, permission, on)
          }
          lockedReason={lockedReason}
          rowLockedReason={(permission, on) =>
            switchLockedReason(reach, permission, on)
          }
          pendingPermission={
            overlay.pending?.id === tier.id ? overlay.pending.permission : null
          }
          disabled={isOffline}
        />
      </View>
      <Dialog
        open={confirming}
        title={confirmWords.title}
        line={confirmWords.body}
        onClose={() => setConfirming(false)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              size="base"
              onPress={() => setConfirming(false)}
            />
            <Button
              label={confirmWords.action}
              variant="danger"
              size="base"
              onPress={remove}
            />
          </>
        }
      />
    </Screen>
  );
}
