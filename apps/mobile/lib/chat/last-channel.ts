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

/**
 * The member's last channel on this phone, which a swipe left on Chat home
 * brings back (`swipe-to-last.ts`), and the ones they opened lately, which
 * Search lists. Nothing opens the last channel by itself
 * (`spec/ui/mobile/navigation.md` § Launch). The rule for which channel
 * counts is `lastChannelLandingId` in `@repo/hooks`; this file is the phone's
 * storage.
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

function writeLastChannel(
  userId: string,
  chapterId: string | null,
  channelId: string,
): void {
  AsyncStorage.setItem(key(userId, chapterId), channelId).catch(() => {
    /* Best-effort: the swipe then brings back the one before it, or none. */
  });
}

/**
 * Keeps an open conversation as the member's last channel each time it comes
 * into view. On focus and on a switch to another channel,
 * never on a chapter switch: a chapter switch with a conversation in front
 * (a notification from another chapter) would otherwise save the outgoing
 * chapter's channel under the incoming chapter's key, and the swipe there
 * would find no channel to bring back. The chapter is read when the write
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
