import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  can,
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  memberCountLabel,
  outsideTiersHeading,
  PRESIDENCY_CLAIM_WORDS,
  ROLE_NAME_MAX_LENGTH,
  ROLE_TIER_NAME_MAX_LENGTH,
  SELF_ASSIGNABLE_SECTION_CAPTION,
  transferPresidencyConfirm,
} from "@repo/validation";
import {
  useGroups,
  useIsPermissionHidden,
  useMyPermissions,
  useViewerDisplayName,
  type SettingsPageView,
} from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import {
  ROLES_PAGE_WORDS,
  groupsCount,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { usePresidencyClaim } from "@repo/hooks/presidency-claim";
import { type TieredRole } from "@repo/hooks/role-tiers";
import { useRoleRowMenus } from "@repo/hooks/role-row-menu";
import {
  useGroupMentions,
  usePresidencyTransfer,
  useRolesOverview,
  type PresidencyCandidate,
} from "@repo/hooks/use-roles-overview";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { AboutMark } from "@repo/ui/phone/word-mark";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { AddLine } from "@repo/ui/phone/add-line";
import { Switch } from "@repo/ui/phone/switch";
import { toast } from "@repo/ui/phone/toast";
import {
  ConfirmDelete,
  RoleRow,
  RolesLoadFailed,
  ScreenSkeleton,
  failed,
  rolesStyles,
  useOffline,
} from "./roles-parts";
import { RoleScreen } from "./roles-role";
import { TierScreen } from "./roles-tier";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Chapter › Roles and permissions on the phone (3F5, #7447;
 * R15Settings "Roles and permissions on the phone": "The same groups and
 * order"). It mirrors web's `RolesPage`
 * (`apps/web/frapp/settings/roles-page.tsx`): a group per tier, its
 * permissions opening from its heading, its roles with who holds them and a
 * line to type one more, a long tier folding under "4 more"; a line for a
 * tier; the roles outside the tiers and Non-chapter business; then Groups and Transfer presidency. While the
 * presidency is vacant it opens on who can claim it. A tier, a
 * role, Groups and Transfer presidency are screens of their own
 * (`view=tier|role|groups|transfer`, `item=<id>`).
 *
 * Reads take `members:view`, writes `roles:manage` and the rank rules,
 * Transfer presidency the President's wildcard, as the API's guards do.
 */
export function RolesPageScreen({
  view,
  item,
  straight = false,
}: {
  view?: SettingsPageView;
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  switch (view) {
    case "tier":
      return <TierScreen tierId={item} />;
    case "role":
      return <RoleScreen roleId={item} />;
    case "groups":
      return <GroupsScreen />;
    case "transfer":
      return <TransferScreen />;
    default:
      return <RolesScreen straight={straight} />;
  }
}

const roleRoute = (id: string) =>
  settingsPageRoute({ id: "roles" }, { view: "role", item: id });

function RolesScreen({ straight = false }: { straight?: boolean }) {
  const data = useRolesPageData();
  const permissions = useMyPermissions().data?.permissions;
  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      header={<Header title={ROLES_PAGE_WORDS.title} />}
    >
      {permissions === undefined ? (
        <ScreenSkeleton />
      ) : !can("members:view", permissions) ? (
        <EmptyLine line={ROLES_PAGE_WORDS.notYours} />
      ) : (
        <Overview data={data} />
      )}
    </Screen>
  );
}

function Overview({ data }: { data: RolesPageData }) {
  const { rolesQuery, tiersQuery, reach, words } = data;
  const open = useShellNav();
  const isOffline = useOffline();
  const groups = useGroups();
  const list = useRolesOverview(data, {
    isHidden: useIsPermissionHidden(),
    failed,
    onCreated: (id) => open(roleRoute(id)),
  });
  const rowMenus = useRoleRowMenus(data, { isOffline, failed });

  if (
    (rolesQuery.isPending || tiersQuery.isPending) &&
    !(rolesQuery.data && tiersQuery.data)
  ) {
    return <ScreenSkeleton />;
  }
  if (!rolesQuery.data || !tiersQuery.data) {
    return <RolesLoadFailed data={data} />;
  }

  /** The line that types a role into its place, as its group's last row. */
  const addRole = (name: string, tierId: string | null, pickable = false) => (
    <AddLine
      key="add"
      setting="new-role"
      label={ROLES_PAGE_WORDS.addRole(name)}
      placeholder={ROLES_PAGE_WORDS.role}
      maxLength={ROLE_NAME_MAX_LENGTH}
      ruled={false}
      disabled={isOffline}
      onAdd={(typed) => list.addRole(typed, { tierId, pickable })}
    />
  );
  const roleRow = (role: TieredRole) => (
    <RoleRow
      key={role.id}
      data={data}
      role={role}
      items={rowMenus.menuFor(role)}
      onOpen={() => open(roleRoute(role.id))}
    />
  );

  return (
    <View testID={settingTestId("roles")} style={rolesStyles.groups}>
      <PresidencyStatus />
      {list.tiers.map(({ tier, fold, fewer, adds, permissions }) => (
        <View key={tier.id}>
          <SectionHeader
            title={tier.name}
            action={
              <LinkButton
                opens
                track="roles-screen: open tier"
                label={permissions}
                onPress={() =>
                  open(
                    settingsPageRoute(
                      { id: "roles" },
                      { view: "tier", item: tier.id },
                    ),
                  )
                }
              />
            }
          />
          <Group>
            {fold.shown.map(roleRow)}
            {fold.hidden > 0 ? (
              <Row
                size="base"
                title={ROLES_PAGE_WORDS.more(fold.hidden)}
                onOpen={() => list.toggleFold(tier.id)}
              />
            ) : fewer ? (
              <Row
                size="base"
                title={ROLES_PAGE_WORDS.fewer}
                onOpen={() => list.toggleFold(tier.id)}
              />
            ) : null}
            {adds ? (
              addRole(tier.name, tier.id)
            ) : fold.shown.length === 0 ? (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            ) : null}
          </Group>
        </View>
      ))}

      {list.addsTier ? (
        <Group>
          <AddLine
            label={ROLES_PAGE_WORDS.addTier(words.singular)}
            placeholder={words.Singular}
            maxLength={ROLE_TIER_NAME_MAX_LENGTH}
            ruled={false}
            disabled={isOffline}
            onAdd={list.addTier}
          />
        </Group>
      ) : null}

      {list.showsOutside ? (
        <View>
          <SectionHeader title={outsideTiersHeading(words.plural)} />
          <Group>
            {list.outside.map(roleRow)}
            {list.addsOutside ? (
              addRole(outsideTiersHeading(words.plural), null)
            ) : list.outside.length === 0 ? (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            ) : null}
          </Group>
        </View>
      ) : null}

      {list.showsPickable ? (
        <View>
          <SectionHeader
            title={ROLES_PAGE_WORDS.nonChapterBusiness}
            action={<AboutMark word={SELF_ASSIGNABLE_SECTION_CAPTION} />}
          />
          <Group>
            {list.pickable.map(roleRow)}
            {list.addsOutside ? (
              addRole(ROLES_PAGE_WORDS.nonChapterBusiness, null, true)
            ) : list.pickable.length === 0 ? (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            ) : null}
          </Group>
        </View>
      ) : null}

      <Group>
        <Row
          size="base"
          title={ROLES_PAGE_WORDS.groups}
          onOpen={() =>
            open(settingsPageRoute({ id: "roles" }, { view: "groups" }))
          }
          value={groups.data ? String(groupsCount(groups.data)) : ""}
        />
        {reach.wildcard ? (
          <Row
            size="base"
            setting="transfer-presidency"
            title={ROLES_PAGE_WORDS.transferPresidency}
            onOpen={() =>
              open(settingsPageRoute({ id: "roles" }, { view: "transfer" }))
            }
            value=""
          />
        ) : null}
      </Group>

      <ConfirmDelete
        open={rowMenus.deleting !== null}
        onClose={rowMenus.cancelDelete}
        words={rowMenus.confirmWords}
        onConfirm={rowMenus.remove}
      />
    </View>
  );
}

/** Groups, as web's `GroupsView`: each with its count and its @mention switch. */
function GroupsScreen() {
  const { canManage } = useRolesPageData();
  const isOffline = useOffline();
  const { groups, lists, disabled, setMentionable } = useGroupMentions({
    canManage,
    isOffline,
    failed,
  });
  return (
    <Screen
      bar={{ backTo: ROLES_PAGE_WORDS.title }}

      header={<Header title={ROLES_PAGE_WORDS.groups} />}
    >
      {groups.isPending ? (
        <ScreenSkeleton rows={2} />
      ) : !groups.data ? (
        <ErrorCard
          title={ROLES_PAGE_WORDS.groupsFailed}
          error={groups.error}
          onRetry={() => void groups.refetch()}
        />
      ) : lists.length === 0 ? (
        <Group>
          <EmptyPlace place="groups" />
        </Group>
      ) : (
        <View style={rolesStyles.groups}>
          {lists.map((list) => (
            <View key={list.kind}>
              <SectionHeader title={list.heading} count={list.groups.length} />
              <Group>
                {list.groups.map((group) => (
                  <Row
                    key={group.id}
                    title={group.name}
                    meta={memberCountLabel(group.member_ids.length)}
                    trailing={
                      <Switch
                        track="roles-screen: switch label"
                        label={CLASS_MENTION_COPY.switchLabel(group.name)}
                        checked={group.mentionable}
                        disabled={disabled}
                        locked={!canManage}
                        onCheckedChange={(on) => setMentionable(group.id, on)}
                      />
                    }
                  />
                ))}
              </Group>
            </View>
          ))}
          <GroupNote>{CLASS_MENTION_COPY.footnote}</GroupNote>
        </View>
      )}
    </Screen>
  );
}

/**
 * While the presidency is vacant (#7517), as web's `PresidencyStatus`: who
 * can claim it, or that nobody can, and a failed read apart from both. The
 * claim is the shell's status mark (`frapp/shell/status-marks.tsx`).
 */
function PresidencyStatus() {
  const { line } = usePresidencyClaim();
  if (line === null) return null;
  return (
    <View>
      <SectionHeader title={PRESIDENCY_CLAIM_WORDS.title} />
      <GroupNote>{line}</GroupNote>
    </View>
  );
}

/** Transfer presidency, as web's `TransferView`: the President's alone. */
function TransferScreen() {
  const data = useRolesPageData();
  const permissions = useMyPermissions().data?.permissions;
  return (
    <Screen
      bar={{ backTo: ROLES_PAGE_WORDS.title }}

      header={<Header title={ROLES_PAGE_WORDS.transferPresidency} />}
    >
      {permissions === undefined ? (
        <ScreenSkeleton rows={2} />
      ) : can("*", permissions) ? (
        <TransferBody data={data} />
      ) : (
        <EmptyLine line={ROLES_PAGE_WORDS.presidentOnly} />
      )}
    </Screen>
  );
}

function TransferBody({ data }: { data: RolesPageData }) {
  const isOffline = useOffline();
  const router = useRouter();
  const viewerName = useViewerDisplayName();
  const flow = usePresidencyTransfer(data, {
    failed,
    onTransferred: (line) => {
      toast({ line, track: "roles-screen: line" });
      router.back();
    },
  });
  const [asking, setAsking] = useState<PresidencyCandidate | null>(null);
  const { membersQuery } = data;
  const confirmWords = transferPresidencyConfirm(asking?.name ?? "");

  const confirm = () => {
    const picked = asking;
    if (!picked) return;
    setAsking(null);
    flow.transferTo(picked);
  };

  if (membersQuery.isPending) return <ScreenSkeleton rows={2} />;
  if (!membersQuery.data) {
    return (
      <ErrorCard
        title={ROLES_PAGE_WORDS.membersFailed}
        error={membersQuery.error}
        onRetry={() => void membersQuery.refetch()}
      />
    );
  }
  return (
    <>
      <Group>
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.currentPresident}
          value={viewerName ?? ""}
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.newPresident}
          value={
            flow.candidates.length === 0
              ? ROLES_PAGE_WORDS.nobodyElse
              : undefined
          }
          trailing={
            flow.candidates.length === 0 ? null : (
              <Picker<string>
                size="small"
                label={ROLES_PAGE_WORDS.pickPresident}
                placeholder={ROLES_PAGE_WORDS.pickPresident}
                value={null}
                disabled={isOffline || flow.pending}
                options={flow.options}
                onChange={(id) => {
                  const picked = flow.find(id);
                  if (picked) setAsking(picked);
                }}
              />
            )
          }
        />
      </Group>
      <Dialog
        track="roles-screen: confirm words title"
        open={asking !== null}
        title={confirmWords.title}
        line={confirmWords.body}
        onClose={() => setAsking(null)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onPress={() => setAsking(null)}
            />
            <Button
              track="roles-screen: confirm words action"
              label={confirmWords.action}
              variant="danger"
              onPress={confirm}
            />
          </>
        }
      />
    </>
  );
}
