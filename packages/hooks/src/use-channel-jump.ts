"use client";

import { useMemo } from "react";
import {
  channelJumpLists,
  channelsThatLookUnread,
  jumpableChannels,
  type JumpChannel,
} from "./channel-jump";
import {
  quietsPlainUnread,
  sidebarUnreadCounts,
  unreadStylingMutedIds,
  type SidebarUnreadCounts,
} from "./channel-sidebar";
import {
  useCategories,
  useChannelNotificationPreferences,
  useChannelUnreadCounts,
  useChannels,
} from "./use-chat";

/**
 * Jump to a channel's lists and per-row facts (#6053), for web's Find and the
 * phone's Search; the rules are `channel-jump.ts`.
 */
export interface ChannelJump<C extends JumpChannel = JumpChannel> {
  /** Every channel a member can jump to. */
  channels: C[];
  /**
   * The same channels with their category's name, the rows a search's
   * Channels group takes (`buildFindResults`), so its hint matches the jump
   * rows'.
   */
  findChannels: (C & { category: string | undefined })[];
  unread: C[];
  recent: C[];
  /** The unread counts are known (not loading, not failed). */
  countsKnown: boolean;
  /** The server's counts for a channel, for its row's weight and count. */
  countsFor: (channelId: string) => SidebarUnreadCounts | undefined;
  /** Whether a channel's row reads unread (bold). */
  looksUnread: (channelId: string) => boolean;
  /** Whether the member muted the channel, by the levels the rows read. */
  isMuted: (channelId: string) => boolean;
  /** A channel's category name, its row's hint. */
  categoryOf: (channel: JumpChannel) => string | undefined;
}

/**
 * The mute levels as a client's rows read them for unread styling: the known
 * muted channels (the mute mark) and whether a channel's plain unread draws
 * quiet. The phone's `useShownMuteLevels` has this shape.
 */
export interface UnreadStylingLevels {
  mutedIds: ReadonlySet<string> | undefined;
  quiets: (channelId: string) => boolean;
}

/**
 * The lists and the per-row facts. Channels, unread counts and notification
 * levels are reads the shell keeps warm on every route; the categories are
 * warm only while chat is open, so elsewhere opening Find reads them once
 * (cached for a minute), and the hints fill in when it answers.
 *
 * `styling` is the levels the caller's rows read, so the unread order and the
 * mute mark agree with them; without it, the hook reads the levels itself.
 */
export function useChannelJump(
  recentIds: readonly string[],
  styling?: UnreadStylingLevels,
): ChannelJump {
  const channelsQuery = useChannels();
  const unreadQuery = useChannelUnreadCounts();
  const levelsQuery = useChannelNotificationPreferences();
  const categoriesQuery = useCategories();

  const channels = useMemo(
    () =>
      jumpableChannels(
        Array.isArray(channelsQuery.data)
          ? (channelsQuery.data as JumpChannel[])
          : undefined,
      ),
    [channelsQuery.data],
  );
  const unreadByChannelId = useMemo(
    () =>
      sidebarUnreadCounts({
        data: unreadQuery.data,
        isError: unreadQuery.isError,
      }),
    [unreadQuery.data, unreadQuery.isError],
  );
  // The levels as the caller's rows read them (#6649): the phone passes its
  // own, which fall back to the saved levels and the tray's pushes; web reads
  // the last good levels through a failed refetch, and plain unread is quiet
  // before any are known (`unreadStylingMutedIds`, #6471).
  const ownLevels = useMemo<UnreadStylingLevels>(() => {
    const mutedIds = unreadStylingMutedIds(levelsQuery.data);
    return {
      mutedIds,
      quiets: (channelId) => quietsPlainUnread(mutedIds, channelId),
    };
  }, [levelsQuery.data]);
  const levels = styling ?? ownLevels;
  const categoryNames = useMemo(() => {
    const names = new Map<string, string>();
    const rows = Array.isArray(categoriesQuery.data)
      ? (categoriesQuery.data as { id: string; name: string }[])
      : [];
    for (const row of rows) names.set(row.id, row.name);
    return names;
  }, [categoriesQuery.data]);

  return useMemo(() => {
    const unreadIds = channelsThatLookUnread(
      channels,
      unreadByChannelId,
      levels.quiets,
    );
    const { unread, recent } = channelJumpLists({
      channels,
      unreadByChannelId,
      quiets: levels.quiets,
      recentIds,
      unreadIds,
    });
    const categoryOf = (channel: JumpChannel) =>
      channel.category_id ? categoryNames.get(channel.category_id) : undefined;
    return {
      channels,
      findChannels: channels.map((channel) => ({
        ...channel,
        category: categoryOf(channel),
      })),
      unread,
      recent,
      countsKnown: unreadByChannelId !== undefined,
      countsFor: (channelId) => unreadByChannelId?.get(channelId),
      looksUnread: (channelId) => unreadIds.has(channelId),
      isMuted: (channelId) => levels.mutedIds?.has(channelId) ?? false,
      categoryOf,
    };
  }, [channels, unreadByChannelId, levels, recentIds, categoryNames]);
}

/**
 * Nothing to list before a word is typed: no channel unread and none opened
 * lately, said only once the counts are known, since unknown is not "nothing
 * unread". The jump list's "nothing yet" and the phone Search's empty state
 * (#5574) both read it, so the two hand over at the same moment.
 */
export function jumpListsEmpty(
  jump: Pick<ChannelJump, "countsKnown" | "unread" | "recent">,
): boolean {
  return (
    jump.countsKnown && jump.unread.length === 0 && jump.recent.length === 0
  );
}
