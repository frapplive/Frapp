import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useChapterRoleColors,
  useDeleteRole,
  useIsPermissionHidden,
  useUpdateRole,
} from "@repo/hooks";
import {
  useOverrideOverlay,
  usePermissionOverlay,
} from "@repo/hooks/permission-overlay";
import {
  ROLES_PAGE_WORDS,
  overrideFromChoice,
  overrideRow,
  permissionGroups,
  roleHoldersValue,
  switchLockedReason,
  useRolesPageData,
  useStepRole,
  type OverrideChoice,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  isWildcardRole,
  mayGrant,
  reachesOutside,
  reachesRole,
  reachesTier,
  type TieredRole,
  type TierRow,
} from "@repo/hooks/role-tiers";
import { lockedReasonFor } from "@repo/hooks/use-roles-data";
import {
  CONTROL_WORDS,
  ROLE_COLOR_SWATCHES,
  ROLE_NAME_MAX_LENGTH,
  SELF_ASSIGNABLE_REFUSAL_COPY,
  SELF_ASSIGNABLE_SWITCH_DESCRIPTION,
  deleteRoleConfirm,
  isActiveRole,
  isEveryoneRole,
  outsideTiersHeading,
  roleColorLabel,
  roleColorOrNull,
  selfAssignableRefusal,
} from "@repo/validation";
import { color, size, space } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import { MenuSheet, type MenuEntry } from "../ui/menu";
import { Picker, PickerPill } from "../ui/picker";
import { useAccent } from "../ui/provider";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import {
  ColorDot,
  Footnote,
  GoneLine,
  PermissionSwitches,
  RolesLoadFailed,
  RowValue,
  ScreenSkeleton,
  failed,
  rolesStyles,
  useOffline,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

const OUTSIDE = "outside";

/**
 * A role, opened, on the phone (3F5, #7447; `view=role&item=<id>`): the
 * same rows in the same order and words as web's `RoleView`
 * (`apps/web/frapp/settings/roles-role.tsx`): Name, then Tier, Color,
 * Members and Can be @mentioned, each saved the moment it changes, then
 * its permissions, each with On or Off and a sheet of three answers (the
 * same as the tier, On, Off). One set apart from its tier wears the
 * chapter's colour on its value and says "Set for this role".
 */
export function RoleScreen({ roleId }: { roleId: string | undefined }) {
  const data = useRolesPageData();
  const { rolesQuery, tiersQuery, roles } = data;
  const role = roles.find((candidate) => candidate.id === roleId) ?? null;
  const header = (
    <Header lead="back" backTo={ROLES_PAGE_WORDS.title} thing="role" />
  );
  if (rolesQuery.isPending || tiersQuery.isPending) {
    return (
      <Screen header={header}>
        <ScreenSkeleton />
      </Screen>
    );
  }
  if (!rolesQuery.data && (rolesQuery.isError || tiersQuery.isError)) {
    return (
      <Screen header={header}>
        <RolesLoadFailed data={data} />
      </Screen>
    );
  }
  if (!role) {
    return (
      <Screen header={header}>
        <GoneLine what="role" />
      </Screen>
    );
  }
  return <RoleBody key={role.id} data={data} role={role} />;
}

function RoleBody({ data, role }: { data: RolesPageData; role: TieredRole }) {
  const { roles, tiers, reach, canManage, words, memberCounts, holders } = data;
  const isOffline = useOffline();
  const router = useRouter();
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const [membersOpen, setMembersOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const stepper = useStepRole(
    roles,
    tiers,
    (target) =>
      canManage &&
      (isWildcardRole(target)
        ? reach.wildcard
        : reachesRole(reach, target, tiers)),
  );

  const tier = tiers.find((candidate) => candidate.id === role.tier_id) ?? null;
  const everyone = isEveryoneRole(role);
  const wildcard = isWildcardRole(role);
  const editable = canManage && reachesRole(reach, role, tiers);
  const lockedReason = wildcard
    ? ROLES_PAGE_WORDS.wildcardLocked
    : lockedReasonFor({ canManage, reach }, editable, "role");
  const writable = editable && !isOffline;

  const save = (body: Parameters<typeof updateRole.mutateAsync>[0]["body"]) =>
    updateRole.mutateAsync({ id: role.id, body }).catch((error: unknown) => {
      failed(ROLES_PAGE_WORDS.saveFailed(role.name), error);
      throw error;
    });
  const stepTo = (by: -1 | 1) =>
    void stepper
      .step(role, by)
      .catch((error: unknown) =>
        failed(ROLES_PAGE_WORDS.moveFailed(role.name), error),
      );
  const remove = () => {
    setConfirming(false);
    deleteRole.mutateAsync(role.id).then(
      () => router.back(),
      (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(role.name), error),
    );
  };

  const steps: MenuEntry[] = [
    ...(stepper.canStep(role, -1)
      ? [
          {
            label: ROLES_PAGE_WORDS.moveUp,
            icon: "pinToTop" as const,
            disabled: isOffline,
            onSelect: () => stepTo(-1),
          },
        ]
      : []),
    ...(stepper.canStep(role, 1)
      ? [
          {
            label: ROLES_PAGE_WORDS.moveDown,
            icon: "unpinFromTop" as const,
            disabled: isOffline,
            onSelect: () => stepTo(1),
          },
        ]
      : []),
  ];
  const removal: MenuEntry[] = role.is_system
    ? []
    : [
        {
          label: ROLES_PAGE_WORDS.deleteRole,
          icon: "delete",
          danger: true,
          disabled: isOffline || deleteRole.isPending,
          onSelect: () => setConfirming(true),
        },
      ];
  const more: MenuEntry[] =
    editable && !everyone
      ? [
          ...steps,
          ...(steps.length > 0 && removal.length > 0
            ? ["separator" as const]
            : []),
          ...removal,
        ]
      : [];

  const count = memberCounts ? (memberCounts.get(role.id) ?? 0) : null;
  const names = holders.get(role.id) ?? [];
  const confirmWords = deleteRoleConfirm(role.name);
  const pickRefusal = role.system_key
    ? null
    : selfAssignableRefusal({
        system_key: role.system_key,
        tier_id: tier?.id ?? null,
        permissions: role.permissions,
      });
  const mentionWords = everyone
    ? ROLES_PAGE_WORDS.everyoneMention
    : ROLES_PAGE_WORDS.mention;

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={ROLES_PAGE_WORDS.title}
          title={role.name}
          more={more}
        />
      }
    >
      <View style={rolesStyles.groups}>
        {everyone ? <Footnote>{ROLES_PAGE_WORDS.everyoneLine}</Footnote> : null}
        {lockedReason ? <Footnote>{lockedReason}</Footnote> : null}
        <SavedField
          label={ROLES_PAGE_WORDS.name}
          value={role.name}
          required
          maxLength={ROLE_NAME_MAX_LENGTH}
          disabled={!writable || everyone}
          onSave={(name) =>
            savedOrSaid(
              () => updateRole.mutateAsync({ id: role.id, body: { name } }),
              ROLES_PAGE_WORDS.saveFailed(role.name),
            )
          }
        />
        <Group>
          <Row
            size="compact"
            title={words.Singular}
            trailing={
              <TierPicker
                data={data}
                role={role}
                disabled={!writable || everyone || isActiveRole(role)}
                onPick={(tierId) =>
                  void save({ tier_id: tierId }).catch(() => {})
                }
              />
            }
          />
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.color}
            trailing={
              <ColorPicker
                value={roleColorOrNull(role.color)}
                disabled={!writable || updateRole.isPending}
                onPick={(next) => void save({ color: next }).catch(() => {})}
              />
            }
          />
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.members}
            onOpen={
              names.length > 0 ? () => setMembersOpen(!membersOpen) : undefined
            }
            trailing={
              <>
                <RowValue>{roleHoldersValue(count, names)}</RowValue>
                {names.length > 0 ? (
                  <Symbol
                    name={membersOpen ? "expand" : "open"}
                    size="small"
                    tint={color.textFaint}
                  />
                ) : null}
              </>
            }
          />
          {membersOpen
            ? names.map((name, index) => (
                <Row key={`${name}-${index}`} size="compact" title={name} />
              ))
            : null}
          <Row
            size="compact"
            title={mentionWords}
            trailing={
              <Switch
                label={mentionWords}
                checked={role.mentionable}
                disabled={!writable || updateRole.isPending}
                onCheckedChange={(on) =>
                  void save({ mentionable: on }).catch(() => {})
                }
              />
            }
          />
          {role.system_key ? null : (
            <Row
              size="compact"
              title={ROLES_PAGE_WORDS.nonChapterBusiness}
              meta={
                pickRefusal && !role.self_assignable
                  ? SELF_ASSIGNABLE_REFUSAL_COPY[pickRefusal]
                  : SELF_ASSIGNABLE_SWITCH_DESCRIPTION
              }
              trailing={
                <Switch
                  label={ROLES_PAGE_WORDS.nonChapterBusiness}
                  checked={role.self_assignable}
                  disabled={
                    !writable ||
                    updateRole.isPending ||
                    (!!pickRefusal && !role.self_assignable)
                  }
                  onCheckedChange={(on) =>
                    void save({ self_assignable: on }).catch(() => {})
                  }
                />
              }
            />
          )}
        </Group>
        {tier && !wildcard ? (
          <OverrideList
            role={role}
            tier={tier}
            reachHolds={(permission) => mayGrant(reach, permission)}
            lockedReason={lockedReason}
            disabled={isOffline}
          />
        ) : (
          <OwnSwitches
            data={data}
            role={role}
            wildcard={wildcard}
            lockedReason={lockedReason}
            disabled={isOffline}
          />
        )}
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

