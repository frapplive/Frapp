"use client";

import { useEffect, useRef } from "react";
import * as Sentry from "@sentry/nextjs";
import { hashKey, useQueryClient } from "@tanstack/react-query";
import {
  addressedUnreadTotal,
  CHANNEL_UNREAD_COUNTS_KEY,
  countsLookUnread,
  quietsPlainUnread,
  invalidateNotificationLists,
  isNotificationListKey,
  unreadStylingMutedIds,
  sidebarUnreadCounts,
  useActiveChapterId,
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useNotifications,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import { isChatFeedUp } from "@repo/hooks/chat-feed";
import { unreadNonChatNotificationCount } from "@repo/hooks/notification-rows";
import {
  useAllChannels,
  useAllLevels,
  useAllUnread,
} from "@repo/hooks/shared-conversations";
import { invalidateSharedConversations } from "@repo/hooks/shared-conversations-cache";
import type { NotificationRow } from "@repo/hooks/use-notification-list";
import { carriesOver } from "@repo/chat-core/carry-over";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { isDirectChannel, SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { asArray } from "@/lib/as-array";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import { desktopBridge } from "@/lib/desktop/bridge";
import {
  desktopAppSettingForShell,
  desktopPlatform,
} from "@/lib/desktop/get-the-desktop-app";
import { readsLanded, restartParkedReads } from "@/lib/desktop/parked-reads";
import {
  type DesktopNotice,
  type NoticeRow,
  newestRowTime,
  planDesktopNotices,
} from "@/lib/desktop/notices";
import {
  parseDesktopUpdateProblem,
  reportDesktopUpdateProblem,
} from "@/lib/desktop/update-problem";
import { isRealtimeTableLive } from "@/lib/realtime/use-realtime-table";
import { useRouter } from "@repo/ui/web/page-move";

type UnreadRow = {
  channel_id: string;
  unread_count: number;
  mention_count: number;
};

/**
 * How often the list and the counts are read again when realtime can't be
 * trusted to have said it.
 * A window hidden in the tray has its timers slowed and its socket can drop
 * with nobody looking, and a realtime ping that was missed is never replayed.
 * A minute is also the slowest a hidden page's timer is allowed to run.
 * While the feeds are up most rounds are let go ({@link DESKTOP_QUIET_ROUNDS}).
 */
export const DESKTOP_REFRESH_MS = 60_000;

/**
 * How many of those rounds are let go in a row while both live feeds, chat's
 * and the notifications', are up (#8804): four, so a read every five minutes.
 * They already tell this app what changed; the slower read is for a feed that
 * says it is up and isn't.
 */
export const DESKTOP_QUIET_ROUNDS = 4;

/**
 * A round this late means the computer slept. A hidden window's timer is held
 * to a minute or so, never this long, and a socket that died in its sleep
 * still reads as up for a moment after waking, so that round and the next
 * both read.
 */
export const DESKTOP_ASLEEP_MS = 3 * 60_000;

/** The counts of the chapter's channels, and of those between chapters. */
const UNREAD_COUNTS_HASHES = [
  CHANNEL_UNREAD_COUNTS_KEY,
  SHARED_CONVERSATIONS_KEY,
].map((key) => hashKey(key));

/** Whose list was read, and what of it has been handled. */
interface HandledRows {
  /** The member and chapter. */
  whose: string;
  ids: Iterable<string>;
  since: number;
}

// A new version loads in the tray too. What was handled goes with it, so a
// row that lands during the reload is raised by the page that comes up.
let handled: HandledRows | null = null;
let fromLastPage: HandledRows | null = null;
carriesOver("desktop-notices", {
  take: () => (handled ? { ...handled, ids: [...handled.ids] } : undefined),
  give: (rows) => {
    fromLastPage = rows as HandledRows;
  },
});

/** A click on a notification is answered by the page that raised it. */
const CLICK_LIKELY_MS = 5 * 60_000;
let lastRaisedAt = -Infinity;
countsAsUnsaved(() => Date.now() - lastRaisedAt < CLICK_LIKELY_MS);

/**
 * Opens what a clicked notification is about by `go`, or nothing. `was` is
 * where the window was at the click.
 */
export type OpenNotification = (
  row: NotificationRow,
  was: "behind" | "open",
  go: (address: string) => void,
) => void;

/**
 * What the dashboard does only inside the desktop app
 * (#4842): keep the unread count on the dock or taskbar icon, and raise a
 * system notification for each new row in the member's notification list, as
 * Discord and Slack do while they run in the tray.
 *
 * Mounted by `DesktopRuntime`, only where the shell's bridge exists, so a
 * browser pays for none of it. The rules for which rows are raised are in
 * `lib/desktop/notices.ts`.
 *
 * `openRow` is what a click on a system notification opens: the app's layout
 * passes its bell's (`openEntry`). Where it opens nothing, the click only
 * brings the window forward and reads the row.
 */
export function useDesktopRuntime(openRow: OpenNotification): void {
  const notifications = useNotifications();
  const unread = useAllUnread();
  const channels = useAllChannels();
  const notificationPrefs = useAllLevels();
  const settings = useUserSettings();
  const { mutate: updateSettings } = useUpdateUserSettings();
  const markRead = useMarkNotificationRead();
  const markManyRead = useMarkNotificationsRead();
  const queryClient = useQueryClient();
  const router = useRouter();
  const chapterId = useActiveChapterId();
  const { userId } = useFrappUser();

  // Which desktop app this is, on everything this page reports (#6593): the
  // shell reports nothing itself, so this is how the versions in use, and an
  // install that never updated, can be seen at all.
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    Sentry.setTag("desktop.version", bridge.version ?? "unknown");
    Sentry.setTag("desktop.platform", bridge.platform ?? "unknown");
  }, []);

  // A failed update in the shell, sent to Sentry (#6595): the shell reports
  // nothing itself, so it holds each failure until this asks, now and every
  // minute. Each one is handed over once, so a retry that fails the same way
  // sends nothing more. A build that doesn't update itself never has one.
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge?.takeUpdateProblem) return;
    const ask = (): void => {
      void bridge.takeUpdateProblem!()
        .then((value) => {
          const problem = parseDesktopUpdateProblem(value);
          if (problem)
            reportDesktopUpdateProblem(problem, Sentry.captureMessage);
        })
        .catch(() => {
          // The shell is quitting; nothing to report from here.
        });
    };
    ask();
    const timer = setInterval(ask, DESKTOP_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  // The icon's count: the phone app icon's sum.
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge?.setBadgeCount) return;
    const directIds = new Set(
      asArray<{ id: string; type: string }>(channels.data)
        .filter(isDirectChannel)
        .map((channel) => channel.id),
    );
    const chat = addressedUnreadTotal(asArray<UnreadRow>(unread.data), (id) =>
      directIds.has(id),
    );
    bridge.setBadgeCount(
      unreadNonChatNotificationCount(notifications.data) + chat,
    );
  }, [notifications.data, unread.data, channels.data]);

  // The icon's quieter mark (Paul, 2026-11-30: "some indicator of new
  // messages and another one for mentions (like discord)"): a channel whose
  // row draws unread, by the rows' own rule, so a muted channel stays quiet.
  // A DM is left to the count above, since anything unread there addresses
  // the member. The phone's Chat tab draws the same split (#6469).
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge?.setUnreadMessages) return;
    const counts = sidebarUnreadCounts({
      data: unread.data,
      isError: unread.isError,
    });
    // The rows' styling set (#6471): the last good levels, and while none
    // were ever known no channel's plain unread lights the dot.
    const muted = unreadStylingMutedIds(notificationPrefs.data);
    const anyUnread = asArray<{ id: string; type: string }>(channels.data).some(
      (channel) => {
        if (isDirectChannel(channel)) return false;
        const row = counts?.get(channel.id);
        return (
          row !== undefined &&
          countsLookUnread(false, row, quietsPlainUnread(muted, channel.id))
        );
      },
    );
    bridge.setUnreadMessages(anyUnread);
  }, [unread.data, unread.isError, channels.data, notificationPrefs.data]);

  // Tell the account this member uses the desktop app on this kind of
  // computer (#6491), once: a browser can't tell an app is installed, so the
  // dashboard's Get the desktop app bar reads this to offer Open in place of
  // Download.
  const desktopAppSetting = desktopAppSettingForShell(
    desktopBridge()?.platform,
  );
  const alreadyRecorded =
    desktopAppSetting === null ? null : settings.data?.[desktopAppSetting];
  const recording = useRef(false);
  useEffect(() => {
    if (desktopAppSetting === null || alreadyRecorded !== false) return;
    if (recording.current) return;
    recording.current = true;
    updateSettings({ [desktopAppSetting]: true });
  }, [desktopAppSetting, alreadyRecorded, updateSettings]);

  // Tell the account which copy this is (#6614), once per load: its version
  // and kind of computer, so installs can be counted and a stale one seen.
  // The web app says it, not the shell, so the oldest copies report too.
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current) return;
    const version = desktopBridge()?.version;
    // A shell from before #6413 names no platform; its browser engine does.
    const platform = desktopPlatform(navigator.userAgent, 0);
    if (!version || !/^\d+\.\d+\.\d+$/.test(version) || platform === null)
      return;
    reported.current = true;
    updateSettings({
      desktop_app_version: version,
      desktop_app_platform: platform,
    });
  }, [updateSettings]);

  // Signing out or closing the dashboard clears it: the count is this
  // member's, and nothing is left running to keep it true.
  useEffect(() => {
    return () => {
      const bridge = desktopBridge();
      bridge?.setBadgeCount?.(0);
      bridge?.setUnreadMessages?.(false);
    };
  }, []);

  useEffect(() => {
    const feedsUp = () =>
      isChatFeedUp() && isRealtimeTableLive("notifications", userId);
    // A read that failed keeps its old rows, and its retries wait while the
    // window is hidden, so only another round starts it again.
    const landed = () =>
      readsLanded(
        queryClient,
        (queryKey) =>
          isNotificationListKey(queryKey) ||
          UNREAD_COUNTS_HASHES.includes(hashKey(queryKey)),
      );
    // Whether the last round found the feeds up, so that everything since has
    // reached this app: the round that finds them back always reads.
    let readWhileUp = false;
    let letGo = 0;
    let lastRound = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const slept = now - lastRound >= DESKTOP_ASLEEP_MS;
      lastRound = now;
      const up = feedsUp();
      const quiet =
        up && readWhileUp && !slept && letGo < DESKTOP_QUIET_ROUNDS && landed();
      letGo = quiet ? letGo + 1 : 0;
      readWhileUp = up && !slept;
      // First a read that failed while hidden and never loaded, which no
      // refetch below would start again (`parked-reads.ts`).
      void restartParkedReads(queryClient).finally(() => {
        if (quiet) return;
        void invalidateNotificationLists(queryClient);
        void queryClient.invalidateQueries({
          queryKey: CHANNEL_UNREAD_COUNTS_KEY,
        });
        void invalidateSharedConversations(queryClient);
      });
    }, DESKTOP_REFRESH_MS);
    return () => clearInterval(timer);
  }, [queryClient, userId]);

  // Rows already handled. `null` until the first read of the list, which is
  // taken as seen: opening the app raises nothing for what was waiting.
  // Another chapter's list is a first read again, and what the last chapter
  // raised comes down: a click on it would open its row under this chapter.
  const announced = useRef<Set<string> | null>(null);
  const since = useRef(0);
  const raised = useRef(new Set<Notification>());
  const whose = useRef("");
  useEffect(() => {
    whose.current = `${userId}|${chapterId}`;
  }, [userId, chapterId]);
  useEffect(() => {
    const shown = raised.current;
    return () => {
      announced.current = null;
      handled = null;
      for (const notification of shown) notification.close();
      shown.clear();
    };
  }, [chapterId]);

  const open = useRef<(row: NoticeRow, notice: DesktopNotice) => void>(
    () => {},
  );
  useEffect(() => {
    open.current = (row, notice) => {
      const was = document.visibilityState === "hidden" ? "behind" : "open";
      desktopBridge()?.showWindow?.();
      // Belt and braces for the chapter guard above: never read or open a
      // row under a chapter it doesn't belong to.
      if (row.chapter_id && chapterId && row.chapter_id !== chapterId) return;
      if (notice.unreadIds.length === 1) markRead.mutate(notice.unreadIds[0]!);
      else if (notice.unreadIds.length > 1)
        markManyRead.mutate({ ids: notice.unreadIds });
      openRow(row as NotificationRow, was, (address) => router.push(address));
    };
  }, [markRead, markManyRead, router, chapterId, openRow]);

  useEffect(() => {
    if (notifications.data === undefined) return;
    if (typeof Notification === "undefined") return;
    const rows = asArray<NoticeRow>(notifications.data);
    if (announced.current === null) {
      const before =
        fromLastPage?.whose === whose.current ? fromLastPage : null;
      fromLastPage = null;
      announced.current = new Set(before?.ids ?? rows.map((row) => row.id));
      since.current = before?.since ?? newestRowTime(rows);
      handled = {
        whose: whose.current,
        ids: announced.current,
        since: since.current,
      };
      if (!before) return;
    }
    const notices = planDesktopNotices(rows, {
      announced: announced.current,
      since: since.current,
    });
    for (const row of rows) announced.current.add(row.id);
    for (const notice of notices) {
      const row = rows.find((candidate) => candidate.id === notice.id);
      if (!row) continue;
      try {
        const shown = new Notification(notice.title, {
          body: notice.body,
          tag: notice.tag,
          silent: notice.silent,
        });
        raised.current.add(shown);
        lastRaisedAt = Date.now();
        shown.onclick = () => open.current(row, notice);
        shown.onclose = () => raised.current.delete(shown);
      } catch {
        // The system refused it (notifications off for Frapp): the list and
        // the icon's count still have it.
      }
    }
  }, [notifications.data]);
}
