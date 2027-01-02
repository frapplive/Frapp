"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  useMarkNotificationScreensSeen,
  useMyChatTimeout,
  useReportQueueFollowsNotices,
} from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { isModuleEnabled } from "@repo/validation";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import { notificationScreensAt } from "./seen-screens";
import { useBidVoteLive } from "./use-bid-vote-live";
import { usePageVisible } from "./use-page-visible";
import { useShellAccess } from "./use-shell-access";
import { NotSentNotice } from "../chat/not-sent-notice";
import { RecorderHost } from "./recorder-host";
import { ChatProvider } from "@/lib/chat/chat-provider";
import { useChatRealtimeBinding } from "@/lib/chat/use-chat-realtime-binding";
import { ChapterPresenceProvider } from "@/lib/providers/chapter-presence-provider";
import { useRealtimeTable } from "@/lib/realtime/use-realtime-table";

/**
 * What keeps the new shell live on every page (#6450, the Messages pilot):
 * the shell itself drew its counts on load and on refetch only (#6447), and
 * this is the realtime plumbing Stage 2 opens for it.
 *
 * - **The realtime binding** (`useChatRealtimeBinding`), the one today's
 *   shell mounts: the inbox reports each new message the member may read,
 *   so the channel list, Messages and the unread counts move as it lands,
 *   and a message in the channel on screen is stamped read
 *   (`realtime-resilience`). One manager per browser, whichever app shows.
 * - **The bell**, re-read on each change ping for the member's
 *   notifications, as today's shell does.
 * - **The vote on bids** (`useBidVoteLive`, #7674): one listener for every
 *   door to it and its page, in a chapter with Recruitment on. A council
 *   votes on no bids.
 * - **Presence**: who is online, and your own status kept in step across
 *   your tabs and devices (`ChapterPresenceProvider`), gated on the link,
 *   never on `/health` (rule 7).
 * - **Chat's boot work** (`ChatProvider`): the outbox that sends what was
 *   written offline, and the first screenful kept for a fast open. Today's
 *   app keeps chat mounted on every page; so does this, so a message queued
 *   offline sends from whichever page the member is on.
 * - **Reading what is on screen**: a page that shows what a notification is
 *   about reads that notification while it is open and the tab is showing
 *   (`seen-screens.ts`; `spec/behavior/notifications.md` § The in-app list).
 * - **The member's own timeout and mutes** (`useMyChatTimeout`), which
 *   hold a channel's composer (#8299).
 * - **The meeting recorder** (`RecorderHost`, #8011), for whoever may record
 *   minutes: a recording goes on whichever page the officer reads meanwhile.
 * - **A message that wasn't sent** because its files didn't go up
 *   (`NotSentNotice`, #9543), said on whichever page its sender is now.
 *
 * While the shell is drawn from its kept copy and the access check is still
 * out (`useGateOpen`, #8691), only chat's boot work runs: that is what puts
 * the kept channels and messages on screen.
 */
export function ShellLive({ children }: { children: ReactNode }) {
  const checked = useGateOpen();
  return (
    <ChapterPresenceProvider>
      <ChatProvider>
        {checked ? <LiveBindings /> : null}
        {children}
      </ChatProvider>
    </ChapterPresenceProvider>
  );
}

function LiveBindings() {
  useChatRealtimeBinding();
  // The member's own timeout and mutes (#8299), read once for the shell and
  // kept fresh here, so a channel opens with its composer or its held box
  // already known, and opening one reads nothing more.
  useMyChatTimeout();
  const { userId } = useFrappUser();
  // A notification for this member arrived, or one was read elsewhere.
  useRealtimeTable({
    table: "notifications",
    scopeId: userId,
    invalidate: [["notifications"]],
    enabled: Boolean(userId),
  });
  useReportQueueFollowsNotices();
  const { access } = useShellAccess();
  useBidVoteLive(
    access.kind === "chapter" && isModuleEnabled(access.enabledModules, "rush"),
  );
  return (
    <>
      {/* Its own boundary, since it reads the query. */}
      <Suspense fallback={null}>
        <ReadsNotices enabled={Boolean(userId)} />
      </Suspense>
      <RecorderHost />
      <NotSentNotice />
    </>
  );
}

/** Reads the notices about what is on screen, while the tab is showing. */
function ReadsNotices({ enabled }: { enabled: boolean }) {
  const visible = usePageVisible();
  useMarkNotificationScreensSeen(
    notificationScreensAt(usePathname(), useSearchParams()),
    { enabled: enabled && visible },
  );
  return null;
}
