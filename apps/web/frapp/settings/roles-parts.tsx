"use client";

import { type ReactNode } from "react";
import { failureLine } from "@repo/hooks/error-copy";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import { type TieredRole } from "@repo/hooks/role-tiers";
import {
  permissionSwitchRow,
  roleRowValue,
  type PermissionSwitchesProps,
  type RolesMenuItem,
} from "@repo/hooks/roles-view-model";
import { useIsPermissionHidden } from "@repo/hooks";
import { CONTROL_WORDS, roleColorOrNull } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "../ui/toast";
import { RowValue } from "./notifications-page";

/*
 * The pieces Settings › Roles and permissions' views share on web (3F5,
 * #7447): the way back and the view's own header, a role's row, and the
 * switches a tier or an outside role is edited with. The phone's are in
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
  moveUp: <Symbol name="arrowUp" />,
  moveDown: <Symbol name="arrowDown" />,
  delete: <Symbol name="delete" />,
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
        icon: <Symbol name="tier" />,
        disabled: item.disabled,
        onSelect: () => undefined,
        submenu: item.choices.map((choice) => ({
          label: choice.label,
          track: "roles-parts: choice label",
          icon: <Symbol name="tier" />,
          onSelect: choice.onSelect,
        })),
      };
    }
    const { kind, ...entry } = item;
    return { ...entry, icon: MENU_ICONS[kind] };
  });
}

/** What says a row opens a page. */
export const opens = (
  <Symbol name="open" size="small" className="fr:text-text-faint" />
);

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
      lead={<ColorDot hex={data.hues.get(role.id)} />}
      title={role.name}
      onOpen={onOpen}
      menu={menu}
      menuLabel={ROLES_PAGE_WORDS.moreFor(role.name)}
      trailing={
        <>
          {value ? <RowValue>{value}</RowValue> : null}
          {opens}
        </>
      }
    />
  );
}

/** A role's colour, as the dot before its name: its own, else a derived one. */
export function ColorDot({ hex }: { hex: string | null | undefined }) {
  const paint = roleColorOrNull(hex);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
        paint ? null : "fr:border fr:border-line",
      )}
      style={paint ? { backgroundColor: paint } : undefined}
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
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div>
        <LinkButton
          label={backTo}
          symbol="back"
          track="roles-parts: back to"
          onClick={onBack}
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

/** A loading view, in the loaded shape: a field, then a group of rows. */
function ViewSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Skeleton label={ROLES_PAGE_WORDS.title}>
      <Group>
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} lead="none" size="compact" />
        ))}
      </Group>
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
  const change = (next: boolean) => {
    if (next || !pending) onOpenChange(next);
  };
  return (
    <Dialog
      track={track ?? "roles-parts: words title"}
      open={open}
      onOpenChange={change}
      title={words.title}
      line={words.body}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={() => change(false)}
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
 * One switch per permission, grouped by place in the app (Zoho's grouped
 * switches, R15Settings), saved on the flip. A switch the viewer can't
 * change is a fact, On or Off with a lock whose word says why (Paul,
 * 2026-12-14), never greyed.
 */
export function PermissionSwitches(props: PermissionSwitchesProps) {
  const { holderName, extra, onToggle } = props;
  const isHidden = useIsPermissionHidden();
  const groups = permissionGroups(extra, isHidden);
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((row) => {
              const { on, locked, disabled } = permissionSwitchRow(
                props,
                row.permission,
              );
              return (
                <Row
                  key={row.permission}
                  size="compact"
                  title={row.label}
                  trailing={
                    <Switch
                      track="roles-parts: row label"
                      label={`${row.label} for ${holderName}`}
                      checked={on}
                      locked={locked}
                      disabled={disabled}
                      onCheckedChange={() => onToggle(row.permission, on)}
                    />
                  }
                />
              );
            })}
          </Group>
        </section>
      ))}
    </>
  );
}
