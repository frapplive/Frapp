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
 * into view, in either Frapp. On focus and on a switch to another channel,
 * never on a chapter switch: a chapter switch with a conversation in front
 * (a notification from another chapter) would otherwise save the outgoing
 * chapter's channel under the incoming chapter's key, and the next launch
 * there would find no channel to open. The chapter is read when the write
 * happens.
 */
export function useKeepLastChannel(
  viewerId: string | null,
  channelId: string | null,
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
 * opened group (#6053; `@repo/hooks` `channel-jump.ts` owns the rule). The
 * thread calls it once the channel is known not to be a direct message, which
 * Search never lists. Best-effort: a failed read or write leaves the list as
 * it was.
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
  Once per app process, and only at launch. The jump belongs to launch, not to
  every return to chat home: coming back from a thread, a tab, or the
  background must leave the member on the list they went back to.

  "At launch" is a window from when this module loads (the push runtime
  imports it from the root layout, so that is app start). A list that only
  answers after it (offline, a slow or failed first fetch), or a chat home that
  first mounts later (the app launched into another tab, and tabs mount
  lazily), would otherwise pull the member out of whatever they had moved on
  to. Chat home also settles it when it loses focus.
*/
const LAUNCH_WINDOW_MS = 10_000;
let launchStartedAt = Date.now();
let launchSettled = false;
let launchTaken = false;
// Launch went to the new Frapp, whose Chat tab still owes the jump.
let newFrappLaunchOwed = false;
// A notification tap decided where this launch goes. Only a fresh process
// clears it, so a hand-off to the new Frapp after the tap can't undo it.
let launchTapped = false;

/**
 * Called when the member leaves chat home: they have chosen somewhere else,
 * and the last channel must not open on top. A notification tap goes through
 * `standAsideForTap`, which also stops the new Frapp's jump.
 */
export function settleChatLaunch(): void {
  launchSettled = true;
}

/**
 * A notification tap decides where the member goes, in either Frapp: chat
 * home's jump stands aside, and so does the new Frapp's Chat tab's.
 */
export function standAsideForTap(): void {
  launchSettled = true;
  launchTapped = true;
  newFrappLaunchOwed = false;
}

/**
 * Whether a notification tap decided where this launch goes: one taken by
 * the push runtime, or one that launched the app and hasn't been taken yet.
 * The launch's move to the new Frapp stands aside for it (#8023), as both
 * jumps to the last channel do.
 */
export function launchWasTapped(): boolean {
  return launchTapped || hasLaunchNotificationTap();
}

/**
 * Launch went to the new Frapp, for an account whose preview switch is on
 * (`components/new-frapp-row.tsx`), so chat home must not open a channel
 * over it. It settles the launch, and it also stops a jump chat home has
 * already claimed and is still reading storage for, which `settleChatLaunch`
 * cannot. Chat home's own blur never calls this, so its effects re-running
 * leave a claimed jump alone.
 *
 * The jump moves with the launch: the new Frapp's Chat tab makes it instead
 * (`claimNewFrappLaunch`), so the member lands in their last channel in
 * either Frapp (#7153).
 */
export function takeChatLaunch(): void {
  launchSettled = true;
  launchTaken = true;
  newFrappLaunchOwed = true;
}

/**
 * Whether the new Frapp's Chat tab may make the launch jump that
 * `takeChatLaunch` handed it. Claims it on `true`, so it happens at most
 * once, and only inside the launch window, with no tap waiting or taken: a
 * tap the push runtime took before the hand-off still wins. Focus is the
 * caller's to check: a tab that claims it while out of focus drops it.
 */
export function claimNewFrappLaunch(now: number = Date.now()): boolean {
  if (!newFrappLaunchOwed) return false;
  newFrappLaunchOwed = false;
  if (launchTapped) return false;
  if (now - launchStartedAt > LAUNCH_WINDOW_MS) return false;
  return !hasLaunchNotificationTap();
}

/**
 * Whether the new Frapp's jump may still happen, without claiming it. The
 * Chat tab holds its list behind the skeleton while this is true, so the
 * list never flashes before the last channel opens over it (owner,
 * 2026-11-07), as chat home does with `chatLaunchOpen`.
 */
export function newFrappLaunchOpen(now: number = Date.now()): boolean {
  return (
    newFrappLaunchOwed &&
    !launchTapped &&
    now - launchStartedAt <= LAUNCH_WINDOW_MS &&
    !hasLaunchNotificationTap()
  );
}

/** Whether launch was taken from under a jump chat home had claimed. */
export function chatLaunchTaken(): boolean {
  return launchTaken;
}

/**
 * Whether chat home may still make the launch jump. Claims it on `true`, so
 * the jump happens at most once. Past the launch window, or with a tap that
 * launched the app and has not been taken yet, it settles without jumping.
 */
export function claimChatLaunch(now: number = Date.now()): boolean {
  if (launchSettled) return false;
  launchSettled = true;
  if (now - launchStartedAt > LAUNCH_WINDOW_MS) return false;
  return !hasLaunchNotificationTap();
}

/**
 * Whether the launch jump may still happen, without claiming it. Chat home
 * holds its list behind the skeleton while this is true, so the list never
 * flashes before the last channel opens over it (owner, 2026-11-07).
 */
export function chatLaunchOpen(now: number = Date.now()): boolean {
  return (
    !launchSettled &&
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
  launchSettled = false;
  launchTaken = false;
  newFrappLaunchOwed = false;
  launchTapped = false;
  launchStartedAt = startedAt;
}
