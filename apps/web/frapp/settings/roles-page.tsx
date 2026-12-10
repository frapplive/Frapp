"use client";

import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  useCreateRole,
  useCreateRoleTier,
  useGroups,
  useIsPermissionHidden,
  useSetGroupMentionable,
  useTransferPresidency,
  useViewerDisplayName,
  type MemberProfile,
  type SettingsPagesContext,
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
import {
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  NEW_PICKABLE_ROLE_COPY,
  ROLE_NAME_MAX_LENGTH,
  ROLE_TIER_NAME_MAX_LENGTH,
  SELF_ASSIGNABLE_SECTION_CAPTION,
  can,
  memberCountLabel,
  outsideTiersFootnote,
  outsideTiersHeading,
  permissionsOnLabel,
  transferPresidencyConfirm,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";
import {
  ColorDot,
  NameDialog,
  RolesLoadFailed,
  ViewHead,
  failed,
} from "./roles-parts";
import { RoleView } from "./roles-role";
import { TierView } from "./roles-tier";

/** Where the page is: its list, or a view opened inside the window. */
type Place =
  | { view: "page" }
  | { view: "tier" | "role"; item: string | undefined }
  | { view: "groups" | "transfer" };

function placeOf(view?: SettingsPageView, item?: string): Place {
  if (view === "tier" || view === "role") return { view, item };
  if (view === "groups" || view === "transfer") return { view };
  return { view: "page" };
}

/** Where an Add role makes its role. */
type Adding = { tierId: string | null; pickable: boolean } | null;

const opens = (
  <ChevronRight
    aria-hidden="true"
    className="fr:size-icon-small fr:text-text-faint"
  />
);

/**
 * Settings › Chapter › Roles and permissions in the new Frapp (3F5, #7447;
 * R15Settings "Roles and permissions"): a group per tier, headed by its name
 * with Add role, leading with its Permissions row ("41 on") and then its
 * roles with how many hold each (the holder's name when one does), a long
 * tier folding under "4 more"; then Add a tier; then the roles outside the
 * tiers and Non-chapter business; then Groups and Transfer presidency.
 * Zoho's grouped permission switches and Teachable's role counts are the
 * board's comparisons; StackAI's role-by-permission grid was turned down
 * (Paul, 2026-11-12).
 *
 * A tier, a role, Groups and Transfer presidency open inside the window
 * with Back above them, and a search result or a link lands on one
 * (`?view=tier|role|groups|transfer&item=<id>`).
 *
 * Every read here takes `members:view` (`GET /v1/roles`, `/v1/role-tiers`,
 * `/v1/groups`); every write `roles:manage` with the rank rules, and
 * Transfer presidency the President's wildcard, as the API's guards do.
 *
 * The phone's page is `apps/mobile/frapp/settings/roles-screen.tsx`: the
 * same groups, rows, words and order (`@repo/hooks/roles-page`).
 */
export function RolesPage({
  context,
  view,
  item,
}: {
  context: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  const [trail, setTrail] = useState<Place[]>(() => {
    const opened = placeOf(view, item);
    return opened.view === "page" ? [opened] : [{ view: "page" }, opened];
  });
  const data = useRolesPageData();
  const place = trail[trail.length - 1]!;
  const open = (next: Place) => setTrail([...trail, next]);
  const back = () =>
    setTrail(trail.length > 1 ? trail.slice(0, -1) : [{ view: "page" }]);

  if (context.permissions === undefined || context.permissions === null) {
    return <OverviewSkeleton />;
  }
  if (!can("members:view", context.permissions)) {
    return <EmptyLine>{ROLES_PAGE_WORDS.notYours}</EmptyLine>;
  }
  switch (place.view) {
    case "tier":
      return (
        <TierView
          data={data}
          tierId={place.item}
          onBack={back}
          onOpenRole={(id) => open({ view: "role", item: id })}
        />
      );
    case "role":
      return <RoleView data={data} roleId={place.item} onBack={back} />;
    case "groups":
      return <GroupsView canManage={data.canManage} onBack={back} />;
    case "transfer":
      return (
        <TransferView
          data={data}
          president={can("*", context.permissions)}
          onBack={back}
        />
      );
    default:
      return <Overview data={data} open={open} />;
  }
}

function OverviewSkeleton() {
  return (
    <Skeleton label={ROLES_PAGE_WORDS.title}>
      <div className="fr:flex fr:flex-col fr:gap-5">
        {[4, 3].map((rows, index) => (
          <Group key={index}>
            {Array.from({ length: rows }, (_, row) => (
              <SkeletonRow key={row} lead="none" size="compact" />
            ))}
          </Group>
        ))}
      </div>
    </Skeleton>
  );
}

/** The page itself: the tiers, then the rest of the chapter's roles, then the two rows. */
function Overview({
  data,
  open,
}: {
  data: RolesPageData;
  open: (place: Place) => void;
}) {
  const { rolesQuery, tiersQuery, roles, tiers, reach, canManage, words } =
    data;
  const { isOffline } = useNetwork();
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
    return <OverviewSkeleton />;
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
    <LinkButton disabled={isOffline} onClick={() => setAdding(place)}>
      {ROLES_PAGE_WORDS.addRole}
    </LinkButton>
  );
  const roleRow = (role: TieredRole) => (
    <RoleRow
      key={role.id}
      data={data}
      role={role}
      onOpen={() => open({ view: "role", item: role.id })}
    />
  );

  const addRole = async (name: string): Promise<boolean> => {
    if (!adding) return false;
    try {
      // `permissions: []` takes the tier's (`createAsMember`); outside the
      // tiers that is nothing, which a Non-chapter business role must hold.
      const created = await createRole.mutateAsync({
        name,
        permissions: [],
        tier_id: adding.tierId,
        ...(adding.pickable ? { self_assignable: true } : {}),
      });
      if (created.id) open({ view: "role", item: created.id });
      return true;
    } catch (error) {
      failed(ROLES_PAGE_WORDS.addRoleFailed, error);
      return false;
    }
  };

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {overview.tiers.map(({ tier, roles: tierRoles }) => {
        const fold = foldTierRoles(tierRoles, unfolded.has(tier.id));
        return (
          <section key={tier.id} className="fr:flex fr:flex-col fr:gap-1">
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
                onOpen={() => open({ view: "tier", item: tier.id })}
                trailing={
                  <>
                    <RowValue>
                      {permissionsOnLabel(
                        shownPermissionCount(tier.permissions, isHidden),
                      )}
                    </RowValue>
                    {opens}
                  </>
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
          </section>
        );
      })}

      {canManage && addsTiers(reach) ? (
        <div className="fr:px-1">
          <LinkButton disabled={isOffline} onClick={() => setAddingTier(true)}>
            {ROLES_PAGE_WORDS.addTier(words.singular)}
          </LinkButton>
        </div>
      ) : null}

      {overview.outside.length > 0 || canManage ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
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
              <EmptyLine>{ROLES_PAGE_WORDS.noneYet}</EmptyLine>
            )}
          </Group>
          <Footnote>{outsideTiersFootnote(words.singular)}</Footnote>
        </section>
      ) : null}

      {overview.pickable.length > 0 || canManage ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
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
              <EmptyLine>{ROLES_PAGE_WORDS.noneYet}</EmptyLine>
            )}
          </Group>
          <Footnote>{SELF_ASSIGNABLE_SECTION_CAPTION}</Footnote>
        </section>
      ) : null}

      <Group>
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.groups}
          onOpen={() => open({ view: "groups" })}
          trailing={
            <>
              {groups.data ? (
                <RowValue>{groupsCount(groups.data)}</RowValue>
              ) : null}
              {opens}
            </>
          }
        />
        {reach.wildcard ? (
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.transferPresidency}
            onOpen={() => open({ view: "transfer" })}
            trailing={opens}
          />
        ) : null}
      </Group>

      <NameDialog
        open={adding !== null}
        onOpenChange={(next) => {
          if (!next) setAdding(null);
        }}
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
        onOpenChange={setAddingTier}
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
    </div>
  );
}

