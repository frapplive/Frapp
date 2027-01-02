"use client";

import { type ReactNode } from "react";
import { failureLine } from "@repo/hooks/error-copy";
import { ROLES_PAGE_WORDS, type RolesPageData } from "@repo/hooks/roles-page";
import { type PermissionRow, type TieredRole } from "@repo/hooks/role-tiers";
import {
  permissionSwitchRow,
  roleRowValue,
  type PermissionSwitchesProps,
  type RolesMenuItem,
} from "@repo/hooks/roles-view-model";
import { CONTROL_WORDS, type PermissionGroup } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { RoleDot } from "@repo/ui/web/role-dot";
import { Dialog } from "@repo/ui/web/dialog";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { errorToast } from "@repo/ui/web/toast";
import { TwoColumns } from "../ui/two-columns";
import { SkeletonSection } from "./skeleton-section";
import { useWayBack } from "./use-levels";

/*
 * The pieces Settings › Roles and permissions' views share on web (3F5,
 * #7447): the way back and the view's own header, a role's row, and the
 * columns and switches a tier or a role is edited in. The phone's are in
 * `apps/mobile/frapp/settings/roles-parts.tsx`.
 */

/** "What failed. Why.", one toast line. */
export function failed(title: string, error: unknown): void {
  errorToast({
    line: failureLine(error, title),
    track: "roles-parts: title",
  });
}

const MENU_ICONS = {
  moveUp: "arrowUp",
  moveDown: "arrowDown",
  delete: "delete",
} as const;

/**
 * A tier's or a role's ⋯ entries, each with its icon. A role row's Move to
 * opens its places beside it, each with the tier symbol.
 */
export function menuEntries(items: readonly RolesMenuItem[]): MenuEntry[] {
  return items.map((item) => {
    if (item === "separator") return item;
    if (item.kind === "moveTo") {
      return {
        label: item.label,
        track: "roles-parts: item label",
        icon: "tier",
        disabled: item.disabled,
        onSelect: () => undefined,
        submenu: item.choices.map((choice) => ({
          label: choice.label,
          track: "roles-parts: choice label",
          icon: "tier",
          onSelect: choice.onSelect,
        })),
      };
    }
    const { kind, ...entry } = item;
    return { ...entry, icon: MENU_ICONS[kind] };
  });
}

/**
 * A role's row, on the page's tiers and a tier's Roles in this tier: its
 * colour, its name and who holds it. A right click opens a menu for a role
 * the caller can change (Move up, Move down, Move to, Delete role;
 * `useRoleRowMenus`), whose actions the role's own page has too. The phone's is
 * `RoleRow` in `apps/mobile/frapp/settings/roles-parts.tsx`.
 */
export function RoleRow({
  data,
  role,
  menu,
  onOpen,
}: {
  data: RolesPageData;
  role: TieredRole;
  menu: readonly MenuEntry[];
  onOpen: () => void;
}) {
  const value = roleRowValue(data, role.id);
  return (
    <Row
      size="base"
      lead={<RoleDot color={data.hues.get(role.id)} />}
      title={role.name}
      onOpen={onOpen}
      menu={menu}
      menuLabel={ROLES_PAGE_WORDS.moreFor(role.name)}
      value={value}
    />
  );
}

/**
 * The top of a view opened inside the window: Back to where it came from,
 * then its name with its ⋯ at the trailing edge (the board's breadcrumb
 * and ⋯, which the window's own title bar can't carry).
 */
