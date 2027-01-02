"use client";

import {
  BACKWORK_SWITCHED_COPY,
  backworkDropLine,
  createBackworkSession,
  type BackworkSession,
  type BackworkSessionOpened,
} from "@repo/hooks/backwork-session";
import type { DropAction } from "@repo/hooks/drop-notice";
import { dismissToast, errorToast } from "@repo/ui/web/toast";
import { liveAccountGuard } from "@/lib/auth/live-account";
import { useChapterStore } from "@/lib/stores/chapter-store";
import {
  webBackworkDevice,
  type WebBackworkDevice,
  type WebBackworkFile,
} from "./device";

/**
 * This tab's Backwork uploads (`@repo/hooks/backwork-session`): one per
 * account and chapter, for the life of the tab. While anything in one would be
 * lost, the tab asks before it closes or reloads, and every control that
 * switches or signs out asks first (`useConfirmDropUploads`).
 */
export type WebBackworkSession = BackworkSession<
  WebBackworkFile,
  WebBackworkDevice
>;

const sessions = new Map<string, WebBackworkSession>();
let watchingChapter = false;

/**
 * This account and chapter's upload, made on first use. Making one ends any
 * that another account left in this tab, so the page never shows it.
 */
export function backworkSession(
  opened: BackworkSessionOpened,
): WebBackworkSession {
  // A chapter change ends every one the moment the store moves: whoever moved
  // it has already asked, and the reload after it mustn't stop on a second,
  // browser leave prompt.
  if (!watchingChapter) {
    watchingChapter = true;
    useChapterStore.subscribe((state, previous) => {
      if (
        previous.activeChapterId &&
        state.activeChapterId !== previous.activeChapterId
      ) {
        endBackworkSessions();
      }
    });
  }
  const { userId, chapterId } = opened;
  endBackworkSessions({ except: userId });
  const key = `${userId}:${chapterId}`;
  const open = sessions.get(key);
  if (open && !open.ended()) return open;
  const askToLeave = (event: BeforeUnloadEvent) => event.preventDefault();
  const session = createBackworkSession<WebBackworkFile, WebBackworkDevice>(
    opened,
    {
      device: webBackworkDevice,
      guard: (ended) =>
        liveAccountGuard({
          userId,
          chapterId,
          ended,
          message: BACKWORK_SWITCHED_COPY,
        }),
      errorToast,
      dismissToast,
      holdApp: (holding) => {
        if (holding) window.addEventListener("beforeunload", askToLeave);
        else window.removeEventListener("beforeunload", askToLeave);
      },
    },
  );
  sessions.set(key, session);
  return session;
}

/**
 * Ends the uploads in this tab: every one on a chapter switch or sign-out, or
 * every one but the signed-in account's on an account change.
 */
export function endBackworkSessions({
  except,
}: { except?: string | null } = {}): void {
  for (const [key, session] of sessions) {
    if (except && session.userId === except) continue;
    session.end();
    sessions.delete(key);
  }
}

/** What leaving would drop, as a sentence; null when nothing would be lost. */
export function backworkDropNotice(action: DropAction): string | null {
  let unsaved = 0;
  for (const { batch } of sessions.values()) unsaved += batch.unsaved();
  return backworkDropLine(unsaved, action);
}
