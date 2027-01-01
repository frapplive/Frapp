"use client";

import { notifyManager } from "@tanstack/react-query";
import { useState } from "react";

/** Something whose permissions are edited as a whole list: a role or a tier. */
export type PermissionHolder = {
  id: string;
  name: string;
  permissions: readonly string[];
};

/**
 * What was picked, shown from the tap until its own save settles. The saves
 * (`useUpdateRole`, `useUpdateRoleTier`) put their answer in the list they
 * change and settle once it is read again, so from then on the list is the
 * truth, whoever changed it since. A pick is cleared only by its own save: an
 * earlier one settling late leaves the later pick on screen.
 */
export function usePicks<T, K extends string = string>() {
  const [picks, setPicks] = useState<Partial<Record<K, { value: T }>>>({});
  return {
    picks,
    /** Shows `value` under `key`, and answers what clears it. */
    show: (key: K, value: T) => {
      const pick = { value };
      setPicks((was) => ({ ...was, [key]: pick }));
      // After the new list is drawn, so the old one never shows between.
      return () =>
        notifyManager.schedule(() =>
          setPicks((was) => {
            if (was[key] !== pick) return was;
            const rest = { ...was };
            delete rest[key];
            return rest;
          }),
        );
    },
  };
}

/**
 * Switch one permission on or off for a role or a tier, saved on click. Web's
 * Roles pages and module "Permissions" lists, and the phone's Roles screens
 * (#4074), all write through this, so every surface writes the same way.
 *
 * **What was picked is a correctness device here, not polish.** Each save
 * sends the whole list, so two quick flips on one holder that both started
 * from the server's copy would drop the first. Each flip starts from what the
 * last one sent (`usePicks`) until that save settles. A failed one snaps back
 * to the truth, and `onError` says so in the app's own words.
 */
export function usePermissionOverlay(
  save: (holder: PermissionHolder, next: string[]) => Promise<unknown>,
  onError: (
    holder: PermissionHolder,
    error: unknown,
    permission: string,
  ) => void,
) {
  const { picks, show } = usePicks<readonly string[]>();
  const [pending, setPending] = useState<{
    id: string;
    permission: string;
  } | null>(null);

  const permissionsOf = (holder: PermissionHolder): readonly string[] =>
    picks[holder.id]?.value ?? holder.permissions;

  async function toggle(
    holder: PermissionHolder,
    permission: string,
    held: boolean,
  ) {
    const current = permissionsOf(holder);
    const next = held
      ? current.filter((p) => p !== permission)
      : [...current, permission];

    const settled = show(holder.id, next);
    setPending({ id: holder.id, permission });
    try {
      await save(holder, next);
    } catch (error) {
      onError(holder, error, permission);
    } finally {
      settled();
      setPending(null);
    }
  }

  return { permissionsOf, toggle, pending };
}

/** One row's override on a role in a tier: on, off, or `null` for "the tier decides". */
export type Override = boolean | null;

/**
 * One role's overrides (#4072), one key per save, shown at once. Each pick
 * saves on its own, as one key of `permission_overrides`
 * (`PATCH /v1/roles/:id`), so two quick picks on different rows never
 * overwrite each other the way two whole-list writes could.
 *
 * A pick shows from the tap until its save settles (`usePicks`), and a failed
 * one snaps back to the truth.
 */
export function useOverrideOverlay(
  role: { id: string; permission_overrides: Record<string, boolean> },
  save: (permission: string, value: Override) => Promise<unknown>,
  onError: (error: unknown, permission: string) => void,
) {
  const { picks, show } = usePicks<Override>();
  const [pending, setPending] = useState<string | null>(null);

  const overrideOf = (permission: string): Override => {
    const pick = picks[permission];
    return pick ? pick.value : (role.permission_overrides[permission] ?? null);
  };

  async function set(permission: string, value: Override) {
    const settled = show(permission, value);
    setPending(permission);
    try {
      await save(permission, value);
    } catch (error) {
      onError(error, permission);
    } finally {
      settled();
      setPending(null);
    }
  }

  return { overrideOf, set, pending };
}
