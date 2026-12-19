"use client";

import { useMemo, useState } from "react";
import { usePermissionsCatalog, useRoles } from "@repo/hooks";
import {
  bulkVisibilityState,
  sharedRestriction,
  withVisibility,
  type BulkVisibilityState,
  type ChannelPatch,
} from "@repo/hooks/discord-import/bulk-visibility";
import {
  gateCatalog,
  gateHolders,
  gateOptions,
  type GateRole,
  type PermissionCatalogEntry,
} from "@repo/hooks/discord-import/gate-catalog";
import type { ChannelChoice } from "@repo/hooks/discord-import/mapping-issues";
import type { StagedChannel } from "@repo/hooks/discord-import/staged";
import { permissionLabel } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Checkbox } from "../../ui/checkbox";
import { Picker, type PickerOption } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../../ui/states";

export type Visibility = NonNullable<ChannelChoice["visibility"]>;
export type { ReadersOf } from "@repo/hooks/discord-import/mapping-issues";
import type { ReadersOf } from "@repo/hooks/discord-import/mapping-issues";

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  discord: "Same as Discord",
  chapter: "Whole chapter",
  restricted: "Restricted",
};

/** The answers a "Who can read" picker offers; Same as Discord only where it means something. */
export function visibilityOptions(
  offersDiscord: boolean,
): PickerOption<Visibility>[] {
  return [
    ...(offersDiscord
      ? [{ value: "discord" as const, label: VISIBILITY_LABELS.discord }]
      : []),
    { value: "chapter", label: VISIBILITY_LABELS.chapter },
    { value: "restricted", label: VISIBILITY_LABELS.restricted },
  ];
}

/** What a restricted channel can be gated on, and who holds each option. */
export interface PermissionSource {
  catalog: PermissionCatalogEntry[];
  /** Undefined until the roles load, so no option claims "no role holds this". */
  holders: ReadonlyMap<string, readonly string[]> | undefined;
  loading: boolean;
  /**
   * Only with no data: a refetch that fails while the list is open would
   * otherwise swap a known set of permissions for an error, mid-mapping.
   */
  unavailable: boolean;
}

export function usePermissionSource(): PermissionSource {
  const catalogQuery = usePermissionsCatalog();
  const rolesQuery = useRoles();
  const system = useMemo(
    () =>
      Array.isArray(catalogQuery.data)
        ? (catalogQuery.data as PermissionCatalogEntry[])
        : [],
    [catalogQuery.data],
  );
  const roles = useMemo(
    () =>
      Array.isArray(rolesQuery.data) ? (rolesQuery.data as GateRole[]) : [],
    [rolesQuery.data],
  );
  const catalog = useMemo(() => gateCatalog(system, roles), [system, roles]);
  const rolesLoaded = rolesQuery.data !== undefined;
  const holders = useMemo(
    () => (rolesLoaded ? gateHolders(roles) : undefined),
    [roles, rolesLoaded],
  );
  return {
    catalog,
    holders,
    loading: catalogQuery.isPending,
    unavailable: catalogQuery.isError && catalogQuery.data === undefined,
  };
}

/**
 * The permissions a member needs one of to read a restricted channel, each
 * with the roles that hold it. A selected permission the catalog lacks is
 * listed too. Offline, a list that is loading or failed says offline rather
 * than blaming a permission nobody checked (#2267).
 */
