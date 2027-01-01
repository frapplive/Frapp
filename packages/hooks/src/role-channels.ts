import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CHANNEL_ACCESS_LIST_MAX, LOCKED_WORDS, can } from "@repo/validation";
import { takesChannelAccessLists } from "./channel-access";
import { withAccessEntry, withoutAccessEntry } from "./channel-details-edit";
import { CHANNEL_LIST_KEY } from "./channel-list-key";
import { ACCESS_WORDS } from "./resource-access";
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
 * A channel the role sees through its tier (`tier:<id>`) is listed too, as
 * a fact: taking the role off it is the tier's choice, on the channel. The
 * list is read from `GET /v1/channels`, which holds only the channels the
 * viewer can read, so a listed channel the viewer isn't on is missing for
 * anyone but a `*` holder; the empty line says so rather than claiming the
 * role sees only open channels.
 *
 * Web's section is in `apps/web/frapp/settings/roles-role.tsx`, the phone's
 * in `apps/mobile/frapp/settings/roles-role.tsx`.
 */

/** The `channels:manage` permission the writes need. */
const ROLE_CHANNELS_PERMISSION = "channels:manage";

export const ROLE_CHANNELS_WORDS = {
  title: "Channels",
  /** The Add row's dashed pill. */
  add: "Add a channel",
  /** The picker's name, for a screen reader and the phone's sheet. */
  addLabel: (role: string) => `Add a channel ${role} can see`,
  /**
   * No channel the viewer can read names the role. Only a `*` holder reads
   * every channel, so only they are told the role sees just the open ones.
   */
  none: (seesAll: boolean) =>
    seesAll
      ? "Only the channels open to everyone"
      : "None among the channels you can see",
  /** The wildcard role (the President's) reads every channel. */
  everyChannel: "Every channel",
  /** A row the role reaches through its tier, not its own entry. */
  throughTier: "Through its tier",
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
  failed: ACCESS_WORDS.cantSave,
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
  /** Seen through its tier's entry only: a fact, with no Remove. */
  throughTier: boolean;
}

/** How a list names a role. */
export function roleAccessEntry(roleId: string): string {
  return `role:${roleId}`;
}

/** How a list names a tier: every role in it. */
function tierAccessEntry(tierId: string): string {
  return `tier:${tierId}`;
}

/**
 * A channel whose who can see is a list a write may change: a public or
 * listed channel, not a private one, a DM, or the audit log, as the API's
 * `forChannelUpdate` rules (`takesChannelAccessLists`, shared with a
 * channel's Details and category access).
 */
function takesList(channel: RoleChannelSource): boolean {
  return takesChannelAccessLists(channel);
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name);

/**
 * The channels whose who can see names the role, or its tier, A to Z. One
 * that names the role itself can come off; one it reaches only through its
 * tier is a fact.
 */
export function roleChannelRows(
  channels: readonly RoleChannelSource[],
  roleId: string,
  tierId: string | null = null,
): RoleChannelRow[] {
  const entry = roleAccessEntry(roleId);
  const tierEntry = tierId ? tierAccessEntry(tierId) : null;
  return channels
    .filter((channel) => takesList(channel))
    .flatMap((channel) => {
      const list = channel.who_can_see ?? [];
      const named = list.includes(entry);
      const viaTier = tierEntry !== null && list.includes(tierEntry);
      if (!named && !viaTier) return [];
      return [
        {
          id: channel.id,
          name: channel.name,
          onlyOne: named && list.length <= 1,
          throughTier: !named,
        },
      ];
    })
    .sort(byName);
}

/**
 * What Add offers: channels that already have a who can see list naming
 * neither this role nor its tier, A to Z. Never one open to everyone
 * (`null`), which the role would close to everyone else, nor a full list.
 */
export function roleChannelChoices(
  channels: readonly RoleChannelSource[],
  roleId: string,
  tierId: string | null = null,
): { value: string; label: string }[] {
  const entry = roleAccessEntry(roleId);
  const tierEntry = tierId ? tierAccessEntry(tierId) : null;
  return channels
    .filter((channel) => takesList(channel))
    .filter((channel) => {
      const list = channel.who_can_see;
      return (
        Array.isArray(list) &&
        list.length > 0 &&
        list.length < CHANNEL_ACCESS_LIST_MAX &&
        !list.includes(entry) &&
        (tierEntry === null || !list.includes(tierEntry))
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
  role: { id: string; name: string; tier_id?: string | null },
  {
    permissions,
    isOffline,
    tell,
    failed,
    wildcard = false,
    lockedReason = null,
  }: {
    permissions: Iterable<string>;
    isOffline: boolean;
    tell: (line: string) => void;
    failed: (title: string, error: unknown) => void;
    /** The role holds `*` (the President's): it reads every channel. */
    wildcard?: boolean;
    /** The page's lock on this role (above the viewer's rank, say). */
    lockedReason?: string | null;
  },
) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const channelsQuery = useChannels();
  const update = useUpdateChannel();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const held = [...permissions];
  const seesAll = held.includes("*");
  // A locked role's channels are facts, like the rest of its page, and the
  // wildcard role has nothing to add or remove.
  const canManage =
    can(ROLE_CHANNELS_PERMISSION, held) && !wildcard && !lockedReason;
  const tierId = role.tier_id ?? null;
  const sources = useMemo(
    () => asSources(channelsQuery.data),
    [channelsQuery.data],
  );
  const rows = useMemo(
    () => (wildcard ? [] : roleChannelRows(sources, role.id, tierId)),
    [wildcard, sources, role.id, tierId],
  );
  const choices = useMemo(
    () => (canManage ? roleChannelChoices(sources, role.id, tierId) : []),
    [canManage, sources, role.id, tierId],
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
      if (list === null) {
        // What was drawn is stale (another officer changed the list): read
        // it again so the row and the picker show what is true.
        void queryClient.invalidateQueries({ queryKey: CHANNEL_LIST_KEY });
        return;
      }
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
    wildcard,
    /** Why the rows are facts: the page's lock, else the viewer's role. */
    viewOnlyWhy: lockedReason ?? ROLE_CHANNELS_WORDS.viewOnly,
    /** The empty line, true for what this viewer can read. */
    none: ROLE_CHANNELS_WORDS.none(seesAll),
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
