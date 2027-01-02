import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useActiveChapterId, useIsPermissionHidden } from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  mayGrant,
  type TieredRole,
  type TierRow,
} from "@repo/hooks/role-tiers";
import {
  ROLE_CHANNELS_WORDS,
  useRoleChannels,
} from "@repo/hooks/role-channels";
import {
  ROLE_EMAIL_WORDS,
  type RoleEmailKept,
} from "@repo/hooks/use-role-emails";
import {
  useOpenedRole,
  useRoleOverrides,
  useRoleOwnSwitches,
  useRoleView,
} from "@repo/hooks/use-role-view";
import { ROLE_INCLUSION_COPY, ROLE_PREVIEW_WORDS } from "@repo/validation";
import { rolePreviewStore } from "@/lib/role-preview-store";
import { HOME_PATH, settingsPageRoute } from "../shell/places";
import { color, size } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Header } from "../ui/header";
import { LockedValue, ViewOnly } from "@repo/ui/phone/locked";
import { LockMark } from "@repo/ui/phone/word-mark";
import { Picker } from "@repo/ui/phone/picker";
import { useAccent } from "@repo/ui/phone/around";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import {
  ConfirmDelete,
  PermissionSwitches,
  ScreenFallback,
  failed,
  menuEntries,
  rolesStyles,
  useOffline,
} from "./roles-parts";
import { RolePlate } from "./role-plate";

/**
 * A role, opened, on the phone (`view=role&item=<id>`), in web's order and
 * words (`apps/web/frapp/settings/roles-role.tsx`): its card
 * (`role-plate.tsx`), what its holders are included in (#8816), the channels
 * it sees (#5764), View as it, then its permissions, each On or Off with
 * three answers behind it (the same as the tier, On, Off). One set apart from
 * its tier says "Set for this role". The preview runs as web's
 * (`lib/role-preview-store.ts`, the bar in `frapp/shell/role-preview-bar.tsx`).
 */
export function RoleScreen({ roleId }: { roleId: string | undefined }) {
  const data = useRolesPageData();
  const { role, email, state } = useOpenedRole(data, roleId);
  if (state !== "ready" || !role) {
    return <ScreenFallback state={state} data={data} what="role" />;
  }
  return <RoleBody key={role.id} data={data} role={role} email={email} />;
}

