import { CHAT_PICKER_WORDS } from "@repo/validation";
import { EMOJI_GROUPS, type EmojiGroup } from "./emoji-data";
import { emojiKey } from "./emoji-recent";
import { type SkinTone, withSkinTone, withoutSkinTone } from "./emoji-skin";

export { canonicalEmoji, emojiKey } from "./emoji-recent";

/**
 * The emoji pickers' sections and search, shared by web
 * (`apps/web/frapp/chat/emoji-grid.tsx`) and the phone
 * (`apps/mobile/frapp/chat/emoji-picker.tsx`), so both offer the same emoji
 * under the same names and a search finds the same thing on each.
 *
 * This module imports the ~110 KB catalog. Anything that only needs the quick
 * reactions or a spelling imports `./emoji-recent`, which does not, so the
 * catalog stays in the picker's own lazy chunk.
 */

/** Emoji per line: eight 44pt cells fit the narrowest supported phone. */
export const EMOJI_COLUMNS = 8;

function emojiOf(entry: string): string {
  return entry.slice(0, entry.indexOf("|"));
}

let labels: Map<string, string> | null = null;

/**
 * An emoji's name ("face with tears of joy"), for the web picker's footer
 * and an accessible label. Matched without variation selectors, so one
 * stored as `👍` finds emojibase's `👍️`. Undefined for one the catalog
 * doesn't hold.
 */
export function emojiLabel(emoji: string): string | undefined {
  if (!labels) {
    labels = new Map();
    for (const group of EMOJI_GROUPS) {
      for (const entry of group.entries) {
        const [e, label = ""] = entry.split("|");
        labels.set(emojiKey(e!), label);
      }
    }
  }
  // A toned emoji goes by its untoned name, as Slack's picker footer names it.
  return labels.get(emojiKey(withoutSkinTone(emoji)));
}

/**
 * One section of the new look's picker (#6735): "Frequently used", a group,
 * or a search's matches (`name` empty). `emojiLines` lays them out.
 */
export interface EmojiPickerSection {
  key: string;
  name: string;
  emojis: string[];
}

/**
 * The new look's picker, by section. Empty search: the member's frequent
 * emoji (when there are any) under "Frequently used", then every group in
 * emojibase order. Otherwise one unnamed section of the matches, best
 * first (`matchingEmoji`). Every emoji that takes a skin tone is shown
 * in `tone`; the frequent ones are shown as they were used.
 */
export function emojiPickerSections(
  search: string,
  {
    groups = EMOJI_GROUPS,
    frequent = [],
    tone = 0,
  }: {
    groups?: readonly EmojiGroup[];
    /** Most used first (`@repo/chat-core/emoji-frequent`). */
    frequent?: readonly string[];
    tone?: SkinTone;
  } = {},
): EmojiPickerSection[] {
  const toned = (emoji: string) => withSkinTone(emoji, tone);
  if (search.trim()) {
    const emojis = matchingEmoji(search, groups).map(toned);
    return emojis.length > 0 ? [{ key: "search", name: "", emojis }] : [];
  }
  return [
    ...(frequent.length > 0
      ? [
          {
            key: "frequent",
            name: CHAT_PICKER_WORDS.frequent,
            emojis: [...frequent],
          },
        ]
      : []),
    ...groups.map((group) => ({
      key: group.name,
      name: group.name,
      emojis: group.entries.map((entry) => toned(emojiOf(entry))),
    })),
  ];
}

/** One line of the picker: up to `EMOJI_COLUMNS` emoji of one section. */
export interface EmojiLine {
  key: string;
  /** How many emoji come before its first. */
  start: number;
  emojis: string[];
}

/** The sections laid out in lines, each section's own, as both pickers draw. */
export function emojiLines(
  sections: readonly EmojiPickerSection[],
): EmojiLine[][] {
  let start = 0;
  return sections.map(({ key, emojis }) => {
    const lines: EmojiLine[] = [];
    for (let at = 0; at < emojis.length; at += EMOJI_COLUMNS) {
      const line = emojis.slice(at, at + EMOJI_COLUMNS);
      lines.push({ key: `${key}-${at}`, start, emojis: line });
      start += line.length;
    }
    return lines;
  });
}

/**
 * The emoji whose name or tags contain every word typed, best match first:
 * the emoji named exactly what was typed, then names that start with it, then
 * any other name holding it, then tags only. "fire" puts the flame ahead of
 * the firefighter, and both ahead of the fire engine's tags.
 */
function matchingEmoji(
  search: string,
  groups: readonly EmojiGroup[],
): string[] {
  const query = search.toLowerCase().trim().replace(/\s+/g, " ");
  const words = query.split(" ");
  const ranked: { emoji: string; rank: number; order: number }[] = [];
  let order = 0;
  for (const group of groups) {
    for (const entry of group.entries) {
      order += 1;
      const [emoji, label = "", tags = ""] = entry.split("|");
      const text = `${label} ${tags}`;
      if (!words.every((word) => text.includes(word))) continue;
      const rank =
        label === query
          ? 0
          : label.startsWith(query)
            ? 1
            : label.includes(query)
              ? 2
              : 3;
      ranked.push({ emoji: emoji!, rank, order });
    }
  }
  ranked.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return ranked.map((r) => r.emoji);
}
