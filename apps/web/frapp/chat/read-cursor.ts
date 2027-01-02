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
 * with, reporting a refused Mark unread in this app's toast. Two can be
 * open at once, and one out of sight (`useInSight`) is not read.
 */
export function useReadCursor(channelId: string, inSight: boolean) {
  return useConversationReadCursor(channelId, reportUnreadError, inSight);
}

function reportUnreadError(error: unknown): void {
  errorToast({ line: failureLine(error, MESSAGE_MENU_WORDS.markUnreadFailed) });
}

/** Where the "New" line goes: `@repo/hooks`' `useConversationOpenMark`. */
export const useOpenMark = useConversationOpenMark;