function RoleBody({
  data,
  role,
  email,
}: {
  data: RolesPageData;
  role: TieredRole;
  email: RoleEmailKept;
}) {
  const { reach } = data;
  const isOffline = useOffline();
  const router = useRouter();
  const view = useRoleView(data, role, {
    isOffline,
    failed,
    onDeleted: () => router.back(),
  });
  const { everyone, lockedReason } = view;

  return (
    <Screen
      bar={{ backTo: ROLES_PAGE_WORDS.title }}
      header={<Header title={role.name} more={menuEntries(view.menu)} />}
    >
      <View style={rolesStyles.groups}>
        <RolePlate
          data={data}
          role={role}
          view={view}
          email={email}
          isOffline={isOffline}
        />
        {data.membersQuery.isError && !data.membersQuery.data ? (
          <ErrorCard
            title={ROLES_PAGE_WORDS.membersFailed}
            error={data.membersQuery.error}
            onRetry={() => void data.membersQuery.refetch()}
          />
        ) : null}
        {email.failed ? (
          <ErrorCard
            title={ROLE_EMAIL_WORDS.readFailed}
            error={email.failed.error}
            onRetry={email.failed.retry}
            retrying={email.failed.retrying}
          />
        ) : null}
        {view.inclusions.length > 0 ? (
          <View>
            <SectionHeader title={ROLE_INCLUSION_COPY.heading} />
            <Group>
              {view.inclusions.map(
                ({ area, symbol, title, label, on, set }) => (
                  <Row
                    key={area}
                    size="base"
                    lead={
                      <Symbol
                        name={symbol}
                        size="small"
                        tint={color.textFaint}
                      />
                    }
                    title={title}
                    trailing={
                      <Switch
                        track={`roles-role: included in ${area}`}
                        label={label}
                        checked={on}
                        disabled={isOffline}
                        locked={lockedReason}
                        onCheckedChange={set}
                      />
                    }
                  />
                ),
              )}
            </Group>
          </View>
        ) : null}
        {everyone ? null : (
          <RoleChannels
            role={role}
            permissions={reach.held}
            isOffline={isOffline}
            wildcard={view.wildcard}
            lockedReason={lockedReason}
          />
        )}
        {view.viewAs ? (
          <ViewAsRow role={role} permissions={view.viewAs} />
        ) : null}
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

/**
 * Channels (#5764), as web's `RoleChannels`: the channels whose who can see
 * names this role, each with Remove, and Add a channel in the header,
 * offering only channels that already have a list (`useRoleChannels`). A
 * channel whose list is this role alone shows the lock instead of Remove;
 * one it sees through its tier is a fact. Without `channels:manage`, or on a
 * role locked to the viewer, the rows are facts under View only; the
 * President's role reads "Every channel".
 */
function RoleChannels({
  role,
  permissions,
  isOffline,
  wildcard,
  lockedReason,
}: {
  role: TieredRole;
  permissions: Iterable<string>;
  isOffline: boolean;
  /** The President's role reads every channel: one fact, no list. */
  wildcard: boolean;
  /** The page's lock on this role: its channels are facts too. */
  lockedReason: string | null;
}) {
  const channels = useRoleChannels(role, {
    permissions,
    isOffline,
    tell: tellAs("roles-role: line"),
    failed,
    wildcard,
    lockedReason,
  });
  if (!channels.loaded) return null;
  const { rows, choices, canManage, writable, pending } = channels;
  return (
    <View>
      <SectionHeader
        title={ROLE_CHANNELS_WORDS.title}
        action={
          wildcard ? undefined : !canManage ? (
            <ViewOnly why={channels.viewOnlyWhy} />
          ) : choices.length > 0 ? (
            <Picker<string>
              size="small"
              value={null}
              placeholder={ROLE_CHANNELS_WORDS.add}
              label={ROLE_CHANNELS_WORDS.addLabel(role.name)}
              options={choices}
              disabled={!writable}
              onChange={(id) => void channels.add(id)}
            />
          ) : undefined
        }
      />
      <Group>
        {wildcard ? (
          <EmptyLine line={ROLE_CHANNELS_WORDS.everyChannel} />
        ) : rows.length === 0 ? (
          <EmptyLine line={channels.none} />
        ) : (
          rows.map((row) => (
            <Row
              key={row.id}
              size="base"
              lead={
                <Symbol name="channel" size="small" tint={color.textFaint} />
              }
              title={row.name}
              meta={
                row.throughTier ? ROLE_CHANNELS_WORDS.throughTier : undefined
              }
              trailing={
                !canManage || row.throughTier ? undefined : row.onlyOne ? (
                  <LockMark why={ROLE_CHANNELS_WORDS.onlyOne} />
                ) : writable && !pending.has(row.id) ? (
                  <IconButton
                    track="roles-role: remove"
                    size="small"
                    symbol="close"
                    label={ROLE_CHANNELS_WORDS.remove(row.name, role.name)}
                    onPress={() => void channels.remove(row.id)}
                  />
                ) : undefined
              }
            />
          ))
        )}
      </Group>
    </View>
  );
}

/**
 * View as <role>, as web's: starts the preview with Exit coming back to
 * this role's screen, then goes down to Chat, where every member lands.
 */
function ViewAsRow({
  role,
  permissions,
}: {
  role: TieredRole;
  permissions: readonly string[];
}) {
  const router = useRouter();
  const chapterId = useActiveChapterId();
  return (
    <Group>
      <Row
        size="base"
        lead={<Symbol name="viewAs" size="small" tint={color.textMuted} />}
        title={ROLE_PREVIEW_WORDS.viewAs(role.name)}
        onOpen={() => {
          if (!chapterId) return;
          rolePreviewStore.start({
            chapterId,
            roleId: role.id,
            roleName: role.name,
            permissions,
            returnTo: settingsPageRoute(
              { id: "roles" },
              { view: "role", item: role.id },
            ),
          });
          router.dismissTo(HOME_PATH);
        }}
      />
    </Group>
  );
}

/** A role in a tier, set apart where it needs to be, as web's `OverrideRow`s. */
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
  const { groups, rowOf, pending, pick } = useRoleOverrides(role, tier, {
    reachHolds,
    isHidden: useIsPermissionHidden(),
    lockedReason,
    failed,
  });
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
                  size="base"
                  title={entry.label}
                  meta={meta.length > 0 ? meta.join(" · ") : undefined}
                  trailing={
                    lockedReason ? (
                      <LockedValue why={lockedReason}>{row.shown}</LockedValue>
                    ) : (
                      <Picker
                        size="small"
                        label={`${entry.label} for ${role.name}`}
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
                        says={() => row.shown}
                        disabled={disabled || pending === entry.permission}
                        value={row.choice}
                        options={row.options}
                        onChange={(choice) => pick(entry.permission, choice)}
                      />
                    )
                  }
                />
              );
            })}
          </Group>
        </View>
      ))}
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
  mark: { width: size.dot, height: size.dot, borderRadius: size.dot },
});
