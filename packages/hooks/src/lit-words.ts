import { splitEmoji } from "@repo/chat-core/emoji-image";

/**
 * Where a search's words appear, lit (R15Messages, R15Directory): a
 * conversation search's results, a Directory row's name, a settings page's
 * title. Which letters are lit is decided here, once for both apps; each app
 * draws the parts its own way (web's `lit`, the phone's `LitWords`).
 */

/**
 * The words of a search, lower-cased, each once, longest first: where two of
 * them match at one place, the first in the list wins.
 */
export function matchWords(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
}

/**
 * Lowercase that keeps every character's length, so a place found in it is
 * the same place in the text: a letter whose lowercase is longer ("İ"
 * becomes "i̇") stays as it is.
 */
function foldCase(text: string): string {
  let folded = "";
  for (const char of text) {
    const lower = char.toLowerCase();
    folded += lower.length === char.length ? lower : char;
  }
  return folded;
}

/** A piece of text that is lit, or isn't. */
export type LitRun = { text: string; lit: boolean };

/** Text with no emoji in it, cut into runs, each searched word lit. */
export function litRuns(text: string, words: readonly string[]): LitRun[] {
  const lower = foldCase(text);
  const runs: LitRun[] = [];
  let at = 0;
  while (at < text.length) {
    let next = -1;
    let found = "";
    for (const word of words) {
      const index = lower.indexOf(word, at);
      if (index !== -1 && (next === -1 || index < next)) {
        next = index;
        found = word;
      }
    }
    if (next === -1) break;
    if (next > at) runs.push({ text: text.slice(at, next), lit: false });
    runs.push({ text: text.slice(next, next + found.length), lit: true });
    at = next + found.length;
  }
  if (at < text.length) runs.push({ text: text.slice(at), lit: false });
  return runs;
}

export type LitPart =
  | { kind: "text"; runs: LitRun[] }
  | { kind: "emoji"; emoji: string; lit: boolean };

/**
 * A text with each place a searched word appears lit, whatever its case. The
 * text is a member's own, so it is cut into parts, never read as markup.
 *
 * Each emoji in it is a part of its own, drawn as Noto's (#6735), and is
 * never cut: one a searched word falls inside ("👍" in "👍🏽", "👨" in a
 * family) is lit whole, so its halves never draw as two images.
 */
export function litParts(text: string, words: readonly string[]): LitPart[] {
  return splitEmoji(text).map((part) =>
    part.kind === "text"
      ? { kind: "text", runs: litRuns(part.text, words) }
      : {
          kind: "emoji",
          emoji: part.emoji,
          lit: words.some((word) => part.emoji.includes(word)),
        },
  );
}
