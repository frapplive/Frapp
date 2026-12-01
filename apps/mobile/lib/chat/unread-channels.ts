import { useMemo } from "react";
import {
  channelsWithUnreadThreads,
  countsLookUnread,
  sidebarMutedChannelIds,
  sidebarUnreadCounts,
  useChannelNotificationPreferences,
  useChannels,
} from "@repo/hooks";
import { useChannelThreads } from "@/components/chat/channel-thread-rows";
import {
  isDirectChannel,
  listedChannels,
  selectChannels,
} from "@/lib/chat/channel-list";
import { useShownUnreadCounts } from "@/lib/chat/unread-first-paint";

/** What the Chat tab draws (#6469): a count of mentions, a dot, or nothing. */
export type ChannelUnreadMark =
  | { kind: "mentions"; count: number }
  | { kind: "unread" }
  | null;

/**
 * The Chat tab's mark (#6469, Shawn: "if you have unread messages, there
 * should be a little icon on the chat button"), over the channels Chat home
 * lists (DMs and group DMs are the Messages tab's).
 *
 * - **Mentions** (@-mentions and replies to the member, the server's
 *   `mention_count`) make a count, in mention red, as the Messages badge is.
 *   A muted channel's mention counts: it addresses the member, and gets past
 *   a mute as it does on the row and for push (`spec/behavior/chat/README.md`
 *   § Sidebar arrangement, Hide muted).
 * - **Anything else unread** makes a dot: a channel whose row draws unread
 *   (`countsLookUnread`, the rows' own rule, so a muted channel stays quiet),
 *   or an unmuted channel whose thread has new replies, which never count
 *   toward the channel's own unread (#5277).
 *
 * The counts are the ones the rows draw (`useShownUnreadCounts`), so the tab
 * and the list under it agree. `null` while the counts are unknown.
 */
export function useChannelUnreadMark(): ChannelUnreadMark {
  const channelsQuery = useChannels();
  const unread = useShownUnreadCounts();
  const notificationPrefs = useChannelNotificationPreferences();
  const { byChannel: threadsByChannel } = useChannelThreads();

  const channels = useMemo(
    () =>
      listedChannels(selectChannels(channelsQuery.data)).filter(
        (channel) => !isDirectChannel(channel),
      ),
    [channelsQuery.data],
  );
  const unreadByChannelId = useMemo(
    () => sidebarUnreadCounts({ data: unread.data, isError: unread.isError }),
    [unread.data, unread.isError],
  );
  const mutedChannelIds = useMemo(
    () =>
      sidebarMutedChannelIds({
        data: notificationPrefs.data,
        isError: notificationPrefs.isError,
      }),
    [notificationPrefs.data, notificationPrefs.isError],
  );
  const unreadThreadChannelIds = useMemo(
    () => channelsWithUnreadThreads(threadsByChannel),
    [threadsByChannel],
  );

  return useMemo(() => {
    let mentions = 0;
    let anyUnread = false;
    for (const channel of channels) {
      const muted = mutedChannelIds?.has(channel.id) ?? false;
      const counts = unreadByChannelId?.get(channel.id);
      if (counts) {
        mentions += counts.mentionCount;
        if (countsLookUnread(false, counts, muted)) anyUnread = true;
      }
      if (!muted && unreadThreadChannelIds.has(channel.id)) anyUnread = true;
    }
    if (mentions > 0) return { kind: "mentions", count: mentions };
    return anyUnread ? { kind: "unread" } : null;
  }, [channels, mutedChannelIds, unreadByChannelId, unreadThreadChannelIds]);
}

/** The tab's spoken mark: "2 mentions", "unread messages", or nothing. */
export function channelUnreadMarkSpoken(
  mark: ChannelUnreadMark,
): string | null {
  if (!mark) return null;
  if (mark.kind === "unread") return "unread messages";
  return `${mark.count} ${mark.count === 1 ? "mention" : "mentions"}`;
}
