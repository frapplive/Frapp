"use client";

import { ArrowDown, ArrowUp, ChevronLeft, Trash2 } from "lucide-react";
import { type ReactNode } from "react";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  permissionSwitchRow,
  useNameEntry,
  type PermissionSwitchesProps,
  type RolesMenuItem,
} from "@repo/hooks/roles-view-model";
import { useIsPermissionHidden } from "@repo/hooks";
import { CONTROL_WORDS, roleColorOrNull } from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

/*
 * The pieces Settings › Roles and permissions' views share on web (3F5,
 * #7447): the way back and the view's own header, the name dialog Add role and Add a tier open, and the
 * switches a tier or an outside role is edited with. The phone's are in
 * `apps/mobile/frapp/settings/roles-parts.tsx`.
 */

/** "What failed. Why.", one toast line. */
export function failed(title: string, error: unknown): void {
  toast({ line: `${title}. ${errorCopy(error)}` });
}

const MENU_ICONS = {
  moveUp: <ArrowUp />,
  moveDown: <ArrowDown />,
  delete: <Trash2 />,
} as const;

/** A tier's or a role's ⋯ entries, each with its icon. */
export function menuEntries(items: readonly RolesMenuItem[]): MenuEntry[] {
  return items.map((item) => {
    if (item === "separator") return item;
    const { kind, ...entry } = item;
    return { ...entry, icon: MENU_ICONS[kind] };
  });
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
}: {
  backTo: string;
  onBack: () => void;
  title?: string;
  lead?: ReactNode;
  menu?: readonly MenuEntry[];
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div>
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
          {backTo}
        </LinkButton>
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
    <EmptyLine action={<LinkButton onClick={onBack}>{backTo}</LinkButton>}>
      {`${ROLES_PAGE_WORDS.gone(what)}. ${ROLES_PAGE_WORDS.goneLine}`}
    </EmptyLine>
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  words: { title: string; body?: string; action: string };
  onConfirm: () => void;
  unmet?: string | null;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={words.title}
      line={words.body}
      actions={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button variant="danger" unmet={unmet} onClick={onConfirm}>
            {words.action}
          </Button>
        </>
      }
    />
  );
}

/** One muted line: why nothing on this view can change, said once at the top. */
export function LockedLine({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-label fr:text-text-muted">
      {children}
    </p>
  );
}

/**
 * Add role and Add a tier: a short question with one field, Add greyed
 * until it has a name. The thing is made at the bottom of its group, and
 * everything else is set on its own page after.
 */
export function NameDialog({
  open,
  onOpenChange,
  title,
  placeholder,
  maxLength,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  placeholder: string;
  maxLength: number;
  /** Resolves true once made, which closes the dialog. */
  onAdd: (name: string) => Promise<boolean>;
}) {
  const entry = useNameEntry(onAdd, () => onOpenChange(false));
  const close = (next: boolean) => {
    if (next) onOpenChange(true);
    else entry.close();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={title}
      actions={
        <>
          <Button variant="quiet" onClick={() => close(false)}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="main"
            pending={entry.pending}
            unmet={entry.unmet}
            onClick={entry.submit}
          >
            {ROLES_PAGE_WORDS.add}
          </Button>
        </>
      }
    >
      <Field label={ROLES_PAGE_WORDS.name}>
        <TextField
          size="base"
          autoFocus
          value={entry.name}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(event) => entry.setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") entry.submit();
          }}
        />
      </Field>
    </Dialog>
  );
}

/**
 * One switch per permission, grouped by place in the app (Zoho's grouped
 * switches, R15Settings), saved on the flip. A switch the viewer can't
 * change is greyed and its row says why ("Locked · Your own role does not
 * have this"), on the row itself as well as to a screen reader, since touch
 * has no hover.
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
              const { on, reason, meta, disabled } = permissionSwitchRow(
                props,
                row.permission,
              );
              return (
                <Row
                  key={row.permission}
                  size="compact"
                  title={
                    <span className={reason ? "fr:text-text-muted" : undefined}>
                      {row.label}
                    </span>
                  }
                  meta={meta}
                  trailing={
                    <Switch
                      label={`${row.label} for ${holderName}`}
                      aria-description={meta}
                      checked={on}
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
