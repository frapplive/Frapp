"use client";

import { useIsPermissionHidden } from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type OverrideChoice,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  mayGrant,
  type PermissionRow,
  type TieredRole,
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
import {
  CONTROL_WORDS,
  ROLE_INCLUSION_COPY,
  ROLE_PREVIEW_WORDS,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { useShowPlace } from "../shell/kept-places";
import { CHAT_PATH } from "../shell/pages";
import { IconButton } from "@repo/ui/web/icon-button";
import { RoleDot } from "@repo/ui/web/role-dot";
import { Picker, type PickerOption } from "@repo/ui/web/picker";
import { LockedValue, ViewOnly } from "@repo/ui/web/locked";
import { LockMark } from "@repo/ui/web/word-mark";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Switch } from "@repo/ui/web/switch";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { RolePlate } from "./role-plate";
import {
  ConfirmDelete,
  PermissionColumns,
  PermissionSwitchRow,
  ViewFallback,
  ViewHead,
  failed,
  menuEntries,
} from "./roles-parts";
import { rolesViewAddress } from "./roles-address";
import { useRouter } from "@repo/ui/web/page-move";

/** Its card, Included in, Channels and View as, on most roles. */
const ABOUT_ROWS = 15;

/** Its way back, and what that is called. */
type RoleBack = { to: string; onBack: () => void };

/**
 * A role, opened (`?view=role&item=<id>`): its card (`role-plate.tsx`), what
 * its holders are included in (#8816), the channels it sees (#5764), View as
 * it, then its permissions. A role in a tier
 * lists each permission with what it ends up with, On or Off, and a menu of
 * three answers: the same as the tier, On, Off (Discord's per-role override:
 * inherit, allow, deny). One set apart from its tier takes the chapter's
 * colour on its value and says "Set for this role" under its name, since
 * colour alone is weak. A role outside the tiers has no tier to follow, so
 * it shows one switch per permission. Move up, Move down and Delete sit in
 * the ⋯.
 *
 * View as <role> (#4072, #7552; Discord's View Server As Role) opens the
 * app as a member holding only this role and the Everyone role would see
 * it, from Chat, under the shell's Viewing as bar (`shell-notices.tsx`),
 * whose Exit comes back here. It's offered to a `roles:manage` holder on
 * every role but the President's (`useRoleView`'s `viewAs`), and writes
 * are refused in the client while it runs (`frapp-client-provider.tsx`).
 *
 * Reads take `members:view`; every write `roles:manage` and the rank rules
 * (`PATCH /v1/roles/:id`, `DELETE /v1/roles/:id`, `PUT /v1/roles/order`).
 *
 * The phone's screen is `RoleScreen` in
 * `apps/mobile/frapp/settings/roles-role.tsx`.
 */
export function RoleView({
  data,
  roleId,
  back,
}: {
  data: RolesPageData;
  roleId: string | undefined;
  /** Where it was opened from: the page, or a tier's list. */
  back: RoleBack;
}) {
  const { role, email, state } = useOpenedRole(data, roleId);
  if (state !== "ready" || !role) {
    return (
      <ViewFallback
        state={state}
        data={data}
        head={<ViewHead backTo={back.to} onBack={back.onBack} />}
        what="role"
        onBack={back.onBack}
      />
    );
  }
  return (
    <RoleBody key={role.id} data={data} role={role} email={email} back={back} />
  );
}

function RoleBody({
  data,
  role,
  email,
  back,
}: {
  data: RolesPageData;
  role: TieredRole;
  email: RoleEmailKept;
  back: RoleBack;
}) {
  const { reach, hues } = data;
  const { isOffline } = useNetwork();
  const view = useRoleView(data, role, {
    isOffline,
    failed,
    onDeleted: back.onBack,
  });
  const { everyone, lockedReason } = view;
  const isHidden = useIsPermissionHidden();
  const overrides = useRoleOverrides(role, view.tier, {
    reachHolds: (permission) => mayGrant(reach, permission),
    isHidden,
    lockedReason,
    failed,
  });
  const switches = useRoleOwnSwitches(data, role, {
    wildcard: view.wildcard,
    lockedReason,
    disabled: isOffline,
    failed,
  });
  /** It follows its tier, but for the permissions set apart from it. */
  const inTier = view.tier !== null && !view.wildcard;

  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <ViewHead
        backTo={back.to}
        onBack={back.onBack}
        title={role.name}
        lead={<RoleDot color={hues.get(role.id)} />}
        menu={menuEntries(view.menu)}
      />
      <PermissionColumns
        aboutRows={ABOUT_ROWS}
        groups={
          inTier ? overrides.groups : permissionGroups(switches.extra, isHidden)
        }
        row={(entry) =>
          inTier ? (
            <OverrideRow
              key={entry.permission}
              entry={entry}
              role={role}
              overrides={overrides}
              lockedReason={lockedReason}
              disabled={isOffline}
            />
          ) : (
            <PermissionSwitchRow
              key={entry.permission}
              entry={entry}
              switches={switches}
            />
          )
        }
        about={
          <>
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
              <section className="fr:flex fr:flex-col fr:gap-1">
                <SectionHeader title={ROLE_INCLUSION_COPY.heading} />
                <Group>
                  {view.inclusions.map(
                    ({ area, symbol, title, label, on, set }) => {
                      return (
                        <Row
                          key={area}
                          size="compact"
                          lead={
                            <Symbol
                              name={symbol}
                              size="small"
                              className="fr:text-text-faint"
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
                      );
                    },
                  )}
                </Group>
              </section>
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
          </>
        }
      />
      <ConfirmDelete
        open={view.confirming}
        onOpenChange={view.setConfirming}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
    </div>
  );
}

