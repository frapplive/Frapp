"use client";

import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { failureLine } from "@repo/hooks/error-copy";
import { useMemo } from "react";
import {
  conversationReadStatus,
  type ChannelLatestMessage,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import {
  useChannelLatestMessages,
  useConversationOpenMark,
  useConversationReadCursor,
} from "@repo/hooks";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { errorToast } from "@repo/ui/web/toast";

/**
 * The read cursor of the open conversation: `@repo/hooks`'
 * `useConversationReadCursor`, the one hook both apps' new chat move it
 * with, reporting a refused Mark unread in this app's toast. A web
 * conversation is in front whenever it is mounted.
 */
export function useReadCursor(channelId: string) {
  return useConversationReadCursor(channelId, reportUnreadError);
}

function reportUnreadError(error: unknown): void {
  errorToast({ line: failureLine(error, MESSAGE_MENU_WORDS.markUnreadFailed) });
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
  // Only a one-to-one conversation has the line, so opening a channel reads
  // nothing for it (#8804).
  const latest = useChannelLatestMessages({ enabled: channel.type === "DM" });
  const found = receiptFor(latest.data, channel, viewerId);
  const messageId = found?.messageId ?? null;
  const status = found?.status ?? null;
  // Kept while it says the same, so the rows' kit doesn't change with it.
  return useMemo(
    () => (messageId && status ? { messageId, status } : null),
    [messageId, status],
  );
}

/** Where the "New" line goes: `@repo/hooks`' `useConversationOpenMark`. */
export const useOpenMark = useConversationOpenMark;