/** One muted line under a group: what its rows share. */
function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
      {children}
    </p>
  );
}

/** A role's row: its colour, its name, who holds it. */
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
  const value = roleHoldersValue(count, data.holders.get(role.id) ?? []);
  return (
    <Row
      size="compact"
      lead={<ColorDot hex={data.hues.get(role.id)} />}
      title={role.name}
      onOpen={onOpen}
      trailing={
        <>
          {value ? <RowValue>{value}</RowValue> : null}
          {opens}
        </>
      }
    />
  );
}

/**
 * Groups (`?view=groups`): the pledge classes, class years and majors
 * Frapp keeps from member details, each with how many are in it and whether
 * anyone can @mention it (#6317), the way Slack lists its user groups.
 * Manual groups were removed (#6290): a role with no permissions does the
 * same job. The read takes `members:view`, the switch `roles:manage`.
 */
function GroupsView({
  canManage,
  onBack,
}: {
  canManage: boolean;
  onBack: () => void;
}) {
  const { isOffline } = useNetwork();
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const lists = groupsByKind(groups.data);
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <ViewHead
        backTo={ROLES_PAGE_WORDS.title}
        onBack={onBack}
        title={ROLES_PAGE_WORDS.groups}
      />
      {groups.isPending ? (
        <Skeleton label={ROLES_PAGE_WORDS.groups}>
          <Group>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      ) : !groups.data ? (
        <ErrorCard
          title={ROLES_PAGE_WORDS.groupsFailed}
          error={groups.error}
          onRetry={() => void groups.refetch()}
        />
      ) : lists.length === 0 ? (
        <EmptyLine>{ROLES_PAGE_WORDS.groupsEmpty}</EmptyLine>
      ) : (
        <>
          {lists.map((list) => (
            <section key={list.kind} className="fr:flex fr:flex-col fr:gap-1">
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
            </section>
          ))}
          <Footnote>{CLASS_MENTION_COPY.footnote}</Footnote>
        </>
      )}
    </div>
  );
}

