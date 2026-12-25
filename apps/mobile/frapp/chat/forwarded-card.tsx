import { useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
  forwardedAttachmentLabel,
} from "@repo/chat-core/forwarded";
import type { ForwardedFrom } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import type { ForwardedFacts } from "@repo/hooks/chat-row-facts";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { MessageBody, parseMessageBody } from "./message-body";

export type { ForwardedFacts };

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
  gif,
}: {
  forwarded: ForwardedFrom;
  facts: ForwardedFacts;
  /** Draws the original's GIF, as the row draws its own. */
  gif: (gif: NonNullable<ForwardedFrom["gif"]>) => ReactNode;
}) {
  const placeholder = forwarded.deleted
    ? FORWARDED_ORIGINAL_DELETED
    : facts.hidden;
  const when = formatMessageTime(forwarded.created_at);
  const files = forwardedAttachmentLabel(forwarded.attachment_count);
  const content = forwarded.content;
  const words = useMemo(
    () => (content.trim() ? parseMessageBody(content, NO_CHIPS) : null),
    [content],
  );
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
          {forwarded.gif ? gif(forwarded.gif) : null}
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
