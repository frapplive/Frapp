import { useMemo, useState } from "react";
import { CHANNEL_ACCESS_LIST_MAX, LOCKED_WORDS, can } from "@repo/validation";
import { withAccessEntry, withoutAccessEntry } from "./channel-details-edit";
import { useChannels, useUpdateChannel } from "./use-chat";
import { useFrappClient } from "./use-frapp-client";

/**
 * A role's Channels (#5764): the channels whose who can see names this role,
 * picked from the role itself, the way Discord's role page lists the
 * channels a role opens. A channel's own Details (`channel-details-edit.ts`)
 * stays the other way in; both write the same `PATCH /v1/channels/{id}`
 * (`channels:manage`) with the whole list.
 *
 * Who can see only, never who can post: an officer giving a role a channel
 * means "they can read it". Add offers only channels that already have a
 * list, since naming a role on a channel open to everyone would close it to
 * everyone else. A channel whose list is this role alone keeps it: the API
 * refuses an empty list, and opening a channel up again is its own choice
 * in the channel's Details.
 *
 * Web's section is in `apps/web/frapp/settings/roles-role.tsx`, the phone's
 * in `apps/mobile/frapp/settings/roles-role.tsx`.
 */

/** The `channels:manage` permission the writes need. */
export const ROLE_CHANNELS_PERMISSION = "channels:manage";

export const ROLE_CHANNELS_WORDS = {
  title: "Channels",
  /** The Add row's dashed pill. */
  add: "Add a channel",
  /** The picker's name, for a screen reader and the phone's sheet. */
  addLabel: (role: string) => `Add a channel ${role} can see`,
  /** No channel names the role: it sees only what everyone sees. */
  none: "Only the channels open to everyone",
  remove: (channel: string, role: string) => `Remove ${role} from #${channel}`,
  /** The lock's hover word where the role is a list's last entry. */
  onlyOne: "Only role listed",
  /** A fresh read found the role is now its list's last entry. */
  lastEntry: (role: string, channel: string) =>
    `${role} is the only role on #${channel}`,
  /** Why the list is facts, without `channels:manage`. */
  viewOnly: LOCKED_WORDS.why,
  added: (role: string, channel: string) => `${role} can see #${channel}`,
  removed: (role: string, channel: string) =>
    `${role} can no longer see #${channel}`,
  failed: "Couldn't change who can see it",
  /** A fresh read found the channel opened to everyone since the list was drawn. */
  nowOpen: (channel: string) => `#${channel} is open to everyone now`,
} as const;

/** A `GET /v1/channels` row, as far as this section reads it. */
export interface RoleChannelSource {
  id: string;
  name: string;
  type: string;
  who_can_see?: readonly string[] | null;
  is_audit_log?: boolean | null;
}

/** One channel the role sees. */
export interface RoleChannelRow {
  id: string;
  name: string;
  /** The role is the list's only entry, so it can't come off (`onlyOne`). */
  onlyOne: boolean;
}

/** How a list names a role. */
export function roleAccessEntry(roleId: string): string {
  return `role:${roleId}`;
}

/**
 * A channel whose who can see is a list a write may change: a public or
 * listed channel, not a private one (its members decide), a DM, or the audit
 * log (everyone sees it), as the API's `forChannelUpdate` rules.
 */
function takesList(channel: RoleChannelSource): boolean {
  return (
    (channel.type === "PUBLIC" || channel.type === "ROLE_GATED") &&
    channel.is_audit_log !== true
  );
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name);

/** The channels whose who can see names the role, A to Z. */
export function roleChannelRows(
  channels: readonly RoleChannelSource[],
  roleId: string,
): RoleChannelRow[] {
  const entry = roleAccessEntry(roleId);
  return channels
    .filter((channel) => takesList(channel))
    .filter((channel) => channel.who_can_see?.includes(entry) === true)
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      onlyOne: (channel.who_can_see ?? []).length <= 1,
    }))
    .sort(byName);
}

/**
 * What Add offers: channels that already have a who can see list without
 * this role on it, A to Z. Never one open to everyone (`null`), which the
 * role would close to everyone else, nor a full list.
 */
