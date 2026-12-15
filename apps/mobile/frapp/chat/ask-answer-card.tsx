import { useCallback, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  ASK_POST_COPY,
  ASK_SOURCE_OPEN_FAILED,
  askPostedView,
  type AskPostedAnswer,
} from "@repo/validation";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { AskMarkdown } from "../ask/ask-markdown";
import {
  AskOpenersProvider,
  AskSourceOwner,
  AskSourcesFold,
  CitationMarker,
  type AskOpeners,
} from "../ask/ask-sources";
import { color, space, text } from "../theme";
import { CardQuote } from "./card-quote";
import type { RowKit } from "./row-kit";

/** A posted answer names no people or channels of its own. */
const NO_ENTITIES = [] as const;

/**
 * A Frapp Intelligence answer its asker posted to the channel
 * (`kind: "ask_answer"`, #4713, `spec/behavior/ai.md` § Posting an answer to
 * the channel), today's phone card in the new look. The row is Frapp's, so
 * the row draws the crest and "Frapp" above it; this draws who asked and
 * what, then the answer as its asker saw it, with a numbered marker at the
 * end of each item a source backs and the sources folded into a count under
 * it (Paul, 2026-12-15).
 *
 * No frame: an answer is text to read, as it is on the Ask page. The
 * question is the asker's words, behind a rule and never as markdown, so it
 * can't pose as part of the answer. A marker carries no quoted passage: the
 * quote stayed with the asker. The asker's own records are named as theirs
 * (`askPostedView`) and open nothing, since a reader's Tasks page is the
 * reader's own. The markers and chips are the Ask page's
 * (`../ask/ask-sources`): a marker opens its source as its chip does.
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
  const { sources, notes } = useMemo(
    () => askPostedView(posted, asker),
    [posted, asker],
  );
  const openSource = opener.open;
  const openers = useMemo<AskOpeners>(
    () => ({
      openSource: (owner, source) => void openSource(owner, source),
      openingKey: opener.openingKey,
    }),
    [openSource, opener.openingKey],
  );
  const marker = useCallback(
    (placed: AskMarker) => (
      <CitationMarker
        number={placed.source + 1}
        source={sources[placed.source]}
      />
    ),
    [sources],
  );
  const shownNotes =
    opener.failedOwner === message.id
      ? [...notes, ASK_SOURCE_OPEN_FAILED]
      : notes;

  return (
    <AskOpenersProvider value={openers}>
      <AskSourceOwner value={message.id}>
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
          {shownNotes.map((note) => (
            <Text key={note} style={styles.caption}>
              {note}
            </Text>
          ))}
          <AskSourcesFold sources={sources} />
        </View>
      </AskSourceOwner>
    </AskOpenersProvider>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space[1], gap: space[2] },
  caption: { ...text("meta"), color: color.textMuted },
});
