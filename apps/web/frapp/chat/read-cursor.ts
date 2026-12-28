"use client";

import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { failureLine } from "@repo/hooks/error-copy";
import {
  useConversationOpenMark,
  useConversationReadCursor,
} from "@repo/hooks";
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

/** Where the "New" line goes: `@repo/hooks`' `useConversationOpenMark`. */
export const useOpenMark = useConversationOpenMark;
