"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  conversationBackgroundOf,
  type ConversationBackground,
  type DrawnChatBackground,
} from "@repo/chat-core/chat-backgrounds";
import { CHAT_BACKGROUND_PHOTO } from "@repo/validation";
import { useLetteredBackground } from "./lettered-background";
import { useChatBackground } from "./use-chat-background";
import { useClientScopeIfAny } from "./use-frapp-client";

/**
 * The background each channel last resolved to, kept on this device so a
 * conversation opened before the channel list has arrived (web's cold start
 * into the last channel; a push tap; a reload into `?channel=`) draws it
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
 *   Web reads `localStorage` synchronously; the phone reads AsyncStorage at
 *   launch, in the same read as the rest of its first-paint cache, and hands
 *   it in (`hydrateKeptChatBackgrounds`); a waiting screen drawn before that
 *   read answers draws it when it does. Both drop it at sign-out and
 *   on another account, and keep it across a chapter switch (it is kept per
 *   chapter).
 */
export const KEPT_CHAT_BACKGROUNDS_LIMIT = 20;

/** One channel's kept paint key: newest first. */
export type KeptChatBackground = [channelId: string, paint: string];

export interface KeptChatBackgroundStorage {
  /** What this device kept for a member and chapter, read at once (web). */
  read?: (userId: string, chapterId: string | null) => KeptChatBackground[];
  /**
   * Everything this device kept, whoever it was kept for (web): read on the
   * first frames before the sign-in has said who is signed in, which on web
   * is an effect after the first render. Safe because web keeps one account's
   * entries at a time (they go at sign-out and on another account), and a
   * channel id names one channel.
   */
  readAny?: () => KeptChatBackground[];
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

/** The kept entries in `value`, read back from storage: pairs of strings. */
export function keptChatBackgroundEntries(
  value: unknown,
): KeptChatBackground[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is KeptChatBackground =>
      Array.isArray(entry) &&
      entry.length === 2 &&
      typeof entry[0] === "string" &&
      typeof entry[1] === "string",
  );
}

/** Each app's storage, set once where it starts. */
export function configureKeptChatBackgrounds(
  next: KeptChatBackgroundStorage | null,
): void {
  storage = next;
}

/**
 * What the phone read from disk for this scope. Answers the merged list, for
 * the caller to write back: a channel kept while the disk was being read is
 * newer than the disk and has not been written yet.
 */
export function hydrateKeptChatBackgrounds(
  userId: string,
  chapterId: string | null,
  entries: readonly KeptChatBackground[],
): KeptChatBackground[] {
  const key = scopeOf(userId, chapterId);
  const next = merged(scopes.get(key) ?? [], entries);
  scopes.set(key, next);
  changed();
  return next;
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
      entries = keptChatBackgroundEntries(
        storage?.read?.(userId, chapterId),
      ).slice(0, KEPT_CHAT_BACKGROUNDS_LIMIT);
    } catch {
      entries = [];
    }
    scopes.set(key, entries);
  }
  return entries;
}

/**
 * The paint key `channelId` last resolved to here, if it was kept. With no
 * member known yet, what the device kept for whoever it was (`readAny`).
 */
export function keptChatBackground(
  userId: string | null,
  chapterId: string | null,
  channelId: string,
): string | undefined {
  const entries = userId ? entriesOf(userId, chapterId) : anyEntries();
  return entries.find(([id]) => id === channelId)?.[1];
}

function anyEntries(): KeptChatBackground[] {
  try {
    return keptChatBackgroundEntries(storage?.readAny?.());
  } catch {
    return [];
  }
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
 * flashes a channel's background.
 */
export function useWaitingBackground(
  channelId: string | null,
): DrawnChatBackground | null {
  const kept = useKeptChatBackground(channelId);
  const { data } = useChatBackground(channelId);
  useKeepChatBackground(channelId, data?.paint);
  const read = useMemo(
    () => (data ? conversationBackgroundOf(data) : undefined),
    [data],
  );
  return useLetteredBackground(
    channelId ? (read === undefined ? kept : read) : null,
  );
}

/**
 * What `channelId` resolved to last time on this device, ready to draw:
 * `null` when it was plain, a photo, or never kept.
 */
export function useKeptChatBackground(
  channelId: string | null,
): ConversationBackground | null {
  const { userId, chapterId } = useClientScopeIfAny();
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const kept = channelId
    ? keptChatBackground(userId, chapterId, channelId)
    : undefined;
  return useMemo(
    () =>
      kept === undefined || kept === CHAT_BACKGROUND_PHOTO
        ? null
        : conversationBackgroundOf({ paint: kept }),
    [kept],
  );
}
