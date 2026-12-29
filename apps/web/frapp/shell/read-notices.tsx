"use client";

import {
  useMarkJoinRequestNoticesSeen,
  useMarkNotificationScreensSeen,
} from "@repo/hooks";
import { usePageVisible } from "./use-page-visible";

/**
 * Reads the notifications about a view while it is open and the tab shows
 * (`spec/behavior/notifications.md` § The in-app list), for
 * a view inside Settings, whose address the shell's `seen-screens.ts` can't
 * tell from the rest of it.
 */
export function ReadNotices({ screen }: { screen: string }) {
  useMarkNotificationScreensSeen([screen], { enabled: usePageVisible() });
  return null;
}

/**
 * The same for who asked to join a council, on the list of them, which draws
 * as many as it `shows`.
 */
export function ReadJoinRequestNotices({ shows }: { shows: number }) {
  useMarkJoinRequestNoticesSeen({ enabled: usePageVisible(), shows });
  return null;
}
