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
  { kind: "mentions"; count: number } | { kind: "unread" } | null;

export type TabUnread = {
  /** Messages' badge: conversations with anything unread (#5310). */
  conversations: number;
  /** Chat's mark, over the channels Chat home lists (#6469). */
  channels: ChannelUnreadMark;
};

/**
 * The tab bar's two chat marks, from one pass over the counts the rows draw
 * (`useShownUnreadCounts`), so each tab and the list under it agree, and a
 * conversation lands on exactly one of them.
 *
 * **Messages** counts the DMs and group DMs with anything unread: the badge on
 * Chat home's Messages door until the tab replaced it (#5310). A muted DM
 * counts too: anything unread in a DM addresses the member, and that gets
 * past a mute, as it does on the row and for push (`spec/behavior/chat/README.md`
 * § Sidebar arrangement, Hide muted). A group DM whose thread has new replies
 * counts too (#5277): thread replies never count toward the conversation's
 * own unread, so without this a new reply would leave no mark on the tab.
 *
 * **Chat** (#6469, Shawn: "if you have unread messages, there should be a
 * little icon on the chat button") marks the channels:
 *
 * - **Mentions** (@-mentions and replies to the member, the server's
 *   `mention_count`) make a count, in mention red, as Messages' badge is. A
 *   muted channel's mention counts: it addresses the member.
 * - **Anything else unread** makes a dot: a channel whose row draws unread
 *   (`countsLookUnread`, the rows' own rule, so a muted channel's plain
 *   unread stays quiet), or a channel with a followed thread that has new
 *   replies, which draws an unread thread row under it whether or not the
 *   channel is muted. A thread the member muted has no unread (the server
 *   counts only followed ones).
 *
 * The counts and the threads are separate reads: while the counts are unknown
 * (pending, or the last read failed) nothing counts from them, but a thread
 * with new replies still lights Chat's dot, as its row is drawn unread.
 */
export function useTabUnread(): TabUnread {
  const channelsQuery = useChannels();
  const unread = useShownUnreadCounts();
  const notificationPrefs = useChannelNotificationPreferences();
  const { byChannel: threadsByChannel } = useChannelThreads();

  const listed = useMemo(
    () => listedChannels(selectChannels(channelsQuery.data)),
    [channelsQuery.data],
  );
  const unreadByChannelId = useMemo(
    () => sidebarUnreadCounts({ data: unread.data, isError: unread.isError }),
    [unread.data, unread.isError],
  );
  // `undefined` while the levels are unknown, so nothing reads as muted then,
  // as on Chat home's rows.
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
    let conversations = 0;
    let mentions = 0;
    let anyUnread = false;
    for (const channel of listed) {
      const counts = unreadByChannelId?.get(channel.id);
      const threadReplies = unreadThreadChannelIds.has(channel.id);
      if (isDirectChannel(channel)) {
        if ((counts?.unreadCount ?? 0) > 0 || threadReplies) conversations++;
        continue;
      }
      if (counts) {
        mentions += counts.mentionCount;
        const muted = mutedChannelIds?.has(channel.id) ?? false;
        if (countsLookUnread(false, counts, muted)) anyUnread = true;
      }
      if (threadReplies) anyUnread = true;
    }
    const channels: ChannelUnreadMark =
      mentions > 0
        ? { kind: "mentions", count: mentions }
        : anyUnread
          ? { kind: "unread" }
          : null;
    return { conversations, channels };
  }, [listed, unreadByChannelId, mutedChannelIds, unreadThreadChannelIds]);
}

/** Messages' spoken count: "2 unread conversations", or nothing at zero. */
export function unreadConversationsSpoken(count: number): string | null {
  if (count <= 0) return null;
  return `${count} unread ${count === 1 ? "conversation" : "conversations"}`;
}

/** Chat's spoken mark: "2 mentions", "unread messages", or nothing. */
export function channelUnreadMarkSpoken(
  mark: ChannelUnreadMark,
): string | null {
  if (!mark) return null;
  if (mark.kind === "unread") return "unread messages";
  return `${mark.count} ${mark.count === 1 ? "mention" : "mentions"}`;
}
