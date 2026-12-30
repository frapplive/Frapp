import type { QueryClient } from "@tanstack/react-query";
import { chatRealtime } from "@repo/chat-core/realtime-manager";

import { isSharedChannel } from "./shared-conversations-cache";

/**
 * Tells the people in a channel, or in the thread off `rootId` there, that
 * `userId` is typing. Never between chapters: it would show someone at another
 * chapter that they have the conversation open
 * (`spec/behavior/chat/between-chapters.md` § What crosses).
 */
export function announceTyping(
  queryClient: QueryClient,
  channelId: string,
  userId: string,
  rootId?: string,
): void {
  if (isSharedChannel(queryClient, channelId)) return;
  chatRealtime.emitTyping(channelId, userId, undefined, rootId);
}
