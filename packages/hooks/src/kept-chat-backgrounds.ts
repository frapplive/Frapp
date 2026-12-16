"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  conversationBackgroundOf,
  type ConversationBackground,
} from "@repo/chat-core/chat-backgrounds";
import { CHAT_BACKGROUND_PHOTO } from "@repo/validation";
import { useChatBackground } from "./use-chat-background";
import { useClientScopeIfAny } from "./use-frapp-client";

/**
 * The background each channel last resolved to, kept on this device so a
 * conversation opened before the channel list has arrived (a cold start into
 * the last channel, #7153; a push tap; a reload into `?channel=`) draws it
 * from its first frame (#8037). Without the list's row the screen can't tell
 * a direct conversation, which is always plain, from a channel that follows
 * the chapter's default, so it can't guess the way
 * `useConversationBackground` does (#8028); what this channel resolved to
 * last time is the guess instead.
 *
 * - **What is kept**: the read's `paint` key, `plain` included (a direct
 *   conversation resolves plain, so it stays plain here too). A photo is kept
 *   only as `photo`: its address is signed and expires, so a photo channel
 *   waits for its read as before.
 * - **How many**: the last {@link KEPT_CHAT_BACKGROUNDS_LIMIT} channels
 *   opened, per member and chapter. Not aged: it is a guess, and the
 *   channel's own read, started at the same moment, corrects it.
 * - **Where**: each app hands its storage in (`configureKeptChatBackgrounds`).
 *   Web reads `localStorage` synchronously; the phone reads AsyncStorage with
 *   the rest of its first-paint cache before the launch logo lifts and hands
 *   it in (`hydrateKeptChatBackgrounds`). Both drop it with that cache at
 *   sign-out and account swap.
 */
export const KEPT_CHAT_BACKGROUNDS_LIMIT = 20;

/** One channel's kept paint key: newest first. */
export type KeptChatBackground = [channelId: string, paint: string];

export interface KeptChatBackgroundStorage {
  /** What this device kept for a member and chapter, read at once (web). */
  read?: (userId: string, chapterId: string | null) => KeptChatBackground[];
  write: (
    userId: string,
    chapterId: string | null,
    entries: readonly KeptChatBackground[],
  ) => void;
}

let storage: KeptChatBackgroundStorage | null = null;
const scopes = new Map<string, KeptChatBackground[]>();

// A waiting screen re-reads when the phone's disk answers after it drew.
const listeners = new Set<() => void>();
let version = 0;
function changed(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function scopeOf(userId: string, chapterId: string | null): string {
  return `${userId}\u0000${chapterId ?? "none"}`;
}

/** Each app's storage, set once where it starts. */
export function configureKeptChatBackgrounds(
  next: KeptChatBackgroundStorage | null,
): void {
  storage = next;
}

/** What the phone read from disk for this scope, before anything renders. */
export function hydrateKeptChatBackgrounds(
  userId: string,
  chapterId: string | null,
  entries: readonly KeptChatBackground[],
): void {
  const key = scopeOf(userId, chapterId);
  // A channel opened while the disk was being read is newer than the disk.
  const live = scopes.get(key) ?? [];
  scopes.set(key, merged(live, entries));
  changed();
}

function merged(
  newer: readonly KeptChatBackground[],
  older: readonly KeptChatBackground[],
): KeptChatBackground[] {
  const seen = new Set(newer.map(([channelId]) => channelId));
  return [
    ...newer,
    ...older.filter(([channelId]) => !seen.has(channelId)),
  ].slice(0, KEPT_CHAT_BACKGROUNDS_LIMIT);
}

function entriesOf(userId: string, chapterId: string | null) {
  const key = scopeOf(userId, chapterId);
  let entries = scopes.get(key);
  if (entries === undefined) {
    try {
      entries = (storage?.read?.(userId, chapterId) ?? []).slice(
        0,
        KEPT_CHAT_BACKGROUNDS_LIMIT,
      );
    } catch {
      entries = [];
    }
    scopes.set(key, entries);
  }
  return entries;
}

/** The paint key `channelId` last resolved to here, if it was kept. */
export function keptChatBackground(
  userId: string,
  chapterId: string | null,
  channelId: string,
): string | undefined {
  return entriesOf(userId, chapterId).find(([id]) => id === channelId)?.[1];
}

/** A channel's read answered: keep it, first. */
export function keepChatBackground(
  userId: string,
  chapterId: string | null,
  channelId: string,
  paint: string,
): void {
  const entries = entriesOf(userId, chapterId);
  if (entries[0]?.[0] === channelId && entries[0][1] === paint) return;
  const next = merged([[channelId, paint]], entries);
  scopes.set(scopeOf(userId, chapterId), next);
  try {
    storage?.write(userId, chapterId, next);
  } catch {
    // A guess that wasn't written costs one plain first frame.
  }
}

/** Sign-out, an account swap: what this device keeps goes with them. */
export function forgetKeptChatBackgrounds(): void {
  scopes.clear();
  changed();
}

/** Keeps what a channel's read resolved to, for its next cold open. */
export function useKeepChatBackground(
  channelId: string | null,
  paint: string | undefined,
): void {
  const { userId, chapterId } = useClientScopeIfAny();
  useEffect(() => {
    if (!userId || !channelId || paint === undefined) return;
    keepChatBackground(userId, chapterId, channelId, paint);
  }, [userId, chapterId, channelId, paint]);
}

/**
 * What a conversation draws while it waits for the channel list (#8037):
 * its own read once it answers (started here, so it runs beside the list's
 * read rather than after it, under the key the conversation reads too); until
 * then what this channel resolved to last time on this device; else plain.
 * It never guesses the chapter's default, so a direct conversation never
 * flashes a channel's background. `direct` is for a screen that knows it
 * shows a direct conversation (web's Messages), which is always plain.
 */
export function useWaitingBackground(
  channelId: string | null,
  direct = false,
): ConversationBackground | null {
  const { userId, chapterId } = useClientScopeIfAny();
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const asked = direct ? null : channelId;
  const { data } = useChatBackground(asked);
  useKeepChatBackground(asked, data?.paint);
  if (!asked) return null;
  if (data) {
    return conversationBackgroundOf({
      paint: data.paint,
      photo_url: data.photo_url,
    });
  }
  const kept = userId
    ? keptChatBackground(userId, chapterId, asked)
    : undefined;
  if (kept === undefined || kept === CHAT_BACKGROUND_PHOTO) return null;
  return conversationBackgroundOf({ paint: kept });
}