/**
 * Channels (#5764): the channels whose who can see names this role, each
 * with Remove, and Add a channel in the header, offering only channels that
 * already have a list (`useRoleChannels`). Who can see only; who can post
 * stays on the channel. A channel whose list is this role alone shows the
 * lock instead of Remove, since the API refuses an empty list; one the role
 * sees through its tier is a fact. Without `channels:manage`, or on a role
 * locked to the viewer, the rows are facts under View only; the President's
 * role reads "Every channel". The Everyone role has no section: it sees
 * every channel open to everyone already.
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
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={ROLE_CHANNELS_WORDS.title}
        action={
          wildcard ? undefined : !canManage ? (
            <ViewOnly why={channels.viewOnlyWhy} />
          ) : choices.length > 0 ? (
            <Picker<string>
              value={null}
              placeholder={ROLE_CHANNELS_WORDS.add}
              label={ROLE_CHANNELS_WORDS.addLabel(role.name)}
              align="end"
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
              size="compact"
              lead={
                <Symbol
                  name="channel"
                  size="small"
                  className="fr:text-text-faint"
                />
              }
              title={row.name}
              meta={
                row.throughTier ? ROLE_CHANNELS_WORDS.throughTier : undefined
              }
              trailing={
                !canManage || row.throughTier ? undefined : row.onlyOne ? (
                  <LockMark why={ROLE_CHANNELS_WORDS.onlyOne} />
                ) : (
                  <IconButton
                    symbol="close"
                    size="small"
                    label={ROLE_CHANNELS_WORDS.remove(row.name, role.name)}
                    word={CONTROL_WORDS.remove}
                    disabled={!writable || pending.has(row.id)}
                    onClick={() => void channels.remove(row.id)}
                  />
                )
              }
            />
          ))
        )}
      </Group>
    </section>
  );
}

/**
 * View as <role>: starts the preview with Exit coming back to this role's
 * page, then opens Chat, where every member lands, with the shell as the
 * role would have it.
 */
function ViewAsRow({
  role,
  permissions,
}: {
  role: TieredRole;
  permissions: readonly string[];
}) {
  const router = useRouter();
  const show = useShowPlace();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const start = useRolePreviewStore((s) => s.start);
  const title = ROLE_PREVIEW_WORDS.viewAs(role.name);
  return (
    <Group>
      <Row
        size="compact"
        lead={
          <Symbol name="viewAs" size="small" className="fr:text-text-muted" />
        }
        title={title}
        onOpen={() => {
          if (!activeChapterId) return;
          start({
            chapterId: activeChapterId,
            roleId: role.id,
            roleName: role.name,
            permissions,
            // Exit comes back to this page.
            returnTo: rolesViewAddress("role", role.id),
          });
          if (!show(CHAT_PATH)) router.push(CHAT_PATH);
        }}
      />
    </Group>
  );
}

/**
 * A role in a tier (`useRoleOverrides`): a permission with what the role ends
 * up with, and a picker of the three answers.
 */
function OverrideRow({
  entry,
  role,
  overrides: { rowOf, pending, pick },
  lockedReason,
  disabled,
}: {
  entry: PermissionRow;
  role: TieredRole;
  overrides: ReturnType<typeof useRoleOverrides>;
  lockedReason: string | null;
  disabled: boolean;
}) {
  const row = rowOf(entry.permission);
  return (
    <Row
      size="compact"
      title={entry.label}
      meta={
        row.setApart || row.onRefused ? (
          <>
            {row.setApart ? (
              <span className="fr:text-accent-text">
                {ROLES_PAGE_WORDS.setForRole}
              </span>
            ) : null}
            {row.setApart && row.onRefused ? " · " : null}
            {row.onRefused ? ROLES_PAGE_WORDS.lockedOwn : null}
          </>
        ) : undefined
      }
      trailing={
        lockedReason ? (
          <LockedValue why={lockedReason}>{row.shown}</LockedValue>
        ) : (
          <SetApartPicker
            label={`${entry.label} for ${role.name}`}
            value={row.choice}
            shown={row.shown}
            setApart={row.setApart}
            options={row.options}
            disabled={disabled || pending === entry.permission}
            onPick={(choice) => pick(entry.permission, choice)}
          />
        )
      }
    />
  );
}

/** The override's value: what the role ends up with, marked in the chapter's colour when set apart. */
function SetApartPicker({
  label,
  value,
  shown,
  setApart,
  options,
  disabled,
  onPick,
}: {
  label: string;
  value: OverrideChoice;
  shown: string;
  setApart: boolean;
  options: readonly PickerOption<OverrideChoice>[];
  disabled: boolean;
  onPick: (choice: OverrideChoice) => void;
}) {
  const marked = options.map((option) =>
    option.value === value && setApart
      ? {
          ...option,
          lead: (
            <span
              aria-hidden="true"
              className="fr:block fr:size-dot fr:rounded-full fr:bg-accent-text"
            />
          ),
        }
      : option,
  );
  return (
    <Picker<OverrideChoice>
      size="chip"
      align="end"
      label={label}
      value={value}
      options={marked}
      says={() => shown}
      disabled={disabled}
      onChange={onPick}
    />
  );
}
