import {
  type ChannelLatestMessage,
  conversationReadStatus,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import { useMemo } from "react";
import { isOneToOne } from "@repo/validation";
import { useSharedLatest } from "./shared-conversations";
import { useChannelLatestMessages } from "./use-chat";

type ChatChannel = { id: string; type: string };

/** How often an open conversation asks whether your last message was read. */
const UNREAD_AGAIN_MS = 15_000;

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
  if (!isOneToOne(channel) || !Array.isArray(latest)) return null;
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
  // Only a one-to-one conversation has the line, so opening a channel reads
  // nothing for it (#8804). Nothing announces a read, so a message still
  // unread is asked about again until it is.
  const againIn = (rows: unknown) =>
    receiptFor(rows, channel, viewerId)?.status === "sent"
      ? UNREAD_AGAIN_MS
      : false;
  const own = useChannelLatestMessages({
    enabled: channel.type === "DM",
    againIn,
  });
  // One between chapters is in the list of its own, and only there.
  const outside = channel.type === "SHARED_DM";
  const shared = useSharedLatest({ enabled: outside, againIn });
  const found = receiptFor(outside ? shared : own.data, channel, viewerId);
  const messageId = found?.messageId ?? null;
  const status = found?.status ?? null;
  // Kept while it says the same, so the rows' kit doesn't change with it.
  return useMemo(
    () => (messageId && status ? { messageId, status } : null),
    [messageId, status],
  );
}
