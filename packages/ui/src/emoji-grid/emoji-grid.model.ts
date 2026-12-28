import type { SkinTone } from "@repo/chat-core/emoji-skin";
import { size, space, type as typeRoles } from "@repo/theme/tokens";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import type { SymbolName } from "../symbol/symbol.model";

/** A raised hand (U+270B), which shows a skin tone. */
export const HAND = String.fromCodePoint(0x270b);

/** Each section's symbol, a line glyph, never an emoji (#6735). */
const SECTION_SYMBOLS: Record<string, SymbolName> = {
  [CHAT_PICKER_WORDS.frequent]: "frequent",
  "Smileys & emotion": "smileys",
  "People & body": "bodies",
  "Animals & nature": "nature",
  "Food & drink": "food",
  "Travel & places": "travel",
  Activities: "activities",
  Objects: "objects",
  Symbols: "symbols",
  Flags: "flags",
};
export const sectionSymbol = (name: string): SymbolName =>
  SECTION_SYMBOLS[name] ?? "otherEmoji";

/**
 * How tall a section's name and a line are, for a list that draws only what
 * is in view: it is told where each one sits. The name is the sum of what
 * the look gives it, so the spec holds the two together.
 */
export const EMOJI_NAME_HEIGHT =
  space[2] + typeRoles.caption.lineHeight + space[1];
export const EMOJI_LINE_ON_PHONE = size.controlLarge;

export type EmojiLineProps = {
  emojis: readonly string[];
  /** How many a whole line holds, so a short last one keeps its columns. */
  columns: number;
  /** An emoji's name. */
  nameOf: (emoji: string) => string;
  onPick: (emoji: string) => void;
};

export type SkinTonesProps = {
  tone: SkinTone;
  onPick: (tone: SkinTone) => void;
};

export type SkinToneButtonProps = {
  tone: SkinTone;
  /** The tones are out. */
  open: boolean;
  onPress: () => void;
};

export type EmojiSectionsProps = {
  sections: readonly { key: string; name: string }[];
  /** The one at the top of the list, or none during a search. */
  at: number | null;
  onJump: (section: number) => void;
};
