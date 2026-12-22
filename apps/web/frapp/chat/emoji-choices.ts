"use client";

import { useSyncExternalStore } from "react";
import {
  FREQUENT_EMOJI_STORAGE_KEY,
  parseFrequentEmoji,
  quickReactionsFrom,
  rankFrequentEmoji,
  seedFromRecentEmoji,
  serializeFrequentEmoji,
  withEmojiUse,
  type EmojiUse,
} from "@repo/chat-core/emoji-frequent";
import {
  RECENT_EMOJI_STORAGE_KEY,
  parseRecentEmoji,
} from "@repo/chat-core/emoji-recent";
import {
  SKIN_TONE_STORAGE_KEY,
  parseSkinTone,
  type SkinTone,
} from "@repo/chat-core/emoji-skin";
import { recordRecentEmoji } from "@/lib/chat/recent-emoji";

/**
 * The member's emoji choices on this browser (#6735): the emoji they use most
 * (`@repo/chat-core/emoji-frequent`), which fill the toolbar's quick slots
 * and the picker's first section, and their skin tone.
 *
 * localStorage, best-effort, as the recents are: a private window or blocked
 * site data reads as a new member's (the four default reactions, no tone),
 * and a choice made there holds for the page. The `storage` event carries a
 * choice made in another tab.
 */

/** One stored value with its readers, cached until storage changes. */
function localValue<T>(key: string, read: (raw: string | null) => T) {
  const listeners = new Set<() => void>();
  let snapshot: { value: T } | null = null;
  const load = (): T => {
    try {
      return read(window.localStorage.getItem(key));
    } catch {
      // Storage that throws keeps what this page already holds.
      return snapshot ? snapshot.value : read(null);
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== key) return;
    snapshot = null;
    for (const listener of listeners) listener();
  };
  return {
    get(): T {
      if (snapshot === null) snapshot = { value: load() };
      return snapshot.value;
    },
    subscribe(listener: () => void): () => void {
      if (listeners.size === 0) window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          window.removeEventListener("storage", onStorage);
          // Nothing hears other tabs' writes now, so the next reader reads
          // storage afresh rather than this page's last copy, as the
          // recents' store does (`lib/chat/recent-emoji.ts`).
          snapshot = null;
        }
      };
    },
    /** Stores `value` (best-effort) and tells every reader. */
    set(value: T, raw: string): void {
      snapshot = { value };
      try {
        window.localStorage.setItem(key, raw);
      } catch {
        /* Best-effort: the choice holds for this page. */
      }
      for (const listener of listeners) listener();
    },
    /** Reads storage afresh, for a write on top of another tab's. */
    fresh(): T {
      snapshot = { value: load() };
      return snapshot.value;
    },
    forget(): void {
      snapshot = null;
    },
  };
}

/**
 * The stored uses. A browser with recents from before frequent emoji starts
 * from them (`seedFromRecentEmoji`), so its quick row is already its own.
 */
const uses = localValue<readonly EmojiUse[]>(
  FREQUENT_EMOJI_STORAGE_KEY,
  (raw) => {
    const stored = parseFrequentEmoji(raw);
    if (stored) return stored;
    let recent: string[] = [];
    try {
      recent = parseRecentEmoji(
        window.localStorage.getItem(RECENT_EMOJI_STORAGE_KEY),
      );
    } catch {
      /* No storage: a new member's list. */
    }
    return seedFromRecentEmoji(recent, Date.now());
  },
);

const tone = localValue<SkinTone>(SKIN_TONE_STORAGE_KEY, parseSkinTone);

let ranked: { from: readonly EmojiUse[]; list: readonly string[] } | null =
  null;

/** The ranking, kept while the uses are the same array, for a stable snapshot. */
function frequentSnapshot(): readonly string[] {
  const from = uses.get();
  if (ranked?.from !== from) {
    ranked = { from, list: rankFrequentEmoji(from, Date.now()) };
  }
  return ranked.list;
}

const NO_EMOJI: readonly string[] = [];

/** Most used first; empty until the first use on this browser. */
export function useFrequentEmoji(): readonly string[] {
  return useSyncExternalStore(uses.subscribe, frequentSnapshot, () => NO_EMOJI);
}

let quick: { from: readonly string[]; list: readonly string[] } | null = null;

function sameEmoji(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((emoji, at) => emoji === b[at]);
}

function quickSnapshot(): readonly string[] {
  const from = frequentSnapshot();
  if (quick?.from !== from) {
    const list = quickReactionsFrom(from);
    // The same four keep the same array: changing conversation reads storage
    // afresh, and every message's row of reactions would draw again for it.
    const same = quick && sameEmoji(quick.list, list);
    quick = { from, list: same ? quick!.list : list };
  }
  return quick.list;
}

const DEFAULT_QUICK = quickReactionsFrom([]);

/** The toolbar's four quick reactions: the member's top four, else defaults. */
export function useQuickReactions(): readonly string[] {
  return useSyncExternalStore(
    uses.subscribe,
    quickSnapshot,
    () => DEFAULT_QUICK,
  );
}

/** Records an emoji the member just reacted with or wrote. */
export function recordEmojiUse(emoji: string): void {
  // On top of what another tab stored since, not over it.
  const next = withEmojiUse(uses.fresh(), emoji, Date.now());
  uses.set(next, serializeFrequentEmoji(next));
  // The current look's picker still opens on the recents.
  recordRecentEmoji(emoji);
}

/** The member's skin tone, 0 (the default yellow) until they pick one. */
export function useSkinTone(): SkinTone {
  return useSyncExternalStore(tone.subscribe, tone.get, () => 0);
}

export function chooseSkinTone(next: SkinTone): void {
  tone.set(next, String(next));
}

/** Test seam: forget what this page has read. */
export function resetEmojiChoicesForTests(): void {
  uses.forget();
  tone.forget();
  ranked = null;
  quick = null;
}
