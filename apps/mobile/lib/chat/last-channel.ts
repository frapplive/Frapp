import { useCallback, useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import {
  lastChannelStorageKey,
  parseRecentChannels,
  useActiveChapterId,
  recentChannelsStorageKey,
  withRecentChannel,
} from "@repo/hooks";
import { hasLaunchNotificationTap } from "@/lib/notifications/push";

/**
 * The member's last channel on this phone, and the one-time jump into it when
 * the app opens (owner, 2026-11-05: "Mobile opens up to the last channel you
 * were in. like discord"). The rule for which channel counts is
 * `lastChannelLandingId` in `@repo/hooks`; this file is the phone's storage
 * and the launch bookkeeping. `spec/ui/mobile/navigation.md` § Launch owns the
 * behavior.
 *
 * A token with no `active_chapter_id` is a normal working state (a sole
 * membership resolved server-side), so a missing chapter id still gets a
 * stable key rather than no memory at all.
 */
function key(userId: string, chapterId: string | null): string {
  return lastChannelStorageKey(userId, chapterId ?? "sole");
}

export async function readLastChannel(
  userId: string,
  chapterId: string | null,
): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key(userId, chapterId));
  } catch {
    return null;
  }
}

export function writeLastChannel(
  userId: string,
  chapterId: string | null,
  channelId: string,
): void {
  AsyncStorage.setItem(key(userId, chapterId), channelId).catch(() => {
    /* Best-effort: the next launch opens on the channel list instead. */
  });
}

/**
 * Keeps an open conversation as the member's last channel each time it comes
 * into view. On focus and on a switch to another channel,
 * never on a chapter switch: a chapter switch with a conversation in front
 * (a notification from another chapter) would otherwise save the outgoing
 * chapter's channel under the incoming chapter's key, and the next launch
 * there would find no channel to open. The chapter is read when the write
 * happens.
 *
 * `inSearch` is true once the conversation is known to be a channel rather
 * than a direct message, which Search never lists: it then also joins
 * Search's Recently opened group.
 */
export function useKeepLastChannel(
  viewerId: string | null,
  channelId: string | null,
  inSearch: boolean,
): void {
  const chapterId = useActiveChapterId();
  const chapterRef = useRef(chapterId);
  useEffect(() => {
    chapterRef.current = chapterId;
  }, [chapterId]);
  useFocusEffect(
    useCallback(() => {
      if (channelId && viewerId) {
        writeLastChannel(viewerId, chapterRef.current, channelId);
      }
    }, [viewerId, channelId]),
  );
  // Its own effect: `inSearch` turns off as a chapter switch drops the
  // channel from the list, which must not save the last channel again.
  useFocusEffect(
    useCallback(() => {
      if (channelId && viewerId && inSearch) {
        rememberRecentChannel(viewerId, chapterRef.current, channelId);
      }
    }, [viewerId, channelId, inSearch]),
  );
}

function recentKey(userId: string, chapterId: string | null): string {
  return recentChannelsStorageKey(userId, chapterId ?? "sole");
}

/*
  Writes run one after another, so two channels opened in quick succession
  can't both read the old list and the second drop the first.
*/
let recentWrites: Promise<void> = Promise.resolve();

/**
 * A channel opened is also a recently opened one, for Search's Recently
 * opened group (#6053; `@repo/hooks` `channel-jump.ts` owns the rule).
 * Best-effort: a failed read or write leaves the list as it was.
 */
export function rememberRecentChannel(
  userId: string,
  chapterId: string | null,
  channelId: string,
): void {
  const storageKey = recentKey(userId, chapterId);
  recentWrites = recentWrites
    .then(async () => {
      const stored = parseRecentChannels(
        await AsyncStorage.getItem(storageKey),
      );
      await AsyncStorage.setItem(
        storageKey,
        JSON.stringify(withRecentChannel(stored, channelId)),
      );
    })
    .catch(() => {
      /* Best-effort: Search then lists fewer recently opened channels. */
    });
}

/** The channels this phone opened lately, newest first. */
export async function readRecentChannels(
  userId: string,
  chapterId: string | null,
): Promise<string[]> {
  try {
    await recentWrites;
    return parseRecentChannels(
      await AsyncStorage.getItem(recentKey(userId, chapterId)),
    );
  } catch {
    return [];
  }
}

/*
  Once per app process, and only at launch: launch opens the last channel the
  member was in, then back goes to the Chat tab's list, the way Discord does
  (owner, 2026-11-05; `frapp/chat/launch-channel.ts` makes the jump). The jump
  belongs to launch, not to every return to Chat: coming back from a thread,
  a tab, or the background must leave the member on the list they went back
  to.

  "At launch" is a window from when this module loads (the push runtime
  imports it from the root layout, so that is app start). A list that only
  answers after it (offline, a slow or failed first fetch), or a Chat tab that
  first mounts later, would otherwise pull the member out of whatever they had
  moved on to.
*/
const LAUNCH_WINDOW_MS = 10_000;
let launchStartedAt = Date.now();
// The Chat tab still owes the launch jump.
let launchJumpOwed = true;
// A notification tap decided where this launch goes. Only a fresh process
// clears it.
let launchTapped = false;
// The member has just signed in or joined here, so there may be no last
// channel.
let launchSignedIn = false;

/**
 * Signing in or joining is a launch of its own: the app opens on the last
 * channel this phone had for the account, or, with none, on the one the
 * chapter lands in.
 */
export function launchFromSignIn(): void {
  launchStartedAt = Date.now();
  launchJumpOwed = true;
  launchSignedIn = true;
}

/** Whether this launch came from signing in or joining (`launchFromSignIn`). */
export function launchedFromSignIn(): boolean {
  return launchSignedIn;
}

/**
 * A landing from outside the app's stack (`frapp/shell/land-in-app.ts`)
 * decides where the member goes: the jump stands aside.
 */
export function standAsideForLanding(): void {
  launchJumpOwed = false;
}

/** A notification tap decides where the member goes: the jump stands aside. */
export function standAsideForTap(): void {
  launchTapped = true;
  launchJumpOwed = false;
}

/**
 * Whether the Chat tab may make the launch jump. Claims it on `true`, so it
 * happens at most once, and only inside the launch window, with no tap
 * waiting or taken. Focus is the caller's to check: a tab that claims it
 * while out of focus drops it.
 */
export function claimLaunchJump(now: number = Date.now()): boolean {
  if (!launchJumpOwed) return false;
  launchJumpOwed = false;
  if (launchTapped) return false;
  if (now - launchStartedAt > LAUNCH_WINDOW_MS) return false;
  return !hasLaunchNotificationTap();
}

/**
 * Whether the launch jump may still happen, without claiming it. The Chat
 * tab holds its list behind the skeleton while this is true, so the list
 * never flashes before the last channel opens over it (owner, 2026-11-07).
 */
export function launchJumpOpen(now: number = Date.now()): boolean {
  return (
    launchJumpOwed &&
    !launchTapped &&
    now - launchStartedAt <= LAUNCH_WINDOW_MS &&
    !hasLaunchNotificationTap()
  );
}

/** How long the launch window has left, for a hold that must not outlast it. */
export function chatLaunchWindowLeftMs(now: number = Date.now()): number {
  return Math.max(0, launchStartedAt + LAUNCH_WINDOW_MS - now);
}

/** Test seam: a fresh process, launched at `startedAt`. */
export function resetChatLaunchForTests(startedAt: number = Date.now()): void {
  launchJumpOwed = true;
  launchTapped = false;
  launchSignedIn = false;
  launchStartedAt = startedAt;
}
