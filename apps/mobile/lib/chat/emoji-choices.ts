import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { recordRecentEmoji } from "./recent-emoji";

/**
 * The member's emoji choices on this phone (#6735), the twin of web's
 * `frapp/chat/emoji-choices.ts` over the same storage keys and the same
 * shared rules: the emoji they use most (`@repo/chat-core/emoji-frequent`),
 * which fill the quick reactions and the picker's Frequently used row, and
 * their skin tone, which the picker sets (`frapp/chat/emoji-picker.tsx`,
 * #6978).
 *
 * AsyncStorage, read once and best-effort, as the recents are
 * (`./recent-emoji`): a storage error reads as a new member's (the four
 * default reactions, no tone), and a failed write keeps the choice until the
 * app restarts. A use waits for the read, then lands on top of what was
 * stored, so a reaction on a cold start doesn't wipe the earlier ones; and
 * when the read failed, a use counts for this run but isn't written, so it
 * can't overwrite a stored list the phone couldn't see.
 */
const NO_USES: readonly EmojiUse[] = [];
let uses: readonly EmojiUse[] = NO_USES;
let tone: SkinTone = 0;
let hydration: Promise<void> | null = null;
/** The stored read failed: what this run holds isn't all there is. */
let readFailed = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

/**
 * Reads the stored uses and tone. A phone with recents from before frequent
 * emoji starts from them (`seedFromRecentEmoji`), so its quick row is
 * already its own.
 */
function hydrate(): Promise<void> {
  if (!hydration) {
    hydration = AsyncStorage.multiGet([
      FREQUENT_EMOJI_STORAGE_KEY,
      RECENT_EMOJI_STORAGE_KEY,
      SKIN_TONE_STORAGE_KEY,
    ])
      .then((pairs) => {
        const raw = new Map(pairs);
        const stored = parseFrequentEmoji(
          raw.get(FREQUENT_EMOJI_STORAGE_KEY) ?? null,
        );
        uses =
          stored ??
          seedFromRecentEmoji(
            parseRecentEmoji(raw.get(RECENT_EMOJI_STORAGE_KEY) ?? null),
            Date.now(),
          );
        tone = parseSkinTone(raw.get(SKIN_TONE_STORAGE_KEY) ?? null);
        notify();
      })
      .catch(() => {
        // A new member's choices for this run, never written over the store.
        readFailed = true;
      });
  }
  return hydration;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void hydrate();
  return () => {
    listeners.delete(listener);
  };
}

let ranked: { from: readonly EmojiUse[]; list: readonly string[] } | null =
  null;

/** The ranking, kept while the uses are the same array, for a stable snapshot. */
function frequentSnapshot(): readonly string[] {
  if (ranked?.from !== uses) {
    ranked = { from: uses, list: rankFrequentEmoji(uses, Date.now()) };
  }
  return ranked.list;
}

/**
 * How many emoji the phone's press-and-hold row offers before its +: up to
 * six of the member's frequent emoji (Paul's pick on #6735, 2026-12-03;
 * web's hover toolbar keeps four). A new member sees the four defaults.
 */
export const PHONE_QUICK_ROW = 6;

let quick: { from: readonly string[]; list: readonly string[] } | null = null;

function quickSnapshot(): readonly string[] {
  const from = frequentSnapshot();
  if (quick?.from !== from) {
    quick = { from, list: quickReactionsFrom(from, PHONE_QUICK_ROW) };
  }
  return quick.list;
}

/** The member's emoji, most used first: the picker's Frequently used row. */
export function useFrequentEmoji(): readonly string[] {
  return useSyncExternalStore(subscribe, frequentSnapshot, frequentSnapshot);
}

/**
 * The press-and-hold row's quick reactions: the member's top six, topped up
 * from the four defaults while they have fewer (`PHONE_QUICK_ROW`).
 */
export function useQuickReactions(): readonly string[] {
  return useSyncExternalStore(subscribe, quickSnapshot, quickSnapshot);
}

/**
 * Records an emoji the member just reacted with. Only an add counts:
 * taking one's own reaction back and adding it again mustn't climb it up
 * the quick row.
 */
export function recordEmojiUse(emoji: string): void {
  void hydrate().then(() => {
    uses = withEmojiUse(uses, emoji, Date.now());
    notify();
    if (readFailed) return;
    AsyncStorage.setItem(
      FREQUENT_EMOJI_STORAGE_KEY,
      serializeFrequentEmoji(uses),
    ).catch(() => {
      /* Best-effort: the ranking holds until the app restarts. */
    });
  });
  // Today's emoji sheet still opens on the recents.
  recordRecentEmoji(emoji);
}

const toneSnapshot = () => tone;

/** The member's skin tone, 0 (the default yellow) until they pick one. */
export function useSkinTone(): SkinTone {
  return useSyncExternalStore(subscribe, toneSnapshot, toneSnapshot);
}

/**
 * The member's pick of skin tone, for every emoji that takes one. Written
 * best-effort; it lands on top of the stored read, as a use does.
 */
export function chooseSkinTone(next: SkinTone): void {
  void hydrate().then(() => {
    tone = next;
    notify();
    if (readFailed) return;
    AsyncStorage.setItem(SKIN_TONE_STORAGE_KEY, String(next)).catch(() => {
      /* Best-effort: the tone holds until the app restarts. */
    });
  });
}

/** Test seam: back to a fresh process. */
export function resetEmojiChoicesForTests(): void {
  uses = NO_USES;
  tone = 0;
  hydration = null;
  readFailed = false;
  ranked = null;
  quick = null;
  listeners.clear();
}