export function roleChannelChoices(
  channels: readonly RoleChannelSource[],
  roleId: string,
): { value: string; label: string }[] {
  const entry = roleAccessEntry(roleId);
  return channels
    .filter((channel) => takesList(channel))
    .filter((channel) => {
      const list = channel.who_can_see;
      return (
        Array.isArray(list) &&
        list.length > 0 &&
        list.length < CHANNEL_ACCESS_LIST_MAX &&
        !list.includes(entry)
      );
    })
    .sort(byName)
    .map((channel) => ({ value: channel.id, label: channel.name }));
}

function asSources(data: unknown): RoleChannelSource[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (row): row is RoleChannelSource =>
      !!row &&
      typeof row === "object" &&
      typeof (row as { id?: unknown }).id === "string" &&
      typeof (row as { name?: unknown }).name === "string" &&
      typeof (row as { type?: unknown }).type === "string",
  );
}

/**
 * The section's reads and writes. `permissions` is the viewer's own set
 * (the roles page's `reach.held`); `tell` and `failed` are the app's toast.
 * Each write reads the channel again first and sends the whole list built
 * from that read, so a change another officer made since isn't undone.
 */
export function useRoleChannels(
  role: { id: string; name: string },
  {
    permissions,
    isOffline,
    tell,
    failed,
  }: {
    permissions: Iterable<string>;
    isOffline: boolean;
    tell: (line: string) => void;
    failed: (title: string, error: unknown) => void;
  },
) {
  const client = useFrappClient();
  const channelsQuery = useChannels();
  const update = useUpdateChannel();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const canManage = can(ROLE_CHANNELS_PERMISSION, [...permissions]);
  const sources = useMemo(
    () => asSources(channelsQuery.data),
    [channelsQuery.data],
  );
  const rows = useMemo(
    () => roleChannelRows(sources, role.id),
    [sources, role.id],
  );
  const choices = useMemo(
    () => (canManage ? roleChannelChoices(sources, role.id) : []),
    [canManage, sources, role.id],
  );
  const entry = roleAccessEntry(role.id);

  async function write(
    channelId: string,
    next: (list: readonly string[] | null) => string[] | null,
    done: string,
  ) {
    if (!canManage || isOffline || pending.has(channelId)) return;
    setPending((prev) => new Set(prev).add(channelId));
    try {
      const { data, error } = await client.GET("/v1/channels/{id}", {
        params: { path: { id: channelId } },
      });
      if (error) throw error;
      const fresh =
        (data as { who_can_see?: string[] | null } | undefined)?.who_can_see ??
        null;
      const list = next(fresh);
      if (list === null) return;
      await update.mutateAsync({ id: channelId, body: { who_can_see: list } });
      tell(done);
    } catch (error) {
      failed(ROLE_CHANNELS_WORDS.failed, error);
    } finally {
      setPending((prev) => {
        const after = new Set(prev);
        after.delete(channelId);
        return after;
      });
    }
  }

  return {
    loaded: channelsQuery.data !== undefined,
    canManage,
    writable: canManage && !isOffline,
    rows,
    choices,
    pending,
    /** Name the role on a listed channel's who can see. */
    add: (channelId: string) => {
      const name =
        sources.find((channel) => channel.id === channelId)?.name ?? "";
      return write(
        channelId,
        (fresh) => {
          // Opened to everyone since: naming the role would close it.
          if (fresh === null || fresh.length === 0) {
            tell(ROLE_CHANNELS_WORDS.nowOpen(name));
            return null;
          }
          if (fresh.includes(entry)) return null;
          return withAccessEntry(fresh, entry);
        },
        ROLE_CHANNELS_WORDS.added(role.name, name),
      );
    },
    /** Take the role off a channel's who can see; never its last entry. */
    remove: (channelId: string) => {
      const name =
        sources.find((channel) => channel.id === channelId)?.name ?? "";
      return write(
        channelId,
        (fresh) => {
          if (fresh === null || !fresh.includes(entry)) return null;
          const list = withoutAccessEntry(fresh, entry);
          if (list.length === 0) {
            tell(ROLE_CHANNELS_WORDS.lastEntry(role.name, name));
            return null;
          }
          return list;
        },
        ROLE_CHANNELS_WORDS.removed(role.name, name),
      );
    },
  };
}
