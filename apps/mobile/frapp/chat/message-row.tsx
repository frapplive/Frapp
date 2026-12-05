import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { showsEditedMarker } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatClockShort } from "@repo/formatting";
import { MESSAGE_WORDS } from "@repo/validation";
import { color, opacity, size, space, text } from "../theme";
import { Face } from "../ui/face";

/** What every row of one conversation shares, made once by the screen. */
export type RowKit = {
  viewerId: string | null;
  /** The sender's name, picture and initials' colour. */
  authorOf: (message: ChatMessage) => {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
  };
  retry: (message: ChatMessage) => void;
  discard: (message: ChatMessage) => void;
};

/**
 * One message in a conversation on the phone (#6851, the phone's half of
 * R6Chat): the sender's face, name and time on one line where a run of
 * their messages starts, then the words. A message the outbox couldn't send
 * stays, with Retry and Delete (realtime-resilience rule 6); one still on
 * its way is dimmed until the server has it.
 *
 * As tight as today's phone chat in Cozy (Paul, 2026-12-03): no space the
 * boards' bigger type would add. Long-press, reactions, cards and the
 * message's formatting come in the steps after this one (4a, 4b, 4f).
 */
export const MessageRow = memo(function MessageRow({
  message,
  startsRun,
  tombstone,
  kit,
}: {
  message: ChatMessage;
  /** The first of a run of one sender's messages: face and name. */
  startsRun: boolean;
  /** A blocked member's message, held to one line. */
  tombstone: boolean;
  kit: RowKit;
}) {
  const failed = message._status === "failed";
  const sending = message._status === "pending";
  const author = kit.authorOf(message);
  const time = formatClockShort(message.created_at);
  const words = tombstone
    ? TOMBSTONE_TEXT
    : message.is_deleted
      ? MESSAGE_WORDS.deleted
      : message.content;
  const quiet = tombstone || message.is_deleted;
  const edited = !quiet && showsEditedMarker(message);
  return (
    <View
      accessible
      accessibilityLabel={[
        author.name,
        time,
        words,
        edited ? MESSAGE_WORDS.edited : null,
        sending ? MESSAGE_WORDS.sending : null,
        failed ? MESSAGE_WORDS.notSent : null,
      ]
        .filter(Boolean)
        .join(", ")}
      style={[
        styles.row,
        startsRun && styles.runStart,
        sending && styles.sending,
      ]}
    >
      <View style={styles.lead}>
        {startsRun ? (
          <Face name={author.name} src={author.src} tint={author.tint} />
        ) : null}
      </View>
      <View style={styles.words}>
        {startsRun ? (
          <View style={styles.byline}>
            <Text numberOfLines={1} style={styles.name}>
              {author.name}
            </Text>
            <Text style={styles.time}>{time}</Text>
          </View>
        ) : null}
        <Text style={[styles.body, quiet && styles.quiet]}>
          {words}
          {edited ? (
            <Text style={styles.edited}>{` ${MESSAGE_WORDS.edited}`}</Text>
          ) : null}
        </Text>
        {failed ? (
          <View style={styles.failed}>
            <Text style={styles.notSent}>{MESSAGE_WORDS.notSent}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={MESSAGE_WORDS.retry}
              hitSlop={space[2]}
              onPress={() => kit.retry(message)}
            >
              <Text style={styles.failedAction}>{MESSAGE_WORDS.retry}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={MESSAGE_WORDS.discard}
              hitSlop={space[2]}
              onPress={() => kit.discard(message)}
            >
              <Text style={styles.failedAction}>{MESSAGE_WORDS.discard}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[0.5],
  },
  runStart: { marginTop: space[2] },
  sending: { opacity: opacity.disabled },
  lead: { width: size.face },
  words: { flex: 1, minWidth: 0 },
  byline: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  name: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  time: { ...text("small"), color: color.textFaint },
  body: { ...text("body"), color: color.text },
  quiet: { color: color.textFaint },
  edited: { ...text("small"), color: color.textFaint },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginTop: space[0.5],
  },
  notSent: { ...text("small", "semibold"), color: color.bad },
  failedAction: { ...text("small", "semibold"), color: color.text },
});
