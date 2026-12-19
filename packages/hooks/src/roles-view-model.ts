import { useState } from "react";
import {
  ROLES_PAGE_WORDS,
  roleHoldersValue,
  type RolesPageData,
} from "./roles-page";

/*
 * Settings › Roles and permissions (3F5, #7447): the logic web's views
 * (`apps/web/frapp/settings/roles-*.tsx`) and the phone's screens
 * (`apps/mobile/frapp/settings/roles-*.tsx`) both run under their drawing,
 * so the two can't drift. Each app keeps its own toast, icons and
 * navigation and hands them in.
 */

/** "What failed. Why.", said the app's own way (its toast). */
export type RolesFailed = (title: string, error: unknown) => void;

/**
 * One entry of a tier's or a role's ⋯, before the app gives it its icon:
 * `kind` names which icon. A separator sits only between two entries.
 */
export type RolesMenuItem =
  | "separator"
  | {
      kind: "moveUp" | "moveDown" | "delete";
      label: string;
      track?: string;
      onSelect: () => void;
      disabled: boolean;
      detail?: string;
      danger?: boolean;
    }
  | RolesMoveToItem;

/**
 * A role row's Move to: the places it can go, its own left out and a tier
 * the caller can't reach never listed. Web opens them beside the row as a
 * submenu, the phone in a sheet titled Move to.
 */
export type RolesMoveToItem = {
  kind: "moveTo";
  label: string;
  disabled: boolean;
  choices: readonly RolesMoveChoice[];
  detail?: never;
  danger?: never;
};

/** One place a role can move to: a tier, or outside the tiers. */
export type RolesMoveChoice = {
  key: string;
  label: string;
  onSelect: () => void;
};

/** Move up and Move down where offered, then a separator and the removal. */
export function rolesMenu(
  steps: readonly RolesMenuItem[],
  removal: readonly RolesMenuItem[],
): RolesMenuItem[] {
  return [
    ...steps,
    ...(steps.length > 0 && removal.length > 0 ? ["separator" as const] : []),
    ...removal,
  ];
}

/**
 * Where a tier's or a role's view stands before it can draw the thing:
 * still loading, the list it lives in failed with nothing kept, or the
 * address names one that isn't there.
 */
export function rolesViewState(
  data: Pick<RolesPageData, "rolesQuery" | "tiersQuery">,
  /** Whose read must have answered: the role's list, or the tiers. */
  list: "roles" | "tiers",
  found: boolean,
): "loading" | "failed" | "gone" | "ready" {
  const { rolesQuery, tiersQuery } = data;
  if (rolesQuery.isPending || tiersQuery.isPending) return "loading";
  const kept = list === "roles" ? rolesQuery.data : tiersQuery.data;
  if (!kept && (rolesQuery.isError || tiersQuery.isError)) return "failed";
  return found ? "ready" : "gone";
}

/** A role's value on any row that lists it: its one holder, how many, or None. */
export function roleRowValue(data: RolesPageData, roleId: string): string {
  return roleHoldersValue(
    data.memberCounts ? (data.memberCounts.get(roleId) ?? 0) : null,
    data.holders.get(roleId) ?? [],
  );
}

/** What `PermissionSwitches` takes, the same on web and the phone. */
export type PermissionSwitchesProps = {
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
};

/**
 * One switch's row: whether it is on, why the viewer can't flip it, and
 * whether it is held. A switch the viewer can't flip is drawn as a fact, On
 * or Off with a lock whose word is `locked` (the view's reason, else the
 * row's; Paul, 2026-12-14, a fact is not a control). `disabled` is only the
 * moment's hold: offline, or its own save on the way.
 */
export function permissionSwitchRow(
  props: Pick<
    PermissionSwitchesProps,
    | "isOn"
    | "lockedReason"
    | "rowLockedReason"
    | "pendingPermission"
    | "disabled"
  >,
  permission: string,
): {
  on: boolean;
  locked: string | null;
  disabled: boolean;
} {
  const on = props.isOn(permission);
  return {
    on,
    locked: props.lockedReason ?? props.rowLockedReason(permission, on),
    disabled: props.disabled || props.pendingPermission === permission,
  };
}

/**
 * Add role and Add a tier's one field: Add stays greyed until there is a
 * name, a second press while one is being made does nothing, and closing
 * clears the name. `onAdd` resolves true once made, which closes the dialog
 * (`onClose`, the app's own).
 */
export function useNameEntry(
  onAdd: (name: string) => Promise<boolean>,
  onClose: () => void,
) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const close = () => {
    setName("");
    onClose();
  };
  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    setPending(true);
    void onAdd(trimmed).then((ok) => {
      setPending(false);
      if (ok) close();
    });
  };
  return {
    name,
    setName,
    pending,
    submit,
    close,
    unmet: name.trim() ? null : ROLES_PAGE_WORDS.needsName,
  };
}
