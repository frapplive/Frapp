"use client";

import type { ReactNode } from "react";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import { ChatProvider } from "@/lib/chat/chat-provider";
import { useChatRealtimeBinding } from "@/lib/chat/use-chat-realtime-binding";
import { DesktopRuntime } from "@/lib/desktop/desktop-runtime";
import { ChapterPresenceProvider } from "@/lib/providers/chapter-presence-provider";
import { useRealtimeTable } from "@/lib/realtime/use-realtime-table";
import { ToastBridge } from "../root/toast-bridge";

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
 * - **Presence**: who is online, and your own status kept in step across
 *   your tabs and devices (`ChapterPresenceProvider`), gated on the link,
 *   never on `/health` (rule 7).
 * - **Chat's boot work** (`ChatProvider`): the outbox that sends what was
 *   written offline, and the first screenful kept for a fast open. Today's
 *   app keeps chat mounted on every page; so does this, so a message queued
 *   offline sends from whichever page the member is on.
 * - **Toasts** the plumbing reports, drawn in the new look (`ToastBridge`).
 * - **The desktop app's runtime** (`DesktopRuntime`, #6723), the one today's
 *   shell mounts: the unread count on the taskbar or dock icon and its
 *   quieter dot, a system notification for each new row in the bell,
 *   update-failure reports and the install record. Nothing in a browser.
 */
export function ShellLive({ children }: { children: ReactNode }) {
  return (
    <ChapterPresenceProvider>
      <ChatProvider>
        <LiveBindings />
        {children}
      </ChatProvider>
    </ChapterPresenceProvider>
  );
}

function LiveBindings() {
  useChatRealtimeBinding();
  const { userId } = useFrappUser();
  // A notification for this member arrived, or one was read elsewhere.
  useRealtimeTable({
    table: "notifications",
    scopeId: userId,
    invalidate: [["notifications"]],
    enabled: Boolean(userId),
  });
  return (
    <>
      <ToastBridge />
      <DesktopRuntime />
    </>
  );
}
