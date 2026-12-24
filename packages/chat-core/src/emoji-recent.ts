/**
 * The quick reactions, how two spellings of one emoji compare, and the recent
 * emoji an older build stored, without the emoji catalog (`./emoji` imports
 * that), so a message row's quick-reaction bar doesn't pull ~110 KB into the
 * chunk that paints the thread.
 *
 * Nothing writes the recents now: the pickers rank by fading frequency
 * (`./emoji-frequent`). A device that has none of those yet starts from its
 * recents (`seedFromRecentEmoji`).
 */

/**
 * The four one-tap reactions on web's hover bar and mobile's long-press
 * sheet, in that order on both. One list so the two can't drift.
 */
export const QUICK_REACTIONS: readonly string[] = ["👍", "🙏", "✅", "🔥"];

/** The most recents an older build kept. */
export const RECENT_EMOJI_LIMIT = 16;

/** Storage key on both surfaces. `v1`: a space-separated list, newest first. */
export const RECENT_EMOJI_STORAGE_KEY = "frapp.recent-emoji.v1";

/**
 * An emoji with its variation selectors dropped, for comparing two spellings
 * of one emoji: emojibase writes thumbs up as `👍️` (with U+FE0F), the quick
 * row and older reactions as `👍`. Reactions are keyed by the exact string, so
 * a picker must hand back the spelling already in use.
 */
export function emojiKey(emoji: string): string {
  return emoji.replace(/[\uFE0E\uFE0F]/gu, "");
}

/**
 * The spelling to react with: one of `existing` (the quick row, the message's
 * current reactions) when it is the same emoji, else the picker's own.
 */
export function canonicalEmoji(
  emoji: string,
  existing: readonly string[],
): string {
  const key = emojiKey(emoji);
  return existing.find((e) => emojiKey(e) === key) ?? emoji;
}

/**
 * Whether a stored token is one emoji: a pictograph (which ℹ️ is, though
 * Unicode also files U+2139 as a letter), a flag's regional indicators, or a
 * keycap (digit, U+FE0F, U+20E3), with no ASCII letter or bare digit, and at
 * most a dozen code points (the longest ZWJ family is 11).
 */
function isEmojiToken(token: string): boolean {
  if (!token || [...token].length > 12) return false;
  if (/^[0-9#*]\uFE0F?\u20E3$/u.test(token)) return true;
  return (
    /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(token) &&
    !/[A-Za-z0-9]/.test(token)
  );
}

/**
 * The stored list, read defensively: storage is the member's own browser or
 * phone, but a value from an older build or a hand edit must not put a
 * paragraph in a 38px cell.
 */
export function parseRecentEmoji(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const token of raw.split(" ")) {
    if (!isEmojiToken(token)) continue;
    const key = emojiKey(token);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
    if (out.length === RECENT_EMOJI_LIMIT) break;
  }
  return out;
}