/**
 * Transfer presidency (`?view=transfer`), the President's alone
 * (`POST /v1/roles/transfer-presidency` takes the wildcard): who holds it
 * now, then the new President, picked from the chapter's members with a
 * search past eight. Picking asks first, naming them; the caller then
 * loses the President role (spec/behavior/rbac.md § Presidency Transfer).
 */
function TransferView({
  data,
  president,
  onBack,
}: {
  data: RolesPageData;
  president: boolean;
  onBack: () => void;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <ViewHead
        backTo={ROLES_PAGE_WORDS.title}
        onBack={onBack}
        title={ROLES_PAGE_WORDS.transferPresidency}
      />
      {president ? (
        <TransferBody data={data} onDone={onBack} />
      ) : (
        <EmptyLine>{ROLES_PAGE_WORDS.presidentOnly}</EmptyLine>
      )}
    </div>
  );
}

function TransferBody({
  data,
  onDone,
}: {
  data: RolesPageData;
  onDone: () => void;
}) {
  const { isOffline } = useNetwork();
  const viewerName = useViewerDisplayName();
  const transfer = useTransferPresidency();
  const [asking, setAsking] = useState<{
    member: MemberProfile;
    name: string;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { membersQuery } = data;
  const candidates = presidencyCandidates(
    membersQuery.data,
    data.reach.userId,
  );
  const confirmWords = transferPresidencyConfirm(asking?.name ?? "");

  const confirm = () => {
    if (!asking) return;
    setConfirming(false);
    transfer
      .mutateAsync({ target_member_id: String(asking.member.id) })
      .then(() => {
        toast({ line: ROLES_PAGE_WORDS.transferred(asking.name) });
        onDone();
      })
      .catch((error: unknown) =>
        failed(ROLES_PAGE_WORDS.transferFailed, error),
      );
  };

  if (membersQuery.isPending) {
    return (
      <Skeleton label={ROLES_PAGE_WORDS.transferPresidency}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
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
                align="end"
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
                  if (!picked) return;
                  setAsking(picked);
                  setConfirming(true);
                }}
              />
            )
          }
        />
      </Group>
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
            <Button variant="danger" onClick={confirm}>
              {confirmWords.action}
            </Button>
          </>
        }
      />
    </>
  );
}
