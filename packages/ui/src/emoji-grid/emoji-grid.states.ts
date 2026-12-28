import type { SkinTone } from "@repo/chat-core/emoji-skin";
import { CHAT_PICKER_WORDS } from "@repo/validation";

const emoji = (...points: number[]) =>
  points.map((point) => String.fromCodePoint(point));
const SMILEYS = emoji(
  0x1f600,
  0x1f603,
  0x1f604,
  0x1f601,
  0x1f606,
  0x1f605,
  0x1f923,
  0x1f602,
);

/** A line of it, whole and short. */
export const emojiLineStates: Record<string, readonly string[]> = {
  "a whole line": SMILEYS,
  "the end of a section": SMILEYS.slice(0, 3),
};

/** The sections along its foot, by which one the list is at. */
export const EMOJI_SECTIONS = [
  CHAT_PICKER_WORDS.frequent,
  "Smileys & emotion",
  "People & body",
  "Animals & nature",
  "Food & drink",
  "Travel & places",
  "Activities",
  "Objects",
  "Symbols",
  "Flags",
].map((name) => ({ key: name, name }));
export const emojiSectionsStates: Record<string, { at: number | null }> = {
  "at a section": { at: 1 },
  "during a search": { at: null },
};

export const skinToneStates: Record<string, { tone: SkinTone; open: boolean }> =
  {
    "no tone picked": { tone: 0, open: false },
    "one picked, and the tones out": { tone: 3, open: true },
  };
