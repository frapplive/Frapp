import { memo, useMemo } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
} from "react-native";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { showsEditedMarker } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatClockShort } from "@repo/formatting";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { MESSAGE_WORDS } from "@repo/validation";
import { color, opacity, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { FaceHat, NameFlair, type Flair } from "./flair";
import {
  MessageBody,
  linkActions,
  parseMessageBody,
  runLinkAction,
} from "./message-body";

/** What every row of one conversation shares, made once by the screen. */
export type RowKit = {
  viewerId: string | null;
  /**
   * The sender's name, picture and initials' colour, and the colour of the
   * role that marks their name (`roleColorFor`: their highest-ranked
   * coloured role, already checked for contrast), or `null` for the plain
   * text colour. `flair` is false for a post no member wrote.
   */
  authorOf: (message: ChatMessage) => {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
    roleColor: string | null;
    flair: boolean;
  };
  /** The Holiday season's flair, read once for the conversation. */
  flair: Flair;
  retry: (message: ChatMessage) => void;
  discard: (message: ChatMessage) => void;
};

/**
 * One message in a conversation on the phone (#6851, the phone's half of
 * R6Chat): the sender's face, then their name, role mark and time on one
 * line where a run of their messages starts, then the words. A message the
 * outbox couldn't send stays, with Retry and Delete (realtime-resilience
 * rule 6); one still on its way is dimmed until the server has it.
 *
 * As tight as today's phone chat in Cozy (Paul, 2026-12-03): no space the
 * boards' bigger type would add. The role mark is today's: the name takes
 * the colour of the sender's highest-ranked coloured role. During the
 * Holiday season a hat sits on the face and a mark follows the name
 * (`./flair`). The words are drawn by `MessageBody`, and each link in them
 * is also an action on the row, which is one element to a screen reader.
 * Long-press, reactions and cards come in the steps after this one (4b, 4f).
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
  const chips = useMentionChips(message);
  const parsed = useMemo(
    () => (quiet ? null : parseMessageBody(message.content, chips)),
    [quiet, message.content, chips],
  );
  const links = parsed?.links;
  const actions = useMemo(
    () => (links?.length ? linkActions(links) : undefined),
    [links],
  );
  const flair = kit.flair.on && author.flair;
  const editedMark = edited ? (
    <Text style={styles.edited}>{` ${MESSAGE_WORDS.edited}`}</Text>
  ) : null;
  return (
    <View
      accessible
      accessibilityLabel={[
        author.name,
        time,
        // What is drawn, not what was typed: no marks, no task's address.
        parsed ? parsed.spoken : words,
        edited ? MESSAGE_WORDS.edited : null,
        sending ? MESSAGE_WORDS.sending : null,
        failed ? MESSAGE_WORDS.notSent : null,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityActions={actions}
      onAccessibilityAction={
        links?.length
          ? (event: AccessibilityActionEvent) => {
              runLinkAction(links, event.nativeEvent.actionName);
            }
          : undefined
      }
      style={[
        styles.row,
        startsRun && styles.runStart,
        sending && styles.sending,
      ]}
    >
      <View style={styles.lead}>
        {startsRun ? (
          <>
            <Face name={author.name} src={author.src} tint={author.tint} />
            {flair ? <FaceHat /> : null}
          </>
        ) : null}
      </View>
      <View style={styles.words}>
        {startsRun ? (
          <View style={styles.byline}>
            <Text
              numberOfLines={1}
              style={[
                styles.name,
                author.roleColor ? { color: author.roleColor } : null,
              ]}
            >
              {author.name}
            </Text>
            {flair ? <NameFlair candles={kit.flair.candles} /> : null}
            <Text style={styles.time}>{time}</Text>
          </View>
        ) : null}
        {parsed ? (
          // Words that draw nothing (`---`, a lone `#`) leave no empty line,
          // unless "Edited" has to sit somewhere.
          parsed.empty && !editedMark ? null : (
            <MessageBody parsed={parsed} trailing={editedMark} />
          )
        ) : (
          <Text style={[styles.body, styles.quiet]}>{words}</Text>
        )}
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
  body: text("body"),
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
