"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  isSettingsPath,
  useGroups,
  useIsPermissionHidden,
  useViewerDisplayName,
  type SettingsPagesContext,
  type SettingsPageView,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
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
import {
  CLASS_MENTION_COPY,
  CONTROL_WORDS,
  ROLE_NAME_MAX_LENGTH,
  PRESIDENCY_CLAIM_WORDS,
  ROLE_TIER_NAME_MAX_LENGTH,
  SELF_ASSIGNABLE_SECTION_CAPTION,
  can,
  memberCountLabel,
  outsideTiersFootnote,
  outsideTiersHeading,
  transferPresidencyConfirm,
} from "@repo/validation";
import {
  backToAddress,
  closeToAddress,
  pushAddressHref,
} from "@/lib/address/address";
import { useNetwork } from "@/lib/providers/network-provider";
import { AboutMark } from "../ui/about-mark";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";
import {
  ConfirmDelete,
  NameDialog,
  RoleRow,
  RolesLoadFailed,
  ViewHead,
  failed,
  menuEntries,
} from "./roles-parts";
import { ROLES_PATH, rolesViewAddress } from "./roles-address";
import { RoleView } from "./roles-role";
import { TierView } from "./roles-tier";
import { isSettingsList } from "./use-one-column";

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

/** A place's own address, so a reload, a link and the browser's Back find it. */
function placeAddress(place: Place): string {
  if (place.view === "page") return ROLES_PATH;
  return "item" in place
    ? rolesViewAddress(place.view, place.item)
    : rolesViewAddress(place.view);
}

/**
 * Moves between the page's views by their addresses. Back goes to what this
 * one was opened over in Settings, or to the list. A save that ends after the
 * member has gone elsewhere moves nothing.
 */
function usePlaces() {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const open = (next: Place) => {
    if (here.current) pushAddressHref(placeAddress(next));
  };
  const back = () => {
    if (!here.current) return;
    // A narrow window's list of pages is not one of them: its own arrow goes
    // there (#8859).
    const under = (address: string) =>
      isSettingsPath(address.split("?")[0]!) && !isSettingsList(address);
    if (!backToAddress(under)) closeToAddress(ROLES_PATH);
  };
  return { open, back };
}

const opens = (
  <S.open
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
 * While the presidency is vacant, the page opens on who can claim it
 * (`PresidencyStatus`); the claim itself is the shell's bar.
 * Zoho's grouped permission switches and Teachable's role counts are the
 * board's comparisons; StackAI's role-by-permission grid was turned down
 * (Paul, 2026-11-12).
 *
 * A tier, a role, Groups and Transfer presidency open inside the window
 * with Back above them, each at its own address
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
  const data = useRolesPageData();
  const place = placeOf(view, item);
  const { open, back } = usePlaces();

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
  const { rolesQuery, tiersQuery, reach, words } = data;
  const { isOffline } = useNetwork();
  const groups = useGroups();
  const list = useRolesOverview(data, {
    isHidden: useIsPermissionHidden(),
    failed,
    onCreated: (id) => open({ view: "role", item: id }),
  });
  const rowMenus = useRoleRowMenus(data, { isOffline, failed });

  if (
    (rolesQuery.isPending || tiersQuery.isPending) &&
    !(rolesQuery.data && tiersQuery.data)
  ) {
    return <OverviewSkeleton />;
  }
  if (!rolesQuery.data || !tiersQuery.data) {
    return <RolesLoadFailed data={data} />;
  }

  const addRoleLink = (place: RolesAdding) => (
    <LinkButton
      {...settingMark("new-role")}
      disabled={isOffline}
      onClick={() => list.setAdding(place)}
    >
      {ROLES_PAGE_WORDS.addRole}
    </LinkButton>
  );
  const roleRow = (role: TieredRole) => (
    <RoleRow
      key={role.id}
      data={data}
      role={role}
      menu={menuEntries(rowMenus.menuFor(role))}
      onOpen={() => open({ view: "role", item: role.id })}
    />
  );

  return (
    <div {...settingMark("roles")} className="fr:flex fr:flex-col fr:gap-5">
      <PresidencyStatus />
      {list.tiers.map(({ tier, fold, fewer, adds, permissionsValue }) => (
        <section key={tier.id} className="fr:flex fr:flex-col fr:gap-1">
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
              onOpen={() => open({ view: "tier", item: tier.id })}
              trailing={
                <>
                  <RowValue>{permissionsValue}</RowValue>
                  {opens}
                </>
              }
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
        </section>
      ))}

      {list.addsTier ? (
        <div className="fr:px-1">
          <LinkButton
            track="roles-page: add tier"
            disabled={isOffline}
            onClick={() => list.setAddingTier(true)}
          >
            {ROLES_PAGE_WORDS.addTier(words.singular)}
          </LinkButton>
        </div>
      ) : null}

      {list.showsOutside ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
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
              <EmptyLine>{ROLES_PAGE_WORDS.noneYet}</EmptyLine>
            )}
          </Group>
          <Footnote>{outsideTiersFootnote(words.singular)}</Footnote>
        </section>
      ) : null}

      {list.showsPickable ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader
            title={ROLES_PAGE_WORDS.nonChapterBusiness}
            action={
              <>
                <AboutMark word={SELF_ASSIGNABLE_SECTION_CAPTION} />
                {list.addsOutside
                  ? addRoleLink({ tierId: null, pickable: true })
                  : null}
              </>
            }
          />
          <Group>
            {list.pickable.length > 0 ? (
              list.pickable.map(roleRow)
            ) : (
              <EmptyLine>{ROLES_PAGE_WORDS.noneYet}</EmptyLine>
            )}
          </Group>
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
            setting="transfer-presidency"
            title={ROLES_PAGE_WORDS.transferPresidency}
            onOpen={() => open({ view: "transfer" })}
            trailing={opens}
          />
        ) : null}
      </Group>

      <NameDialog
        open={list.adding !== null}
        onOpenChange={(next) => {
          if (!next) list.setAdding(null);
        }}
        title={list.addRoleWords.title}
        placeholder={list.addRoleWords.placeholder}
        maxLength={ROLE_NAME_MAX_LENGTH}
        onAdd={list.addRole}
      />
      <NameDialog
        open={list.addingTier}
        onOpenChange={list.setAddingTier}
        title={ROLES_PAGE_WORDS.newTier(words.singular)}
        placeholder={ROLES_PAGE_WORDS.newTierPlaceholder}
        maxLength={ROLE_TIER_NAME_MAX_LENGTH}
        onAdd={list.addTier}
      />
      <ConfirmDelete
        open={rowMenus.deleting !== null}
        onOpenChange={(next) => {
          if (!next) rowMenus.cancelDelete();
        }}
        words={rowMenus.confirmWords}
        onConfirm={rowMenus.remove}
      />
    </div>
  );
}