export function PermissionList({
  source,
  selected,
  onToggle,
}: {
  source: PermissionSource;
  selected: ReadonlySet<string>;
  onToggle: (permission: string) => void;
}) {
  const { isOffline } = useNetwork();
  if (isOffline && (source.unavailable || source.loading)) {
    return (
      <Group>
        <EmptyLine>
          Can&apos;t load the permission list while offline. Existing selections
          are unaffected; reconnect to change them.
        </EmptyLine>
      </Group>
    );
  }
  if (source.unavailable) {
    return (
      <Group>
        <EmptyLine>
          Couldn&apos;t load the permission list, which needs a role that can
          see the full directory. Your current selections are unaffected.
        </EmptyLine>
      </Group>
    );
  }
  if (source.loading) {
    return (
      <Skeleton label="Loading permissions">
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
  return (
    <Group>
      {gateOptions(source.catalog, selected).map((entry) => {
        const roles = source.holders?.get(entry.permission) ?? [];
        return (
          <Row
            key={entry.permission}
            size="compact"
            title={
              <Checkbox
                track="channels-visibility: permission label"
                checked={selected.has(entry.permission)}
                onCheckedChange={() => onToggle(entry.permission)}
              >
                {permissionLabel(entry.permission)}
              </Checkbox>
            }
            meta={
              source.holders
                ? roles.length > 0
                  ? roles.join(", ")
                  : "no role holds this"
                : undefined
            }
          />
        );
      })}
    </Group>
  );
}

export interface BulkVisibility {
  /** What the channels in reach share now, or null when none is new. */
  state: BulkVisibilityState | null;
  /** This control's permission list is open. */
  restricting: boolean;
  /** Opens or shuts the list while the channels are restricted. */
  toggleList: () => void;
  permissions: ReadonlySet<string>;
  choose: (value: Visibility) => void;
  toggle: (permission: string) => void;
}

/**
 * One "Who can read" control over many channels. It shows what the channels
 * in reach hold now, read off the choices, so a pick visibly sticks and a
 * row changed by hand turns it to Mixed. Restricted applies at once, keeps a
 * channel already restricted on its own permissions, and opens a list that
 * sets every channel to what it shows on each tick. The list stays shut for
 * a restriction made elsewhere ("Permissions" opens it) and closes once the
 * channels stop being restricted.
 */
export function useBulkVisibility(
  targets: readonly StagedChannel[],
  choices: Record<string, ChannelChoice>,
  readersOf: ReadersOf,
  apply: (patch: ChannelPatch) => void,
): BulkVisibility {
  const [picked, setPicked] = useState(false);
  const permissions = sharedRestriction(targets, choices);
  const state = bulkVisibilityState(targets, choices, readersOf);
  // Adjusting state while rendering: the list reopens only on a pick of its own.
  if (picked && state !== "restricted") setPicked(false);
  return {
    state,
    restricting: picked && state === "restricted",
    toggleList: () => setPicked(!picked),
    permissions,
    choose(value) {
      if (value === "restricted") {
        setPicked(true);
        apply(withVisibility("restricted", permissions, readersOf, true));
      } else {
        setPicked(false);
        apply(withVisibility(value, new Set(), readersOf));
      }
    },
    toggle(permission) {
      const next = new Set(permissions);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      apply(withVisibility("restricted", next, readersOf));
    },
  };
}

/**
 * The picker of a bulk control. Mixed and unset are states, never choices:
 * the pill says them, the list offers only answers.
 */
export function BulkVisibilityPicker({
  label,
  scope,
  bulk,
  offersDiscord,
  size = "small",
}: {
  label: string;
  /** Names the Permissions button: "every new channel", a category's. */
  scope: string;
  bulk: BulkVisibility;
  /** Some channel in scope was private in Discord with its readers known. */
  offersDiscord: boolean;
  size?: "small" | "chip";
}) {
  const state = bulk.state;
  const answer =
    state === "discord" || state === "chapter" || state === "restricted"
      ? state
      : null;
  return (
    <>
      {state === "restricted" ? (
        <LinkButton
          size="meta"
          onClick={bulk.toggleList}
          aria-expanded={bulk.restricting}
          aria-label={`Permissions for ${scope}`}
        >
          Permissions
        </LinkButton>
      ) : null}
      <Picker
        label={label}
        value={answer}
        onChange={bulk.choose}
        options={visibilityOptions(offersDiscord)}
        disabled={state === null}
        size={size}
        align="end"
        placeholder={
          state === "mixed"
            ? "Mixed"
            : state === "unset"
              ? "Choose…"
              : "No new channels"
        }
      />
    </>
  );
}

/** The permission list a bulk control opens, under its own heading. */
export function BulkRestrictPanel({
  scope,
  bulk,
  source,
}: {
  scope: string;
  bulk: BulkVisibility;
  source: PermissionSource;
}) {
  if (!bulk.restricting) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={`Restrict ${scope}`} />
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        A member needs at least one of these permissions to read them.
      </p>
      <PermissionList
        source={source}
        selected={bulk.permissions}
        onToggle={bulk.toggle}
      />
    </section>
  );
}
