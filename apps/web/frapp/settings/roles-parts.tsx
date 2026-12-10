"use client";

import { ChevronLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  ROLES_PAGE_WORDS,
  permissionGroups,
  type RolesPageData,
} from "@repo/hooks/roles-page";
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
 * #7447): the way back and the view's own header, the name field that saves
 * on leaving it, the name dialog Add role and Add a tier open, and the
 * switches a tier or an outside role is edited with. The phone's are in
 * `apps/mobile/frapp/settings/roles-parts.tsx`.
 */

/** "What failed. Why.", one toast line. */
export function failed(title: string, error: unknown): void {
  toast({ line: `${title}. ${errorCopy(error)}` });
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
export function ViewSkeleton({ rows = 5 }: { rows?: number }) {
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
export function GoneLine({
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

/** One muted line: why nothing on this view can change, said once at the top. */
export function LockedLine({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-label fr:text-text-muted">
      {children}
    </p>
  );
}

/**
 * A name that saves on its own (rulebook § 9): on Enter or on leaving the
 * field, with a quiet "Saved"; Escape puts the old name back, and so does a
 * blank name or a failed save.
 */
export function NameField({
  value,
  maxLength,
  disabled,
  onSave,
}: {
  value: string;
  maxLength: number;
  disabled: boolean;
  /** Resolves once saved; a rejection puts the old name back. */
  onSave: (name: string) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  const [saved, setSaved] = useState(false);
  // A rename from elsewhere (or this one landing) starts the field over.
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = () => {
    const name = draft.trim();
    if (!name || name === value) {
      setDraft(value);
      return;
    }
    setSaved(false);
    onSave(name).then(
      () => setSaved(true),
      () => setDraft(value),
    );
  };
  return (
    <Field label={ROLES_PAGE_WORDS.name}>
      <TextField
        value={draft}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => {
          setSaved(false);
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(value);
            event.stopPropagation();
          }
        }}
      />
      <span
        aria-live="polite"
        className="fr:mt-1 fr:min-h-4 fr:px-1 fr:text-meta fr:text-text-muted"
      >
        {saved ? ROLES_PAGE_WORDS.saved : ""}
      </span>
    </Field>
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
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const close = (next: boolean) => {
    if (!next) setName("");
    onOpenChange(next);
  };
  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    setPending(true);
    void onAdd(trimmed).then((ok) => {
      setPending(false);
      if (ok) close(false);
    });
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
            pending={pending}
            unmet={name.trim() ? null : ROLES_PAGE_WORDS.needsName}
            onClick={submit}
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
          value={name}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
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
export function PermissionSwitches({
  holderName,
  extra,
  isOn,
  onToggle,
  lockedReason,
  rowLockedReason,
  pendingPermission,
  disabled,
}: {
  holderName: string;
  /** Strings the holder carries that the registry doesn't list. */
  extra: readonly string[];
  isOn: (permission: string) => boolean;
  onToggle: (permission: string, on: boolean) => void;
  /** Nothing here can change: said once above, and every switch is held. */
  lockedReason: string | null;
  rowLockedReason: (permission: string, on: boolean) => string | null;
  pendingPermission: string | null;
  /** Offline: held, without a reason on every row. */
  disabled: boolean;
}) {
  const isHidden = useIsPermissionHidden();
  const groups = permissionGroups(extra, isHidden);
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((row) => {
              const on = isOn(row.permission);
              const reason = lockedReason
                ? null
                : rowLockedReason(row.permission, on);
              const meta = reason
                ? `${ROLES_PAGE_WORDS.locked} · ${reason}`
                : undefined;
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
                      disabled={
                        disabled ||
                        Boolean(lockedReason) ||
                        reason !== null ||
                        pendingPermission === row.permission
                      }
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
