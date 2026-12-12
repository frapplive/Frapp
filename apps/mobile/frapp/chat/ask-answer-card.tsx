import { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  ASK_COPY,
  ASK_POST_COPY,
  ASK_SOURCE_OPEN_FAILED,
  askPostedSourceTitle,
  askSourceChip,
  canOpenAskSource,
  type AskPostedAnswer,
  type AskSource,
} from "@repo/validation";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { AskMarkdown } from "../ask/ask-markdown";
import { color, radius, space, text } from "../theme";
import { CardQuote } from "./card-quote";
import type { RowKit } from "./row-kit";

/** A posted answer names no people or channels of its own. */
const NO_ENTITIES = [] as const;

/**
 * A Frapp Intelligence answer its asker posted to the channel
 * (`kind: "ask_answer"`, #4713, `spec/behavior/ai.md` § Posting an answer to
 * the channel), today's phone card in the new look. The row is Frapp's, so
 * the row draws the crest and "Frapp" above it; this draws who asked and
 * what, then the answer as its asker saw it, with a numbered marker at each
 * sentence a source backs and the sources under it.
 *
 * No frame: an answer is text to read, as it is on the Ask page. The
 * question is the asker's words, behind a rule and never as markdown, so it
 * can't pose as part of the answer. A marker carries no quoted passage: the
 * quote stayed with the asker. The asker's own records are named as theirs
 * (`askPostedSourceTitle`) and open nothing, since a reader's Tasks page is
 * the reader's own.
 */
export function AskAnswerCard({
  message,
  posted,
  kit,
}: {
  message: ChatMessage;
  posted: AskPostedAnswer;
  kit: RowKit;
}) {
  const opener = useAskSourceOpener();
  const asker = kit.nameOf(posted.asked_by) || null;
  const sources: AskSource[] = posted.sources.map((source, index) => ({
    id: String(index),
    kind: source.kind,
    title: askPostedSourceTitle(source, asker),
    detail: source.detail,
    date: source.date,
    target: source.target,
  }));
  const open = (source: AskSource | undefined) => {
    if (source && canOpenAskSource(source)) {
      void opener.open(message.id, source);
    }
  };
  const marker = useCallback(
    // No-break spaces: the marker wraps whole, with the sentence it ends.
    (placed: AskMarker) => (
      <Text style={styles.marker}>{`\u00A0${placed.source + 1}\u00A0`}</Text>
    ),
    [],
  );
  const notes = [
    posted.truncated ? ASK_COPY.truncated : null,
    posted.sources.some((source) => source.limited)
      ? ASK_POST_COPY.limited
      : null,
    opener.failedOwner === message.id ? ASK_SOURCE_OPEN_FAILED : null,
  ].filter((note): note is string => note !== null);

  return (
    <View testID="ask-answer-card" style={styles.card}>
      <Text style={styles.caption}>{ASK_POST_COPY.asked(asker)}</Text>
      <CardQuote text={posted.question} />
      <AskMarkdown
        text={message.content}
        citations={posted.citations.map((citation) => ({
          ...citation,
          quote: "",
        }))}
        entities={NO_ENTITIES}
        marker={marker}
      />
      {sources.length > 0 ? (
        <View style={styles.sources}>
          {sources.map((source, index) => {
            const opens = canOpenAskSource(source);
            const { name, meta } = askSourceChip(source);
            return (
              <Pressable
                key={source.id}
                testID="ask-answer-source"
                accessibilityRole={opens ? "link" : "text"}
                accessibilityLabel={`${index + 1}, ${name}, ${meta}`}
                accessibilityState={{
                  busy: opener.openingKey === `${message.id}:${source.id}`,
                }}
                disabled={!opens}
                onPress={() => open(source)}
                style={({ pressed }) => [
                  styles.source,
                  pressed && styles.sourcePressed,
                ]}
              >
                <Text style={styles.sourceNumber}>{index + 1}</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.sourceName, opens && styles.sourceOpens]}
                >
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {notes.map((note) => (
        <Text key={note} style={styles.caption}>
          {note}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space[1], gap: space[2] },
  caption: { ...text("meta"), color: color.textMuted },
  marker: {
    ...text("small", "semibold"),
    color: color.textMuted,
    backgroundColor: color.fillActive,
  },
  sources: { gap: space[1] },
  source: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    marginHorizontal: -space[1.5],
    paddingHorizontal: space[1.5],
    paddingVertical: space[1],
    borderRadius: radius.chip,
  },
  sourcePressed: { backgroundColor: color.fillActive },
  sourceNumber: {
    ...text("small", "semibold"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  sourceName: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  sourceOpens: { color: color.text },
});
