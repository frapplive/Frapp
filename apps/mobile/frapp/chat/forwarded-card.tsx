import { StyleSheet, Text, View } from "react-native";
import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
  forwardedAttachmentLabel,
} from "@repo/chat-core/forwarded";
import type { ForwardedFrom } from "@repo/chat-core/types";
import { formatRelativeDayTime } from "@repo/formatting";
import { color, radius, size, space, text } from "../theme";
import { MessageBody, parseMessageBody } from "./message-body";

/** What a forwarded copy's card names beyond the copy itself. */
export type ForwardedFacts = {
  /**
   * The placeholder for a copy the viewer's block list hides
   * (`hiddenForwardedText`): nothing its author wrote is drawn.
   */
  hidden: string | null;
  /** Who wrote the original, as the roster names them. */
  author: string;
  /** The channel it came from, where the viewer's list holds it; else `null`. */
  channel: string | null;
};

const NO_CHIPS = () => false;

/**
 * A forwarded message's card on the phone (#4864, `spec/behavior/chat/
 * README.md` § Forward), web's `ForwardedCard` in the new look and the port
 * of today's: "Forwarded", who wrote the original and when, the channel it
 * came from, its words and how many files it carried, as one raised block
 * with a rule on its left. A copy whose original was deleted says so; one
 * the viewer's block list hides says only that.
 */
export function ForwardedCard({
  forwarded,
  facts,
}: {
  forwarded: ForwardedFrom;
  facts: ForwardedFacts;
}) {
  const placeholder = forwarded.deleted
    ? FORWARDED_ORIGINAL_DELETED
    : facts.hidden;
  const when = formatRelativeDayTime(forwarded.created_at);
  const files = forwardedAttachmentLabel(forwarded.attachment_count);
  const words = forwarded.content.trim()
    ? parseMessageBody(forwarded.content, NO_CHIPS)
    : null;
  return (
    <View testID="forwarded-card" style={styles.card}>
      <Text style={styles.label}>{FORWARDED_LABEL}</Text>
      {placeholder !== null ? (
        <Text style={styles.placeholder}>{placeholder}</Text>
      ) : (
        <>
          <Text numberOfLines={1} style={styles.byline}>
            <Text style={styles.author}>{facts.author}</Text>
            {when ? <Text style={styles.meta}>{`  ${when}`}</Text> : null}
            {facts.channel ? (
              <Text style={styles.meta}>{` · in #${facts.channel}`}</Text>
            ) : null}
          </Text>
          {words && !words.empty ? <MessageBody parsed={words} /> : null}
          {forwarded.gif ? (
            <Text style={styles.meta}>{forwarded.gif.title}</Text>
          ) : null}
          {files ? <Text style={styles.meta}>{files}</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: "stretch",
    maxWidth: size.sidePane,
    marginTop: space[1],
    backgroundColor: color.float,
    borderRadius: radius.control,
    borderLeftWidth: 2,
    borderLeftColor: color.lineStrong,
    paddingHorizontal: space[3],
    paddingVertical: space[1.5],
    gap: space[0.5],
  },
  label: { ...text("small", "semibold"), color: color.textMuted },
  placeholder: {
    ...text("small"),
    color: color.textFaint,
    fontStyle: "italic",
  },
  byline: { ...text("small") },
  author: { ...text("meta", "semibold"), color: color.text },
  meta: { ...text("small"), color: color.textFaint },
});
