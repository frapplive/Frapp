import { Fragment } from "react";
import { StyleSheet, Text } from "react-native";
import { splitEmoji } from "@repo/chat-core/emoji-image";
import type { TypeRoleName } from "@repo/theme/tokens";
import { radius } from "../theme";
import { Emoji, emojiText } from "./emoji";
import { useAccent } from "./provider";

/**
 * Where a search's words appear, lit (R15Messages, R15Directory): a
 * conversation search's results and a Directory row's name. Moved here from
 * `frapp/chat/search-screen.tsx` so a `Row` can light its title (#6454).
 */

/** The words of a search, longest first, for lighting where they appear. */
export function matchWords(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
}

/**
 * Lowercase that keeps every character's length, so a place found in it is
 * the same place in the words: a letter whose lowercase is longer ("İ")
 * stays as it is.
 */
function foldCase(words: string): string {
  let folded = "";
  for (const char of words) {
    const lower = char.toLowerCase();
    folded += lower.length === char.length ? lower : char;
  }
  return folded;
}

/**
 * A result's words with each place a searched word appears lit
 * (R15Messages), whatever its case, as web's `lit`. Each emoji is drawn as
 * Noto's and never cut: one a searched word falls inside is lit whole.
 */
export function LitWords({
  text: words,
  words: searched,
  role = "label",
}: {
  text: string;
  words: readonly string[];
  /** The type role the words are drawn in, for their emoji's size. */
  role?: TypeRoleName;
}) {
  const accent = useAccent();
  const mark = { backgroundColor: accent.subtleBg, color: accent.text };
  if (searched.length === 0) return <>{emojiText(words, role)}</>;
  return (
    <>
      {splitEmoji(words).map((part, index) => {
        if (part.kind === "text") {
          return (
            <Fragment key={index}>
              {litRuns(part.text, searched).map((run, at) =>
                run.lit ? (
                  <Text key={at} style={[styles.mark, mark]}>
                    {run.text}
                  </Text>
                ) : (
                  <Fragment key={at}>{run.text}</Fragment>
                ),
              )}
            </Fragment>
          );
        }
        const emoji = <Emoji emoji={part.emoji} role={role} />;
        return searched.some((word) => part.emoji.includes(word)) ? (
          <Text key={index} style={[styles.mark, mark]}>
            {emoji}
          </Text>
        ) : (
          <Fragment key={index}>{emoji}</Fragment>
        );
      })}
    </>
  );
}

/** Words with no emoji in them, cut into runs, each searched word lit. */
export function litRuns(
  words: string,
  searched: readonly string[],
): { text: string; lit: boolean }[] {
  const lower = foldCase(words);
  const runs: { text: string; lit: boolean }[] = [];
  let at = 0;
  while (at < words.length) {
    let next = -1;
    let found = "";
    for (const word of searched) {
      const index = lower.indexOf(word, at);
      if (index !== -1 && (next === -1 || index < next)) {
        next = index;
        found = word;
      }
    }
    if (next === -1) break;
    if (next > at) runs.push({ text: words.slice(at, next), lit: false });
    runs.push({ text: words.slice(next, next + found.length), lit: true });
    at = next + found.length;
  }
  if (at < words.length) runs.push({ text: words.slice(at), lit: false });
  return runs;
}

const styles = StyleSheet.create({
  mark: { borderRadius: radius.mark },
});
