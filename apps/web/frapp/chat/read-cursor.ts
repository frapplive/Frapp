"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  conversationReadStatus,
  type ChannelLatestMessage,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import {
  claimViewedChannel,
  holdChannelUnread,
  isChannelHeldUnread,
  newMessagesMark,
  readArrival,
  releaseChannelUnread,
  useChannelLatestMessages,
  useChannelUnreadCounts,
  useMarkChannelRead,
  useMarkMessageUnread,
  type NewMessagesMark,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { toast } from "../ui/toast";

/**
 * The read cursor, as today's chat moves it (`spec/behavior/chat/README.md`
 * § Read Receipts): opening a conversation stamps it read, a message landing
 * in it while it is on screen is stamped by the app-wide realtime binding
 * (`claimViewedChannel`), and leaving stamps it again. Mark unread from here
 * holds the channel so nothing stamps it until it is opened again, as the
 * phone does.
 */
export function useReadCursor(channelId: string) {
  const markReadMutation = useMarkChannelRead();
  const stamp = markReadMutation.mutate;
  const unread = useMarkMessageUnread();
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    releaseChannelUnread(channelId);
    stamp(channelId);
    const releaseViewed = claimViewedChannel(channelId);
    release.current = releaseViewed;
    return () => {
      releaseViewed();
      release.current = null;
      if (!isChannelHeldUnread(channelId)) stamp(channelId);
    };
  }, [channelId, stamp]);
  const markRead = useCallback(() => {
    releaseChannelUnread(channelId);
    stamp(channelId);
  }, [channelId, stamp]);
  const unreadAsync = unread.mutateAsync;
  const markUnread = useCallback(
    (messageId: string) => {
      holdChannelUnread(channelId);
      release.current?.();
      release.current = null;
      unreadAsync(messageId).catch((error: unknown) =>
        toast({ line: errorCopy(error) }),
      );
    },
    [channelId, unreadAsync],
  );
  return { markRead, markUnread };
}

/** Your last message in a one-to-one conversation, and whether it was read. */
export type Receipt = { messageId: string; status: ConversationReadStatus };

/**
 * The read line's place: the latest message of a one-to-one conversation,
 * when it is yours and the server says sent or read (`conversationReadStatus`,
 * which honours both members' Read receipts switch).
 */
export function receiptFor(
  latest: unknown,
  channel: Pick<ChatChannel, "id" | "type">,
  viewerId: string | null,
): Receipt | null {
  if (channel.type !== "DM" || !Array.isArray(latest)) return null;
  const row = (latest as ChannelLatestMessage[]).find(
    (entry) => entry.channel_id === channel.id,
  );
  const status = conversationReadStatus(row, viewerId);
  return row && status ? { messageId: row.message_id, status } : null;
}

export function useReceipt(
  channel: ChatChannel,
  viewerId: string | null,
): Receipt | null {
  const latest = useChannelLatestMessages();
  const found = receiptFor(latest.data, channel, viewerId);
  const messageId = found?.messageId ?? null;
  const status = found?.status ?? null;
  // Kept while it says the same, so the rows' kit doesn't change with it.
  return useMemo(
    () => (messageId && status ? { messageId, status } : null),
    [messageId, status],
  );
}

/**
 * What the unread count said as the conversation opened: where the "New"
 * line goes. Taken once per visit, so the open's own stamp moves nothing.
 */
export function useOpenMark(channelId: string): NewMessagesMark | null {
  const counts = useChannelUnreadCounts();
  const [taken, setTaken] = useState<{
    channelId: string;
    mark: NewMessagesMark | null;
  } | null>(null);
  if (counts.data !== undefined && taken?.channelId !== channelId) {
    setTaken({
      channelId,
      mark: newMessagesMark(
        readArrival(counts.data, channelId) ?? { unread: 0, lastReadAt: null },
      ),
    });
  }
  return taken?.channelId === channelId ? taken.mark : null;
}
