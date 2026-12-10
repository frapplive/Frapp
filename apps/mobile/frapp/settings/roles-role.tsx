import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useChapterRoleColors, useIsPermissionHidden } from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  roleHoldersValue,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  mayGrant,
  type TieredRole,
  type TierRow,
} from "@repo/hooks/role-tiers";
import { rolesViewState } from "@repo/hooks/roles-view-model";
import {
  roleTierChoices,
  useRoleColorPicker,
  useRoleOverrides,
  useRoleOwnSwitches,
  useRoleView,
} from "@repo/hooks/use-role-view";
import {
  ROLE_NAME_MAX_LENGTH,
  isActiveRole,
  roleColorLabel,
  roleColorOrNull,
} from "@repo/validation";
import { color, size, space } from "../theme";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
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
  ConfirmDelete,
  Footnote,
  PermissionSwitches,
  RowValue,
  ScreenFallback,
  failed,
  menuEntries,
  rolesStyles,
  useOffline,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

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
  const role = data.roles.find((candidate) => candidate.id === roleId) ?? null;
  const state = rolesViewState(data, "roles", role !== null);
  if (state !== "ready" || !role) {
    return (
      <ScreenFallback
        state={state}
        data={data}
        header={
          <Header lead="back" backTo={ROLES_PAGE_WORDS.title} thing="role" />
        }
        what="role"
      />
    );
  }
  return <RoleBody key={role.id} data={data} role={role} />;
}

function RoleBody({ data, role }: { data: RolesPageData; role: TieredRole }) {
  const { reach, words } = data;
  const isOffline = useOffline();
  const router = useRouter();
  const view = useRoleView(data, role, {
    isOffline,
    failed,
    onDeleted: () => router.back(),
  });
  const { everyone, lockedReason, writable, names, membersOpen } = view;

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={ROLES_PAGE_WORDS.title}
          title={role.name}
          more={menuEntries(view.menu)}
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
              () => view.rename(name),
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
                onPick={(tierId) => view.saveQuietly({ tier_id: tierId })}
              />
            }
          />
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.color}
            trailing={
              <ColorPicker
                value={roleColorOrNull(role.color)}
                disabled={!writable || view.saving}
                onPick={(next) => view.saveQuietly({ color: next })}
              />
            }
          />
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.members}
            onOpen={
              names.length > 0
                ? () => view.setMembersOpen(!membersOpen)
                : undefined
            }
            trailing={
              <>
                <RowValue>{roleHoldersValue(view.count, names)}</RowValue>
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
            title={view.mentionWords}
            trailing={
              <Switch
                label={view.mentionWords}
                checked={role.mentionable}
                disabled={!writable || view.saving}
                onCheckedChange={(on) => view.saveQuietly({ mentionable: on })}
              />
            }
          />
          {role.system_key ? null : (
            <Row
              size="compact"
              title={ROLES_PAGE_WORDS.nonChapterBusiness}
              meta={view.pickableMeta}
              trailing={
                <Switch
                  label={ROLES_PAGE_WORDS.nonChapterBusiness}
                  checked={role.self_assignable}
                  disabled={view.pickableDisabled}
                  onCheckedChange={(on) =>
                    view.saveQuietly({ self_assignable: on })
                  }
                />
              }
            />
          )}
        </Group>
        {view.tier && !view.wildcard ? (
          <OverrideList
            role={role}
            tier={view.tier}
            reachHolds={(permission) => mayGrant(reach, permission)}
            lockedReason={lockedReason}
            disabled={isOffline}
          />
        ) : (
          <OwnSwitches
            data={data}
            role={role}
            wildcard={view.wildcard}
            lockedReason={lockedReason}
            disabled={isOffline}
          />
        )}
      </View>
      <ConfirmDelete
        open={view.confirming}
        onClose={() => view.setConfirming(false)}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
    </Screen>
  );
}

/** The role's tier, as web's `TierPicker` (`roleTierChoices`). */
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
  const choices = roleTierChoices(data, role);
  return (
    <Picker<string>
      size="chip"
      label={data.words.Singular}
      value={choices.value}
      options={choices.options}
      disabled={disabled || choices.options.length < 2}
      onChange={(next) => onPick(choices.tierIdOf(next))}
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
  const { open, setOpen, swatches, pick, same } = useRoleColorPicker(
    value,
    onPick,
    useChapterRoleColors(),
  );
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
  const accent = useAccent();
  const [asking, setAsking] = useState<{
    permission: string;
    label: string;
  } | null>(null);
  const { groups, rowOf, pending, pick } = useRoleOverrides(role, tier, {
    reachHolds,
    isHidden: useIsPermissionHidden(),
    lockedReason,
    failed,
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
              const meta: string[] = [];
              if (row.setApart) meta.push(ROLES_PAGE_WORDS.setForRole);
              if (row.onRefused) meta.push(ROLES_PAGE_WORDS.lockedOwn);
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
                      shown={row.shown}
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
                        pending === entry.permission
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
        entries={(askingRow?.options ?? []).map((option) => ({
          label: option.label,
          detail: "detail" in option ? option.detail : undefined,
          icon:
            option.value === "tier" ? ("people" as const) : ("check" as const),
          checked: askingRow?.choice === option.value,
          onSelect: () => {
            if (asking && askingRow?.choice !== option.value) {
              pick(asking.permission, option.value);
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
  return (
    <PermissionSwitches
      {...useRoleOwnSwitches(data, role, {
        wildcard,
        lockedReason,
        disabled,
        failed,
      })}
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
