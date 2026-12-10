import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  can,
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  memberCountLabel,
  NEW_PICKABLE_ROLE_COPY,
  outsideTiersFootnote,
  outsideTiersHeading,
  permissionsOnLabel,
  ROLE_NAME_MAX_LENGTH,
  ROLE_TIER_NAME_MAX_LENGTH,
  SELF_ASSIGNABLE_SECTION_CAPTION,
  transferPresidencyConfirm,
} from "@repo/validation";
import {
  useCreateRole,
  useCreateRoleTier,
  useGroups,
  useIsPermissionHidden,
  useMyPermissions,
  useSetGroupMentionable,
  useTransferPresidency,
  useViewerDisplayName,
  type MemberProfile,
  type SettingsPageView,
} from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  TIER_ROLES_SHOWN,
  foldTierRoles,
  groupsByKind,
  groupsCount,
  presidencyCandidates,
  roleHoldersValue,
  rolesOverview,
  useRolesPageData,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  addsTiers,
  reachesOutside,
  reachesTier,
  shownPermissionCount,
  type TieredRole,
} from "@repo/hooks/role-tiers";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import {
  ColorDot,
  Footnote,
  NameDialog,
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
 * Non-chapter business; then Groups and Transfer presidency. A tier, a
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

type Adding = { tierId: string | null; pickable: boolean } | null;

const roleRoute = (id: string) =>
  settingsPageRoute({ id: "roles" }, { view: "role", item: id });

export function RolesScreen({ straight = false }: { straight?: boolean }) {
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
  const { rolesQuery, tiersQuery, roles, tiers, reach, canManage, words } =
    data;
  const open = useShellNav();
  const isOffline = useOffline();
  const isHidden = useIsPermissionHidden();
  const createRole = useCreateRole();
  const createTier = useCreateRoleTier();
  const groups = useGroups();
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState<Adding>(null);
  const [addingTier, setAddingTier] = useState(false);

  if (
    (rolesQuery.isPending || tiersQuery.isPending) &&
    !(rolesQuery.data && tiersQuery.data)
  ) {
    return <ScreenSkeleton />;
  }
  if (!rolesQuery.data || !tiersQuery.data) {
    return <RolesLoadFailed data={data} />;
  }

  const overview = rolesOverview(roles, tiers);
  const toggleFold = (id: string) => {
    const next = new Set(unfolded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setUnfolded(next);
  };
  const addRoleLink = (place: Adding) => (
    <LinkButton
      label={ROLES_PAGE_WORDS.addRole}
      disabled={isOffline}
      onPress={() => setAdding(place)}
    />
  );
  const roleRow = (role: TieredRole) => (
    <RoleRow
      key={role.id}
      data={data}
      role={role}
      onOpen={() => open(roleRoute(role.id))}
    />
  );
  const addRole = async (name: string): Promise<boolean> => {
    if (!adding) return false;
    try {
      const created = await createRole.mutateAsync({
        name,
        permissions: [],
        tier_id: adding.tierId,
        ...(adding.pickable ? { self_assignable: true } : {}),
      });
      if (created.id) open(roleRoute(created.id));
      return true;
    } catch (error) {
      failed(ROLES_PAGE_WORDS.addRoleFailed, error);
      return false;
    }
  };

  return (
    <View style={rolesStyles.groups}>
      {overview.tiers.map(({ tier, roles: tierRoles }) => {
        const fold = foldTierRoles(tierRoles, unfolded.has(tier.id));
        return (
          <View key={tier.id}>
            <SectionHeader
              title={tier.name}
              action={
                canManage && reachesTier(reach, tier)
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
                trailing={
                  <RoleValueTrailing
                    value={permissionsOnLabel(
                      shownPermissionCount(tier.permissions, isHidden),
                    )}
                  />
                }
              />
              {fold.shown.map(roleRow)}
              {fold.hidden > 0 ? (
                <Row
                  size="compact"
                  title={ROLES_PAGE_WORDS.more(fold.hidden)}
                  onOpen={() => toggleFold(tier.id)}
                  trailing={opens}
                />
              ) : unfolded.has(tier.id) &&
                tierRoles.length > TIER_ROLES_SHOWN ? (
                <Row
                  size="compact"
                  title={ROLES_PAGE_WORDS.fewer}
                  onOpen={() => toggleFold(tier.id)}
                />
              ) : null}
            </Group>
          </View>
        );
      })}

      {canManage && addsTiers(reach) ? (
        <View>
          <LinkButton
            label={ROLES_PAGE_WORDS.addTier(words.singular)}
            disabled={isOffline}
            onPress={() => setAddingTier(true)}
          />
        </View>
      ) : null}

      {overview.outside.length > 0 || canManage ? (
        <View>
          <SectionHeader
            title={outsideTiersHeading(words.plural)}
            action={
              canManage && reachesOutside(reach)
                ? addRoleLink({ tierId: null, pickable: false })
                : undefined
            }
          />
          <Group>
            {overview.outside.length > 0 ? (
              overview.outside.map(roleRow)
            ) : (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            )}
          </Group>
          <Footnote>{outsideTiersFootnote(words.singular)}</Footnote>
        </View>
      ) : null}

      {overview.pickable.length > 0 || canManage ? (
        <View>
          <SectionHeader
            title={ROLES_PAGE_WORDS.nonChapterBusiness}
            action={
              canManage && reachesOutside(reach)
                ? addRoleLink({ tierId: null, pickable: true })
                : undefined
            }
          />
          <Group>
            {overview.pickable.length > 0 ? (
              overview.pickable.map(roleRow)
            ) : (
              <EmptyLine line={ROLES_PAGE_WORDS.noneYet} />
            )}
          </Group>
          <Footnote>{SELF_ASSIGNABLE_SECTION_CAPTION}</Footnote>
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
            title={ROLES_PAGE_WORDS.transferPresidency}
            onOpen={() =>
              open(settingsPageRoute({ id: "roles" }, { view: "transfer" }))
            }
            trailing={opens}
          />
        ) : null}
      </Group>

      <NameDialog
        open={adding !== null}
        onClose={() => setAdding(null)}
        title={
          adding?.pickable
            ? NEW_PICKABLE_ROLE_COPY.title
            : ROLES_PAGE_WORDS.newRole
        }
        placeholder={
          adding?.pickable
            ? NEW_PICKABLE_ROLE_COPY.placeholder
            : ROLES_PAGE_WORDS.newRolePlaceholder
        }
        maxLength={ROLE_NAME_MAX_LENGTH}
        onAdd={addRole}
      />
      <NameDialog
        open={addingTier}
        onClose={() => setAddingTier(false)}
        title={ROLES_PAGE_WORDS.newTier(words.singular)}
        placeholder={ROLES_PAGE_WORDS.newTierPlaceholder}
        maxLength={ROLE_TIER_NAME_MAX_LENGTH}
        onAdd={(name) =>
          createTier.mutateAsync({ name, permissions: [] }).then(
            () => true,
            (error: unknown) => {
              failed(ROLES_PAGE_WORDS.addTierFailed(words.singular), error);
              return false;
            },
          )
        }
      />
    </View>
  );
}

function RoleRow({
  data,
  role,
  onOpen,
}: {
  data: RolesPageData;
  role: TieredRole;
  onOpen: () => void;
}) {
  const count = data.memberCounts
    ? (data.memberCounts.get(role.id) ?? 0)
    : null;
  return (
    <Row
      size="compact"
      lead={<ColorDot hex={data.hues.get(role.id)} />}
      title={role.name}
      onOpen={onOpen}
      trailing={
        <RoleValueTrailing
          value={roleHoldersValue(count, data.holders.get(role.id) ?? [])}
        />
      }
    />
  );
}

/** Groups, as web's `GroupsView`: each with its count and its @mention switch. */
export function GroupsScreen() {
  const { canManage } = useRolesPageData();
  const isOffline = useOffline();
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const lists = groupsByKind(groups.data);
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
        <EmptyLine line={ROLES_PAGE_WORDS.groupsEmpty} />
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
                        label={CLASS_MENTION_COPY.switchLabel(group.name)}
                        checked={group.mentionable}
                        disabled={
                          !canManage || isOffline || setMentionable.isPending
                        }
                        onCheckedChange={(on) =>
                          void setMentionable
                            .mutateAsync({ id: group.id, mentionable: on })
                            .catch((error: unknown) =>
                              failed(CLASS_MENTION_COPY.saveFailed, error),
                            )
                        }
                      />
                    }
                  />
                ))}
              </Group>
            </View>
          ))}
          <Footnote>{CLASS_MENTION_COPY.footnote}</Footnote>
        </View>
      )}
    </Screen>
  );
}