/** The role's tier, as web's `TierPicker`: the tiers the viewer reaches, then outside. */
function TierPicker({
  data,
  role,
  disabled,
  onPick,
}: {
  data: RolesPageData;
  role: TieredRole;
  disabled: boolean;
  onPick: (tierId: string | null) => void;
}) {
  const { tiers, reach, words } = data;
  const current =
    tiers.find((candidate) => candidate.id === role.tier_id)?.id ?? null;
  const options = [
    ...tiers
      .filter(
        (candidate) =>
          candidate.id === current ||
          (!role.self_assignable && reachesTier(reach, candidate)),
      )
      .map((candidate) => ({ value: candidate.id, label: candidate.name })),
    ...(current === null || reachesOutside(reach)
      ? [{ value: OUTSIDE, label: outsideTiersHeading(words.plural) }]
      : []),
  ];
  return (
    <Picker<string>
      size="chip"
      label={words.Singular}
      value={current ?? OUTSIDE}
      options={options}
      disabled={disabled || options.length < 2}
      onChange={(next) => onPick(next === OUTSIDE ? null : next)}
    />
  );
}

/** Color, as web's: No color, the thirty swatches, the chapter's own. */
function ColorPicker({
  value,
  disabled,
  onPick,
}: {
  value: string | null;
  disabled: boolean;
  onPick: (next: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const chapterColors = useChapterRoleColors();
  const swatches = useMemo(
    () => [
      ...ROLE_COLOR_SWATCHES.map((swatch) => ({
        hex: swatch.hex as string,
        label: swatch.label as string,
      })),
      ...chapterColors
        .filter(
          (hex) =>
            !ROLE_COLOR_SWATCHES.some(
              (swatch) => swatch.hex.toUpperCase() === hex.toUpperCase(),
            ),
        )
        .map((hex) => ({ hex, label: roleColorLabel(hex) })),
    ],
    [chapterColors],
  );
  const pick = (next: string | null) => {
    setOpen(false);
    if (next !== value) onPick(next);
  };
  const same = (hex: string) => value?.toUpperCase() === hex.toUpperCase();
  return (
    <>
      <PickerPill
        size="chip"
        label={ROLES_PAGE_WORDS.color}
        shown={roleColorLabel(value)}
        lead={<ColorDot hex={value} />}
        held={open}
        disabled={disabled}
        onPress={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={ROLES_PAGE_WORDS.color}
      >
        <View style={styles.colors}>
          <Group>
            <Row
              size="compact"
              lead={
                <Symbol
                  name="unavailable"
                  size="small"
                  tint={color.textMuted}
                />
              }
              title={roleColorLabel(null)}
              current={value === null}
              onOpen={() => pick(null)}
            />
          </Group>
          <View style={styles.grid} accessibilityRole="radiogroup">
            {swatches.map((swatch) => (
              <Pressable
                key={swatch.hex}
                accessibilityRole="radio"
                accessibilityLabel={swatch.label}
                accessibilityState={{ checked: same(swatch.hex) }}
                onPress={() => pick(swatch.hex)}
                style={[
                  styles.swatch,
                  { backgroundColor: swatch.hex },
                  same(swatch.hex) && styles.swatchHeld,
                ]}
              />
            ))}
          </View>
        </View>
      </Sheet>
    </>
  );
}

const CHOICE_LABEL: Record<Exclude<OverrideChoice, "tier">, string> = {
  on: ROLES_PAGE_WORDS.on,
  off: ROLES_PAGE_WORDS.off,
};

/** A role in a tier, set apart where it needs to be, as web's `OverrideList`. */
function OverrideList({
  role,
  tier,
  reachHolds,
  lockedReason,
  disabled,
}: {
  role: TieredRole;
  tier: TierRow;
  reachHolds: (permission: string) => boolean;
  lockedReason: string | null;
  disabled: boolean;
}) {
  const updateRole = useUpdateRole();
  const isHidden = useIsPermissionHidden();
  const accent = useAccent();
  const [asking, setAsking] = useState<{
    permission: string;
    label: string;
  } | null>(null);
  const overlay = useOverrideOverlay(
    role,
    (permission, value) =>
      updateRole.mutateAsync({
        id: role.id,
        body: { permission_overrides: { [permission]: value } },
      }),
    (error) => failed(ROLES_PAGE_WORDS.saveFailed(role.name), error),
  );
  const groups = permissionGroups(
    [
      ...tier.permissions,
      ...role.permissions,
      ...Object.keys(role.permission_overrides),
    ],
    isHidden,
  );
  const rowOf = (permission: string) =>
    overrideRow({
      tierPermissions: tier.permissions,
      storedOverride: role.permission_overrides[permission],
      override: overlay.overrideOf(permission),
      permission,
      canGive: reachHolds(permission),
    });
  const askingRow = asking ? rowOf(asking.permission) : null;
  return (
    <>
      {groups.map((group) => (
        <View key={group.label}>
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((entry) => {
              const row = rowOf(entry.permission);
              const shown = row.holds
                ? ROLES_PAGE_WORDS.on
                : ROLES_PAGE_WORDS.off;
              // On is offered only to who holds it (#4071): said on the row,
              // as the tier screen says a switch it can't turn on (web's too).
              const onRefused = !lockedReason && !row.choices.includes("on");
              const meta: string[] = [];
              if (row.setApart) meta.push(ROLES_PAGE_WORDS.setForRole);
              if (onRefused) meta.push(ROLES_PAGE_WORDS.lockedOwn);
              return (
                <Row
                  key={entry.permission}
                  size="compact"
                  title={entry.label}
                  meta={meta.length > 0 ? meta.join(" · ") : undefined}
                  trailing={
                    <PickerPill
                      size="chip"
                      label={`${entry.label} for ${role.name}`}
                      shown={shown}
                      lead={
                        row.setApart ? (
                          <View
                            style={[
                              styles.mark,
                              { backgroundColor: accent.text },
                            ]}
                          />
                        ) : undefined
                      }
                      held={asking?.permission === entry.permission}
                      disabled={
                        disabled ||
                        Boolean(lockedReason) ||
                        overlay.pending === entry.permission
                      }
                      onPress={() =>
                        setAsking({
                          permission: entry.permission,
                          label: entry.label,
                        })
                      }
                    />
                  }
                />
              );
            })}
          </Group>
        </View>
      ))}
      <MenuSheet
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking?.label}
        label={asking?.label ?? ROLES_PAGE_WORDS.permissions}
        entries={(askingRow?.choices ?? []).map((choice) => ({
          label:
            choice === "tier"
              ? ROLES_PAGE_WORDS.sameAsTier
              : CHOICE_LABEL[choice],
          detail:
            choice === "tier"
              ? askingRow?.tierHas
                ? ROLES_PAGE_WORDS.on
                : ROLES_PAGE_WORDS.off
              : undefined,
          icon: choice === "tier" ? ("people" as const) : ("check" as const),
          checked: askingRow?.choice === choice,
          onSelect: () => {
            if (asking && askingRow?.choice !== choice) {
              void overlay.set(asking.permission, overrideFromChoice(choice));
            }
          },
        }))}
      />
    </>
  );
}

/** A role with no tier to follow: one switch per permission, as web's. */
function OwnSwitches({
  data,
  role,
  wildcard,
  lockedReason,
  disabled,
}: {
  data: RolesPageData;
  role: TieredRole;
  wildcard: boolean;
  lockedReason: string | null;
  disabled: boolean;
}) {
  const updateRole = useUpdateRole();
  const holders = useMemo(() => [role], [role]);
  const overlay = usePermissionOverlay(
    holders,
    (holder, next) =>
      updateRole.mutateAsync({ id: holder.id, body: { permissions: next } }),
    (holder, error) => failed(ROLES_PAGE_WORDS.saveFailed(holder.name), error),
  );
  const held = overlay.permissionsOf(role);
  return (
    <PermissionSwitches
      holderName={role.name}
      extra={wildcard ? [] : held}
      isOn={(permission) => wildcard || held.includes(permission)}
      onToggle={(permission, on) => void overlay.toggle(role, permission, on)}
      lockedReason={lockedReason}
      rowLockedReason={(permission, on) =>
        switchLockedReason(data.reach, permission, on, role)
      }
      pendingPermission={
        overlay.pending?.id === role.id ? overlay.pending.permission : null
      }
      disabled={disabled}
    />
  );
}

const styles = StyleSheet.create({
  colors: { gap: space[4], paddingHorizontal: size.screenInset },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  swatch: {
    width: size.control,
    height: size.control,
    borderRadius: size.control,
  },
  swatchHeld: { borderWidth: 2, borderColor: color.text },
  mark: { width: size.dot, height: size.dot, borderRadius: size.dot },
});
