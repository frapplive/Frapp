import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { isOwnMessage } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatLastReplyWhen } from "@repo/formatting";
import { MESSAGE_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { useAccent } from "../ui/provider";
import { touchReach } from "../ui/touch";
import { AlbumOfferLine, type AlbumOfferKit } from "./album-offer";
import { ChatHintLine } from "./chat-hint-line";
import { ForwardedCard } from "./forwarded-card";
import { LinkPreviewCard } from "./link-preview";
import { MessageGifTile } from "./message-files";
import { RowFiles, type RowFilesState } from "./row-files";
import type { RowKit } from "./row-kit";
import { MarksLine } from "./row-marks";
import {
  hasReactions,
  ReactionChips,
  type RowReactions,
} from "./row-reactions";
import { rowStyles } from "./row-styles";
import type { RowParts } from "./use-row-parts";

/**
 * What sits under a message's words and card, in the same order in every
 * layout: a forwarded copy, the link's card, its photos and files, its GIF,
 * the album offer under a burst, its marks, its reactions, its thread, and
 * what a failed send or a hint says.
 */
export function UnderWords({
  parts,
  files,
  reactions,
  chipsOnBubble,
  replies,
  tombstone,
  hints,
  albumOffer,
}: {
  parts: RowParts;
  files: RowFilesState;
  reactions: RowReactions;
  /** The chips ride the bubble's lower corner (`chipsRideBubble`). */
  chipsOnBubble: boolean;
  replies: ThreadReplies | null;
  tombstone: boolean;
  hints: boolean;
  albumOffer: AlbumOfferKit | null;
}) {
  const { message, kit, own, preview } = parts;
  return (
    <>
      <ForwardedCopy parts={parts} />
      {preview ? (
        <LinkPreviewCard
          preview={preview}
          channelId={message.channel_id}
          messageId={message.id}
          onLongPress={parts.sheet.hold}
        />
      ) : null}
      <RowFiles parts={parts} files={files} />
      {albumOffer ? <AlbumOfferLine offer={albumOffer} end={own} /> : null}
      <MarksLine parts={parts} />
      {hasReactions(reactions) ? (
        <ReactionChips
          message={message}
          reactions={reactions}
          kit={kit}
          own={own}
          overlap={chipsOnBubble}
        />
      ) : null}
      {replies ? (
        <ThreadSummary
          message={message}
          replies={replies}
          kit={kit}
          own={own}
        />
      ) : null}
      {message._status === "failed" ? (
        <NotSentLine message={message} kit={kit} own={own} />
      ) : null}
      {savedWithoutCard(message) ? (
        // No Retry, which would save it twice, and no Delete, since this is
        // its only trace (`message-delivery.md`).
        <Text style={[styles.saved, own && styles.savedOwn]}>
          {message._error}
        </Text>
      ) : null}
      {hints && !tombstone && isOwnMessage(message, kit.viewerId) ? (
        <ChatHintLine
          messageId={message.id}
          stale={message.is_deleted || !!message.edited_at}
          end={own}
        />
      ) : null}
    </>
  );
}

/** A form's write whose card won't come: it is saved, or nobody knows. */
export function savedWithoutCard(message: ChatMessage): boolean {
  return message._status === "recorded" || message._status === "unconfirmed";
}

/** A forwarded message's card (#4864), with its GIF drawn as a row's is. */
function ForwardedCopy({ parts }: { parts: RowParts }): ReactNode {
  const { message, own, forward, sheet } = parts;
  if (!forward || !message.forwarded_from) return null;
  return (
    <ForwardedCard
      forwarded={message.forwarded_from}
      facts={forward}
      gif={(gif) => (
        <MessageGifTile gif={gif} own={own} onLongPress={sheet.hold} />
      )}
    />
  );
}

/**
 * A failed message's Retry and Discard are a line of small words; a touch
 * answers across 44 (#6939), and sideways only half the 12 between them, so
 * neither takes the other's press.
 */
const FAILED_REACH = touchReach(text("small", "semibold").lineHeight ?? 0, {
  sideways: space[1.5],
});

/**
 * A send that failed: why, Retry and Discard. One refused because its module
 * is off has only Discard (#5448).
 */
function NotSentLine({
  message,
  kit,
  own,
}: {
  message: ChatMessage;
  kit: RowKit;
  own: boolean;
}) {
  return (
    <View style={[styles.failed, own && styles.failedOwn]}>
      <Text style={styles.notSent}>
        {message._final && message._error
          ? message._error
          : MESSAGE_WORDS.notSent}
      </Text>
      {message._final ? null : (
        <FailedAction
          label={MESSAGE_WORDS.retry}
          onPress={() => kit.retry(message)}
        />
      )}
      <FailedAction
        label={MESSAGE_WORDS.discard}
        onPress={() => kit.discard(message)}
      />
    </View>
  );
}

function FailedAction({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={FAILED_REACH}
      onPress={onPress}
    >
      <Text style={styles.failedAction}>{label}</Text>
    </Pressable>
  );
}

/** A message's thread as its summary draws it. */
export type ThreadReplies = { count: number; last: string; spoken: string };

/**
 * The thread under a message, or `null` when there is none to show: no
 * replies yet, or nowhere to open it (web draws its summary on the same
 * terms).
 */
export function threadReplies(
  message: ChatMessage,
  kit: RowKit,
): ThreadReplies | null {
  const thread = message.thread;
  if (!kit.openThread || !thread || thread.reply_count <= 0) return null;
  const last = thread.last_reply_at
    ? formatLastReplyWhen(thread.last_reply_at)
    : "";
  const count = MESSAGE_WORDS.replies(thread.reply_count);
  return {
    count: thread.reply_count,
    last,
    spoken: last ? `${count}, ${MESSAGE_WORDS.lastReplyAt(last)}` : count,
  };
}

/** The summary is drawn a small control tall; a touch answers across 44. */
const SUMMARY_REACH = touchReach(size.controlSmall);

/**
 * The replies a message started (web's `ThreadSummary`, R6Chat): up to three
 * of who answered, how many in the chapter's colour, and when last. A press
 * pushes the thread (#6979).
 */
function ThreadSummary({
  message,
  replies,
  kit,
  own,
}: {
  message: ChatMessage;
  replies: ThreadReplies;
  kit: RowKit;
  /** The viewer's own bubble: the summary sits right, under it. */
  own: boolean;
}) {
  const accent = useAccent();
  const senders = message.thread?.recent_sender_ids.slice(0, 3) ?? [];
  return (
    <Pressable
      testID="thread-summary"
      accessibilityRole="button"
      accessibilityLabel={replies.spoken}
      hitSlop={SUMMARY_REACH}
      onPress={() => kit.openThread?.(message)}
      style={({ pressed }) => [
        styles.summary,
        own && styles.summaryOwn,
        pressed && rowStyles.down,
      ]}
    >
      <View style={styles.summaryFaces}>
        {senders.map((id, index) => (
          <View key={id} style={index > 0 && styles.summaryFaceTucked}>
            {/* Their photo, as their own rows wear it (#7602). */}
            <Face
              {...(kit.faceOf?.(id) ?? { name: kit.nameOf?.(id) ?? "" })}
              size="small"
            />
          </View>
        ))}
      </View>
      <Text numberOfLines={1} style={styles.summaryText}>
        <Text style={[styles.summaryCount, { color: accent.text }]}>
          {MESSAGE_WORDS.replies(replies.count)}
        </Text>
        {replies.last ? ` ${MESSAGE_WORDS.lastReplyAt(replies.last)}` : null}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[2],
    height: size.controlSmall,
    marginTop: space[1.5],
    paddingLeft: space[1],
    paddingRight: space[3],
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.fillHover,
    maxWidth: "100%",
  },
  summaryOwn: { alignSelf: "flex-end" },
  summaryFaces: { flexDirection: "row" },
  summaryFaceTucked: { marginLeft: -space[1] },
  summaryText: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  summaryCount: text("meta", "semibold"),
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginTop: space[0.5],
  },
  failedOwn: { justifyContent: "flex-end" },
  saved: { ...text("meta"), color: color.textMuted, marginTop: space[0.5] },
  savedOwn: { textAlign: "right" },
  notSent: { ...text("small", "semibold"), color: color.bad },
  failedAction: { ...text("small", "semibold"), color: color.text },
});