/** Transfer presidency, as web's `TransferView`: the President's alone. */
export function TransferScreen() {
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
  const transfer = useTransferPresidency();
  const [asking, setAsking] = useState<{
    member: MemberProfile;
    name: string;
  } | null>(null);
  const { membersQuery } = data;
  const candidates = presidencyCandidates(membersQuery.data, data.reach.userId);
  const confirmWords = transferPresidencyConfirm(asking?.name ?? "");

  const confirm = () => {
    const picked = asking;
    if (!picked) return;
    setAsking(null);
    transfer
      .mutateAsync({ target_member_id: String(picked.member.id) })
      .then(() => {
        toast({ line: ROLES_PAGE_WORDS.transferred(picked.name) });
        router.back();
      })
      .catch((error: unknown) =>
        failed(ROLES_PAGE_WORDS.transferFailed, error),
      );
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
            candidates.length === 0 ? (
              <RowValue>{ROLES_PAGE_WORDS.nobodyElse}</RowValue>
            ) : (
              <Picker<string>
                size="chip"
                label={ROLES_PAGE_WORDS.pickPresident}
                placeholder={ROLES_PAGE_WORDS.pickPresident}
                value={null}
                disabled={isOffline || transfer.isPending}
                options={candidates.map((candidate) => ({
                  value: String(candidate.member.id),
                  label: candidate.name,
                }))}
                onChange={(id) => {
                  const picked = candidates.find(
                    (candidate) => String(candidate.member.id) === id,
                  );
                  if (picked) setAsking(picked);
                }}
              />
            )
          }
        />
      </Group>
      <Dialog
        open={asking !== null}
        title={confirmWords.title}
        line={confirmWords.body}
        onClose={() => setAsking(null)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              size="base"
              onPress={() => setAsking(null)}
            />
            <Button
              label={confirmWords.action}
              variant="danger"
              size="base"
              onPress={confirm}
            />
          </>
        }
      />
    </>
  );
}
