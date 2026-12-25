import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  can,
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  memberCountLabel,
  outsideTiersFootnote,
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
  type RolesAdding,
} from "@repo/hooks/use-roles-overview";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { size, space } from "@repo/theme/phone";
import { AboutMark } from "../ui/about-mark";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import {
  ConfirmDelete,
  NameDialog,
  RoleRow,
  RoleValueTrailing,
  RolesLoadFailed,
  RowValue,
  ScreenSkeleton,
  failed,
  opens,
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
 * (`apps/web/frapp/settings/roles-page.tsx`): a group per tier with Add
 * role, its Permissions row and its roles with who holds them, a long tier
 * folding under "4 more"; Add a tier; the roles outside the tiers and
 * Non-chapter business; then Groups and Transfer presidency. While the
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
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={ROLES_PAGE_WORDS.title}
        />
      }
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

  const addRoleLink = (place: RolesAdding) => (
    <View testID={settingTestId("new-role")}>
      <LinkButton
        label={ROLES_PAGE_WORDS.addRole}
        disabled={isOffline}
        onPress={() => list.setAdding(place)}
      />
    </View>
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
      {list.tiers.map(({ tier, fold, fewer, adds, permissionsValue }) => (
        <View key={tier.id}>
          <SectionHeader
            title={tier.name}
            action={
              adds
                ? addRoleLink({ tierId: tier.id, pickable: false })
                : undefined
            }
          />
          <Group>
            <Row
              size="compact"
              title={ROLES_PAGE_WORDS.permissions}
              onOpen={() =>
                open(
                  settingsPageRoute(
                    { id: "roles" },
                    { view: "tier", item: tier.id },
                  ),
                )
              }
              trailing={<RoleValueTrailing value={permissionsValue} />}
            />
            {fold.shown.map(roleRow)}
            {fold.hidden > 0 ? (
              <Row
                size="compact"
                title={ROLES_PAGE_WORDS.more(fold.hidden)}
                onOpen={() => list.toggleFold(tier.id)}
                trailing={opens}
              />
            ) : fewer ? (
              <Row
                size="compact"
                title={ROLES_PAGE_WORDS.fewer}
                onOpen={() => list.toggleFold(tier.id)}
              />
            ) : null}
          </Group>
        </View>
      ))}

      {list.addsTier ? (
        <View style={styles.addTier}>
          <LinkButton
            track="roles-screen: add tier"
            label={ROLES_PAGE_WORDS.addTier(words.singular)}
            disabled={isOffline}
            onPress={() => list.setAddingTier(true)}
          />
        </View>
      ) : null}

      {list.showsOutside ? (
        <View>
          <SectionHeader
            title={outsideTiersHeading(words.plural)}
            action={
              list.addsOutside
                ? addRoleLink({ tierId: null, pickable: false })
                : undefined
            }
          />
          <Group>
            {list.outside.length > 0 ? (
              list.outside.map(roleRow)
            ) : (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            )}
          </Group>
          <GroupNote>{outsideTiersFootnote(words.singular)}</GroupNote>
        </View>
      ) : null}

      {list.showsPickable ? (
        <View>
          <SectionHeader
            title={ROLES_PAGE_WORDS.nonChapterBusiness}
            action={
              <View style={styles.headerActions}>
                <AboutMark word={SELF_ASSIGNABLE_SECTION_CAPTION} />
                {list.addsOutside
                  ? addRoleLink({ tierId: null, pickable: true })
                  : null}
              </View>
            }
          />
          <Group>
            {list.pickable.length > 0 ? (
              list.pickable.map(roleRow)
            ) : (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            )}
          </Group>
        </View>
      ) : null}

      <Group>
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.groups}
          onOpen={() =>
            open(settingsPageRoute({ id: "roles" }, { view: "groups" }))
          }
          trailing={
            <RoleValueTrailing
              value={groups.data ? String(groupsCount(groups.data)) : ""}
            />
          }
        />
        {reach.wildcard ? (
          <Row
            size="compact"
            setting="transfer-presidency"
            title={ROLES_PAGE_WORDS.transferPresidency}
            onOpen={() =>
              open(settingsPageRoute({ id: "roles" }, { view: "transfer" }))
            }
            trailing={opens}
          />
        ) : null}
      </Group>

      <NameDialog
        open={list.adding !== null}
        onClose={() => list.setAdding(null)}
        title={list.addRoleWords.title}
        placeholder={list.addRoleWords.placeholder}
        maxLength={ROLE_NAME_MAX_LENGTH}
        onAdd={list.addRole}
      />
      <NameDialog
        open={list.addingTier}
        onClose={() => list.setAddingTier(false)}
        title={ROLES_PAGE_WORDS.newTier(words.singular)}
        placeholder={ROLES_PAGE_WORDS.newTierPlaceholder}
        maxLength={ROLE_TIER_NAME_MAX_LENGTH}
        onAdd={list.addTier}
      />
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
      header={
        <Header
          lead="back"
          backTo={ROLES_PAGE_WORDS.title}
          title={ROLES_PAGE_WORDS.groups}
        />
      }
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
      header={
        <Header
          lead="back"
          backTo={ROLES_PAGE_WORDS.title}
          title={ROLES_PAGE_WORDS.transferPresidency}
        />
      }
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
          trailing={<RowValue>{viewerName ?? ""}</RowValue>}
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.newPresident}
          trailing={
            flow.candidates.length === 0 ? (
              <RowValue>{ROLES_PAGE_WORDS.nobodyElse}</RowValue>
            ) : (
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

const styles = StyleSheet.create({
  headerActions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  addTier: { paddingHorizontal: size.screenInset },
});
