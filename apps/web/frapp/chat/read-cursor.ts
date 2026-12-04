"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  conversationReadStatus,
  type ChannelLatestMessage,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import {
  adoptStampArrival,
  claimViewedChannel,
  holdChannelUnread,
  isChannelHeldUnread,
  newMessagesMark,
  readArrival,
  readStampArrival,
  releaseChannelUnread,
  useChannelLatestMessages,
  useChannelUnreadCounts,
  useMarkChannelRead,
  useMarkMessageUnread,
  type NewMessagesMark,
  type UnreadArrival,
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
 *
 * The opening stamp asks what it replaced (`previous`, #6081), as today's
 * chat does: `stamped` is that answer, the arrival the server counted
 * before this visit, which `useOpenMark` falls back on when the counts the
 * conversation opened on mark nothing.
 */
export function useReadCursor(channelId: string) {
  const markReadMutation = useMarkChannelRead();
  const stamp = markReadMutation.mutate;
  const stampAsync = markReadMutation.mutateAsync;
  const unread = useMarkMessageUnread();
  const release = useRef<(() => void) | null>(null);
  const [stamped, setStamped] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  useEffect(() => {
    let current = true;
    releaseChannelUnread(channelId);
    stampAsync({ id: channelId, previous: true })
      .then((answer) => {
        if (current) {
          setStamped({
            channelId,
            arrival: readStampArrival(answer, channelId),
          });
        }
      })
      // A failed stamp is the mutation's to report; the visit keeps its counts.
      .catch(() => undefined);
    const releaseViewed = claimViewedChannel(channelId);
    release.current = releaseViewed;
    return () => {
      current = false;
      releaseViewed();
      release.current = null;
      if (!isChannelHeldUnread(channelId)) stamp(channelId);
    };
  }, [channelId, stamp, stampAsync]);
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
  return {
    markRead,
    markUnread,
    stamped: stamped?.channelId === channelId ? stamped.arrival : null,
  };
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
 * Where the "New" line goes: what the unread count said as the conversation
 * opened, taken once per visit, so the open's own stamp moves nothing. When
 * those counts mark nothing (they were missing, or a reload's first counts
 * answered after the stamp and already count the channel read), the opening
 * stamp's answer stands in (`stamped`, `adoptStampArrival`, #6081), and
 * the line lands where the server says the first unread was.
 */
export function useOpenMark(
  channelId: string,
  stamped: UnreadArrival | null = null,
): NewMessagesMark | null {
  const counts = useChannelUnreadCounts();
  const [taken, setTaken] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  if (counts.data !== undefined && taken?.channelId !== channelId) {
    setTaken({
      channelId,
      arrival: readArrival(counts.data, channelId) ?? {
        unread: 0,
        lastReadAt: null,
      },
    });
  }
  const counted = taken?.channelId === channelId ? taken.arrival : null;
  // Kept while it says the same, so the timeline's landing doesn't restart.
  return useMemo(
    () => newMessagesMark(adoptStampArrival(counted, stamped)),
    [counted, stamped],
  );
}