export function ViewHead({
  backTo,
  onBack,
  title,
  lead,
  menu,
  action,
}: {
  backTo: string;
  onBack: () => void;
  title?: string;
  lead?: ReactNode;
  menu?: readonly MenuEntry[];
  /** The view's one worded action, at the title's right: "Add people". */
  action?: ReactNode;
}) {
  const back = useWayBack({ to: backTo, onBack });
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div>
        <LinkButton
          label={back.to}
          symbol="back"
          track="roles-parts: back to"
          onClick={back.onBack}
        />
      </div>
      {title ? (
        <div className="fr:flex fr:min-h-control fr:items-center fr:gap-2.5">
          {lead}
          <h2 className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-title fr:font-semibold fr:text-text">
            {title}
          </h2>
          {menu && menu.length > 0 ? (
            <MoreMenu
              label={ROLES_PAGE_WORDS.moreFor(title)}
              entries={menu}
              size="small"
            />
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}

/** A tier or a role loading: what it is, beside what it can do. */
function ViewSkeleton() {
  return (
    <Skeleton label={ROLES_PAGE_WORDS.title}>
      <TwoColumns
        first={<SkeletonSection headed={false} rows={5} />}
        side={<SkeletonSection rows={5} />}
      />
    </Skeleton>
  );
}

/** The roles and tiers didn't load: what failed, and Try again. */
export function RolesLoadFailed({ data }: { data: RolesPageData }) {
  return (
    <ErrorCard
      title={ROLES_PAGE_WORDS.loadFailed}
      error={data.rolesQuery.error ?? data.tiersQuery.error}
      onRetry={() => {
        void data.rolesQuery.refetch();
        void data.tiersQuery.refetch();
      }}
    />
  );
}

/** A tier or a role an address named that isn't there: one line and a way back. */
function GoneLine({
  what,
  backTo,
  onBack,
}: {
  what: string;
  backTo: string;
  onBack: () => void;
}) {
  return (
    <EmptyLine
      line={`${ROLES_PAGE_WORDS.gone(what)}. ${ROLES_PAGE_WORDS.goneLine}`}
      action={
        <LinkButton
          label={backTo}
          track="roles-parts: back to"
          onClick={onBack}
        />
      }
    />
  );
}

/**
 * A tier's or a role's view that can't draw its thing yet (`rolesViewState`):
 * its head, then the skeleton, what failed, or that it's gone.
 */
export function ViewFallback({
  state,
  data,
  head,
  what,
  onBack,
}: {
  state: "loading" | "failed" | "gone" | "ready";
  data: RolesPageData;
  head: ReactNode;
  what: string;
  onBack: () => void;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {head}
      {state === "loading" ? (
        <ViewSkeleton />
      ) : state === "failed" ? (
        <RolesLoadFailed data={data} />
      ) : (
        <GoneLine what={what} backTo={ROLES_PAGE_WORDS.title} onBack={onBack} />
      )}
    </div>
  );
}

/**
 * Delete's question, naming what goes: Cancel, or the red answer. Settings'
 * other removals ask with it too (a code, the logo: #7900); `unmet` holds
 * the answer while it can't be done (offline).
 */
export function ConfirmDelete({
  open,
  onOpenChange,
  words,
  onConfirm,
  unmet,
  pending = false,
  track,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  words: { title: string; body?: string; action: string };
  onConfirm: () => void;
  unmet?: string | null;
  /** The answer is on its way: the question stays up until it lands. */
  pending?: boolean;
  /** What is asked, in the record: "council-form: replace link". */
  track?: string;
}) {
  return (
    <Dialog
      track={track ?? "roles-parts: words title"}
      open={open}
      onOpenChange={onOpenChange}
      busy={pending}
      title={words.title}
      line={words.body}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            pending={pending}
            onClick={() => onOpenChange(false)}
          />
          <Button
            label={words.action}
            track={track ? `${track}, confirmed` : "roles-parts: words action"}
            variant="danger"
            pending={pending}
            unmet={unmet}
            onClick={onConfirm}
          />
        </>
      }
    />
  );
}

/**
 * The groups of a holder's permissions that stand beside what it is, and the
 * ones that go on under it: as many beside as leaves the two about as tall.
 * `about` is how tall what it is stands, in rows, as a page of it usually is:
 * the page's own, read late or changed, would move a group across under the
 * reader.
 */
export function besideAndUnder<Group extends { entries: readonly unknown[] }>(
  groups: readonly Group[],
  about: number,
): [beside: Group[], under: Group[]] {
  // A heading and the room over it are a row more.
  const tall = (group: Group) => group.entries.length + 1;
  const half = groups.reduce((sum, group) => sum + tall(group), about) / 2;
  let filled = 0;
  const at = groups.findIndex((group) => {
    // The one the middle falls in goes where more of it is.
    if (filled + tall(group) / 2 > half) return true;
    filled += tall(group);
    return false;
  });
  return at < 0 ? [[...groups], []] : [groups.slice(0, at), groups.slice(at)];
}

/**
 * A tier's or a role's page: what it is, and what it can do, one row per
 * permission grouped by place in the app (Zoho's grouped switches,
 * R15Settings).
 */
export function PermissionColumns({
  about,
  aboutRows,
  groups,
  row,
}: {
  about: ReactNode;
  /** About how tall `about` is, in rows (`besideAndUnder`). */
  aboutRows: number;
  groups: readonly PermissionGroup<PermissionRow>[];
  row: (entry: PermissionRow) => ReactNode;
}) {
  const [side, rest] = besideAndUnder(groups, aboutRows);
  const section = (group: PermissionGroup<PermissionRow>) => (
    <section key={group.label} className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={group.label} />
      <Group>{group.entries.map(row)}</Group>
    </section>
  );
  return (
    <TwoColumns
      first={about}
      side={side.map(section)}
      rest={rest.length > 0 ? rest.map(section) : null}
    />
  );
}

/**
 * A permission's switch, saved on the flip. One the viewer can't change is a
 * fact, On or Off with a lock whose word says why (Paul, 2026-12-14), never
 * greyed.
 */
export function PermissionSwitchRow({
  entry,
  switches,
}: {
  entry: PermissionRow;
  switches: PermissionSwitchesProps;
}) {
  const { on, locked, disabled } = permissionSwitchRow(
    switches,
    entry.permission,
  );
  return (
    <Row
      size="compact"
      title={entry.label}
      trailing={
        <Switch
          track="roles-parts: row label"
          label={`${entry.label} for ${switches.holderName}`}
          checked={on}
          locked={locked}
          disabled={disabled}
          onCheckedChange={() => switches.onToggle(entry.permission, on)}
        />
      }
    />
  );
}
