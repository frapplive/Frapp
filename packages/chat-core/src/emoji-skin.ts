/**
 * The skin tone a member picks once for every emoji of people and hands
 * (#6735), as Slack, WhatsApp and the phone keyboards offer it. Without the
 * emoji catalogue, like `./emoji-recent`.
 *
 * Which emoji take a tone, and where it goes, is a rule over the characters
 * rather than a list: web's `copy-emoji-images.spec.ts` holds it to every
 * toned image Noto draws, for every emoji the picker offers.
 */

/** The five tones, lightest first (U+1F3FB to U+1F3FF). */
export const SKIN_TONE_MODIFIERS = [
  "\u{1F3FB}",
  "\u{1F3FC}",
  "\u{1F3FD}",
  "\u{1F3FE}",
  "\u{1F3FF}",
] as const;

/** 0 is the default yellow; 1 to 5 are the modifiers above, in order. */
export type SkinTone = 0 | 1 | 2 | 3 | 4 | 5;

export const SKIN_TONES: readonly SkinTone[] = [0, 1, 2, 3, 4, 5];

/** Storage key on both surfaces. `v1`: the tone's number. */
export const SKIN_TONE_STORAGE_KEY = "frapp.emoji-skin-tone.v1";

const MODIFIER_BASE = /\p{Emoji_Modifier_Base}/u;
const MODIFIER = /\p{Emoji_Modifier}/u;
/**
 * Modifier bases Unicode never tones: people with bunny ears, wrestlers and
 * the family glyph, and any family built from a parent and a child.
 */
const NEVER_TONED = /^[\u{1F46F}\u{1F93C}\u{1F46A}]|‍[\u{1F466}\u{1F467}]/u;
const HANDSHAKE = "\u{1F91D}";
const JOINER = "‍";

/** Whether an emoji has toned forms (and is not already toned). */
export function takesSkinTone(emoji: string): boolean {
  return (
    MODIFIER_BASE.test(emoji) && !MODIFIER.test(emoji) && !NEVER_TONED.test(emoji)
  );
}

/**
 * `emoji` in `tone`: the modifier after each person or hand in it, in place
 * of the variation selector that asked for the emoji's drawing (`☝️` becomes
 * `☝🏽`). Both people holding hands take it; the handshake between them
 * doesn't. Unchanged for tone 0 and for an emoji that takes none.
 */
export function withSkinTone(emoji: string, tone: SkinTone): string {
  if (tone === 0 || !takesSkinTone(emoji)) return emoji;
  const modifier = SKIN_TONE_MODIFIERS[tone - 1]!;
  const chars = [...emoji];
  let out = "";
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i]!;
    if (char === "️" && i > 0 && MODIFIER_BASE.test(chars[i - 1]!)) {
      continue;
    }
    out += char;
    if (
      MODIFIER_BASE.test(char) &&
      !(char === HANDSHAKE && chars[i - 1] === JOINER)
    ) {
      out += modifier;
    }
  }
  return out;
}

/** An emoji without its tones: the name and the catalogue entry it has. */
export function withoutSkinTone(emoji: string): string {
  return emoji.replace(/\p{Emoji_Modifier}/gu, "");
}

/** The stored tone, read defensively: anything else is the default. */
export function parseSkinTone(raw: unknown): SkinTone {
  const tone = typeof raw === "string" ? Number(raw) : NaN;
  return SKIN_TONES.includes(tone as SkinTone) ? (tone as SkinTone) : 0;
}
