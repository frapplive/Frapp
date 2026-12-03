/**
 * Fills the unread first-paint overlay (`unread-first-paint.ts`, #4006): the
 * tray's chat channels, the saved answers of the signed-in member and chapter
 * (the counts, and the notification levels that quiet them, #6471), and the
 * save of each new server answer. Mounted once from
 * `components/app-runtime.tsx`.
 */
import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { hashKey, useQueryClient } from "@tanstack/react-query";
import {
  CHANNEL_NOTIFICATION_PREFERENCES_KEY,
  CHANNEL_UNREAD_COUNTS_KEY,
  viewedChannelId,
} from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";
import { presentedChatChannelIds } from "@/lib/notifications/push";
import { holdUnreadFirstPaint as hold } from "./unread-first-paint";
import {
  asMuteLevels,
  asUnreadRows,
  muteLevelsMemoryKey,
  readMuteLevelsMemory,
  readUnreadMemory,
  unreadMemoryKey,
  writeUnreadMemory,
} from "./unread-memory";

/**
 * Reads the tray into the overlay. The thread on screen is left out: coming
 * forward stamps it read (`createChatActivityHandler`), so it must not light.
 */
function readTray(isCancelled: () => boolean): void {
  const since = Date.now();
  void presentedChatChannelIds().then((channelIds) => {
    if (isCancelled()) return;
    const viewed =
      AppState.currentState === "active" ? viewedChannelId() : null;
    if (viewed) channelIds.delete(viewed);
    hold({ tray: { channelIds, since } });
  });
}

const UNREAD_QUERY_HASH = hashKey(CHANNEL_UNREAD_COUNTS_KEY);
const LEVELS_QUERY_HASH = hashKey(CHANNEL_NOTIFICATION_PREFERENCES_KEY);

export function useUnreadFirstPaintRuntime(): void {
  const queryClient = useQueryClient();
  const { status, userId, chapterId, isChapterResolving } = useAuthSession();
  // No key until the chapter is settled (a token is in hand): before that
  // `null` means "not known yet", not "no chapter".
  const signedIn = status === "authenticated" && userId && !isChapterResolving;
  const memoryKey = signedIn ? unreadMemoryKey(userId, chapterId) : null;
  const levelsKey = signedIn ? muteLevelsMemoryKey(userId, chapterId) : null;

  // The tray, at launch and on each return from the background. At launch it
  // is read at once, signed in or not. That was first needed because badging
  // the icon to zero on Android cancelled every notification; #4011 stopped
  // that, and only read channels' chat pushes leave the tray now. `background`,
  // not `inactive`, the line `useChatRealtimeBinding` draws for its resume.
  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    readTray(isCancelled);
    let previous: AppStateStatus | null = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && previous === "background") readTray(isCancelled);
      previous = next;
    });
    return () => {
      cancelled = true;
      subscription.remove();
      hold({ tray: null });
    };
  }, []);

  // The saved answers of this member and chapter, and no one else's.
  useEffect(() => {
    if (!memoryKey || !levelsKey) return;
    let cancelled = false;
    void readUnreadMemory(memoryKey).then((saved) => {
      if (!cancelled) hold({ saved });
    });
    void readMuteLevelsMemory(levelsKey).then((savedLevels) => {
      if (!cancelled) hold({ savedLevels });
    });
    return () => {
      cancelled = true;
      hold({ saved: null, savedLevels: null });
    };
  }, [memoryKey, levelsKey]);

  // Keep the server's latest answers for the next launch. Only a fetch's
  // result: an optimistic write (a mute toggled) is not an answer, and the
  // refetch that follows it is.
  useEffect(() => {
    if (!memoryKey || !levelsKey) return;
    const lastSaved = new Map<string, string>();
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== "updated" ||
        event.action.type !== "success" ||
        event.action.manual
      ) {
        return;
      }
      const hash = event.query.queryHash;
      const target =
        hash === UNREAD_QUERY_HASH
          ? { key: memoryKey, rows: asUnreadRows(event.query.state.data) }
          : hash === LEVELS_QUERY_HASH
            ? { key: levelsKey, rows: asMuteLevels(event.query.state.data) }
            : null;
      if (!target?.rows) return;
      const serialized = JSON.stringify(target.rows);
      if (serialized === lastSaved.get(target.key)) return;
      lastSaved.set(target.key, serialized);
      writeUnreadMemory(target.key, serialized);
    });
  }, [queryClient, memoryKey, levelsKey]);
}
