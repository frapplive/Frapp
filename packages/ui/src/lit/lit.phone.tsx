import { Fragment } from "react";
import { StyleSheet, Text } from "react-native";
import { litParts } from "@repo/hooks/lit-words";
import type { TypeRoleName } from "@repo/theme/tokens";
import { radius } from "@repo/theme/phone";
import { Emoji, emojiText } from "../emoji/emoji.phone";
import { useAccent } from "../around/around.phone";

/**
 * A text with each place a searched word appears lit (R15Messages,
 * R15Directory; `litParts`, as web's `lit`), each emoji in it drawn as
 * Noto's: a conversation search's results, and a `Row`'s title (#6454).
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
      {litParts(words, searched).map((part, index) => {
        if (part.kind === "text") {
          return (
            <Fragment key={index}>
              {part.runs.map((run, at) =>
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
        return part.lit ? (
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

const styles = StyleSheet.create({
  mark: { borderRadius: radius.mark },
});
