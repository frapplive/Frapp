/**
 * Every emoji Frapp draws is Google's Noto image, the same on every device
 * (#6735): Windows' and Android's system emoji differ from Apple's, and
 * Paul found the desktop app's "look really old". The images are served by
 * Frapp itself (web copies them from `emoji-datasource-google` at build into
 * `public/emoji/<version>/`), never fetched from a third party. Only the
 * drawing changes: the text a member writes, copies and stores is still the
 * emoji's characters.
 *
 * These are the rules web's new look and the phone's both draw with, so the
 * two agree on which characters are an emoji and which image draws each.
 */

import { emojiKey } from "./emoji-recent";

/**
 * The image set's version, the folder its files are served from. Web's copy
 * script reads the installed `emoji-datasource-google`'s version, and a spec
 * beside it fails when the two differ, so a bump moves both.
 */
export const NOTO_EMOJI_VERSION = "16.0.0";

/**
 * An emoji's image name: its code points in lowercase hex, joined by `-`,
 * without the variation selectors. `❤️` (U+2764 U+FE0F) and `❤` share
 * `2764`, as one emoji spelt two ways must share one image.
 */
export function emojiImageName(emoji: string): string {
  return [...emojiKey(emoji)]
    .map((char) => char.codePointAt(0)!.toString(16))
    .join("-");
}

/**
 * Where an emoji's image is served: a path on the web app's origin. Web
 * reads it as it is; the phone has no origin and puts the web app's address
 * before it (`emojiImageUrl` in `apps/mobile/frapp/ui/emoji.tsx`).
 */
export function emojiImagePath(emoji: string): string {
  return `/emoji/${NOTO_EMOJI_VERSION}/${emojiImageName(emoji)}.png`;
}

/**
 * One emoji in running text: a flag (two regional indicators), a keycap
 * (`1️⃣`), or a pictograph with its variation selector, skin tone and tag
 * letters (England's flag), joined to more by zero-width joiners (`👨‍👩‍👧`).
 * A regular expression rather than `Intl.Segmenter`, which React Native's
 * engine doesn't have everywhere.
 */
const EMOJI_RUN =
  /\p{Regional_Indicator}{2}|[0-9#*]️?⃣|\p{Extended_Pictographic}[︎️]?\p{Emoji_Modifier}?[\u{E0020}-\u{E007F}]*(?:‍\p{Extended_Pictographic}[︎️]?\p{Emoji_Modifier}?)*/gu;

/**
 * Whether a run is drawn as an emoji rather than as a letter. `©`, `™` and
 * `↔` are pictographs that every system draws as text unless U+FE0F asks
 * for the emoji; so they stay text, as they do in iMessage and Slack.
 */
function drawnAsEmoji(run: string): boolean {
  if (run.includes("︎")) return false;
  return /\p{Emoji_Presentation}|️|⃣|‍|\p{Emoji_Modifier}|\p{Regional_Indicator}/u.test(
    run,
  );
}

export type EmojiTextPart =
  { kind: "text"; text: string } | { kind: "emoji"; emoji: string };

/**
 * Text cut into its words and its emoji, in order, for drawing each emoji as
 * its image. Joined back together, the parts are the text unchanged.
 */
export function splitEmoji(text: string): EmojiTextPart[] {
  const parts: EmojiTextPart[] = [];
  let at = 0;
  for (const match of text.matchAll(EMOJI_RUN)) {
    const run = match[0];
    if (!drawnAsEmoji(run)) continue;
    const start = match.index;
    if (start > at) parts.push({ kind: "text", text: text.slice(at, start) });
    parts.push({ kind: "emoji", emoji: run });
    at = start + run.length;
  }
  if (at < text.length) parts.push({ kind: "text", text: text.slice(at) });
  return parts;
}