/**
 * While the presidency is vacant (#7517): who can claim it, or that nobody
 * can and Frapp support resolves it, as today's Roles tab banner said. A
 * failed read says so, never "nobody". The claim is the shell's bar
 * (`frapp/shell/shell-notices.tsx`), which the next officer sees without
 * this page.
 */
function PresidencyStatus() {
  const { line } = usePresidencyClaim();
  if (line === null) return null;
  return (
    <section
      aria-label={PRESIDENCY_CLAIM_WORDS.title}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={PRESIDENCY_CLAIM_WORDS.title} />
      <Footnote>{line}</Footnote>
    </section>
  );
}

/** One muted line under a group: what its rows share. */
function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}

/**
 * Groups (`?view=groups`): the class years and majors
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
  const { groups, lists, disabled, setMentionable } = useGroupMentions({
    canManage,
    isOffline,
    failed,
  });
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
        <Group>
          <EmptyPlace place="groups" />
        </Group>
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
                        track="roles-page: switch label"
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
  const flow = usePresidencyTransfer(data, {
    failed,
    onTransferred: (line) => {
      toast({ line, track: "roles-page: line" });
      onDone();
    },
  });
  const [asking, setAsking] = useState<PresidencyCandidate | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { membersQuery } = data;
  const confirmWords = transferPresidencyConfirm(asking?.name ?? "");

  const confirm = () => {
    if (!asking) return;
    setConfirming(false);
    flow.transferTo(asking);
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
            flow.candidates.length === 0 ? (
              <RowValue>{ROLES_PAGE_WORDS.nobodyElse}</RowValue>
            ) : (
              <Picker<string>
                size="chip"
                align="end"
                label={ROLES_PAGE_WORDS.pickPresident}
                placeholder={ROLES_PAGE_WORDS.pickPresident}
                value={null}
                disabled={isOffline || flow.pending}
                options={flow.options}
                onChange={(id) => {
                  const picked = flow.find(id);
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
        track="roles-page: confirm words title"
        open={confirming}
        onOpenChange={setConfirming}
        title={confirmWords.title}
        line={confirmWords.body}
        actions={
          <>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              track="roles-page: confirm words action"
              variant="danger"
              onClick={confirm}
            >
              {confirmWords.action}
            </Button>
          </>
        }
      />
    </>
  );
}
