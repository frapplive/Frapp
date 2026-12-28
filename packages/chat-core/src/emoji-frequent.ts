/**
 * The member's frequently used emoji (#6735): the new look's quick reactions
 * (web's hover toolbar, the phone's press-and-hold row) and the picker's
 * first section. Without the emoji catalogue, like `./emoji-recent`, so a
 * message row can rank them without pulling the catalogue into its chunk.
 *
 * Frequent, but fading: each use counts for less as it ages (half again every
 * `FREQUENT_EMOJI_HALF_LIFE_DAYS`). Paul picked frequent over recent for the
 * quick row (2026-12-03); a plain count is what Discord's members ask to reset,
 * because an emoji used a lot last month keeps its slot long after they've
 * moved on, and the fade lets this week's emoji overtake it. Slack and
 * WhatsApp rank theirs the same way. Kept per device.
 */

import { QUICK_REACTIONS, emojiKey, parseRecentEmoji } from "./emoji-recent";

/** Storage key on both surfaces. `v1`: JSON `[[emoji, score, at], ...]`. */
export const FREQUENT_EMOJI_STORAGE_KEY = "frapp.frequent-emoji.v1";

/** How many emoji are kept, ranked: the picker's section shows two lines. */
export const FREQUENT_EMOJI_LIMIT = 16;

/** How many the store remembers below the shown ones, so a climber has a score. */
const KEPT_LIMIT = 48;

/** A use counts half as much after this many days. */
export const FREQUENT_EMOJI_HALF_LIFE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** One emoji's standing: its score as of `at` (ms since the epoch). */
export interface EmojiUse {
  emoji: string;
  score: number;
  at: number;
}

function decayed(use: EmojiUse, now: number): number {
  const days = Math.max(0, now - use.at) / DAY_MS;
  return use.score * 0.5 ** (days / FREQUENT_EMOJI_HALF_LIFE_DAYS);
}

/** `uses` with one more use of `emoji` at `now`, the weakest dropped. */
export function withEmojiUse(
  uses: readonly EmojiUse[],
  emoji: string,
  now: number,
): EmojiUse[] {
  const key = emojiKey(emoji);
  const before = uses.find((use) => emojiKey(use.emoji) === key);
  const next: EmojiUse = {
    emoji,
    score: (before ? decayed(before, now) : 0) + 1,
    at: now,
  };
  return [next, ...uses.filter((use) => emojiKey(use.emoji) !== key)]
    .sort((a, b) => decayed(b, now) - decayed(a, now) || b.at - a.at)
    .slice(0, KEPT_LIMIT);
}

/** Most used first, as of `now`, at most `FREQUENT_EMOJI_LIMIT`. */
export function rankFrequentEmoji(
  uses: readonly EmojiUse[],
  now: number,
): string[] {
  return [...uses]
    .sort((a, b) => decayed(b, now) - decayed(a, now) || b.at - a.at)
    .slice(0, FREQUENT_EMOJI_LIMIT)
    .map((use) => use.emoji);
}

/**
 * The quick reactions: the member's top `count`, topped up from
 * `QUICK_REACTIONS` while they have fewer, so a new member sees the four
 * defaults and a member with one favourite sees it first.
 */
export function quickReactionsFrom(
  frequent: readonly string[],
  count: number = QUICK_REACTIONS.length,
): string[] {
  const out = frequent.slice(0, count);
  const taken = new Set(out.map(emojiKey));
  for (const emoji of QUICK_REACTIONS) {
    if (out.length >= count) break;
    if (taken.has(emojiKey(emoji))) continue;
    out.push(emoji);
    taken.add(emojiKey(emoji));
  }
  return out;
}

/**
 * The first list for a browser or phone with recents but no frequent emoji
 * yet: the recents, in their order, each worth less than one fresh use, so
 * the member's first quick row is what they used last rather than the
 * defaults, and a real use overtakes the seed.
 */
export function seedFromRecentEmoji(
  recent: readonly string[],
  now: number,
): EmojiUse[] {
  return recent.map((emoji, index) => ({
    emoji,
    score: (recent.length - index) / (recent.length + 1),
    at: now,
  }));
}

/**
 * The stored list, read defensively, as the recents are: an entry that isn't
 * one emoji with a finite score and time is dropped.
 */
export function parseFrequentEmoji(raw: unknown): EmojiUse[] | null {
  if (typeof raw !== "string") return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;
  const out: EmojiUse[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!Array.isArray(item) || item.length !== 3) continue;
    const [emoji, score, at] = item as unknown[];
    if (typeof score !== "number" || !Number.isFinite(score) || score <= 0) {
      continue;
    }
    if (typeof at !== "number" || !Number.isFinite(at)) continue;
    // One token through the recents' own check, so a hand edit can't put a
    // paragraph in a cell.
    const [checked] = parseRecentEmoji(emoji);
    if (!checked || checked !== emoji) continue;
    const key = emojiKey(checked);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ emoji: checked, score, at });
    if (out.length === KEPT_LIMIT) break;
  }
  return out;
}

export function serializeFrequentEmoji(uses: readonly EmojiUse[]): string {
  return JSON.stringify(uses.map((use) => [use.emoji, use.score, use.at]));
}

/**
 * The member's emoji in order of use, and the quick row they fill, for a
 * store of `EmojiUse`: the same array back while the uses are the same, and
 * the same quick row while its emoji are. Every message's row of reactions
 * would draw again for a new one.
 */
export function emojiRanking(quickCount?: number) {
  let ranked: { from: readonly EmojiUse[]; list: string[] } | null = null;
  let quick: { from: readonly string[]; list: string[] } | null = null;
  const frequent = (uses: readonly EmojiUse[]): readonly string[] => {
    if (ranked?.from !== uses) {
      ranked = { from: uses, list: rankFrequentEmoji(uses, Date.now()) };
    }
    return ranked.list;
  };
  return {
    frequent,
    quick(uses: readonly EmojiUse[]): readonly string[] {
      const from = frequent(uses);
      if (quick?.from !== from) {
        const list = quickReactionsFrom(from, quickCount);
        const same = quick !== null && isSameList(quick.list, list);
        quick = { from, list: same ? quick!.list : list };
      }
      return quick.list;
    },
    /** Test seam: back to a fresh page. */
    forget() {
      ranked = null;
      quick = null;
    },
  };
}

const isSameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((emoji, at) => emoji === b[at]);
