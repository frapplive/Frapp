import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import { type ChatMessage, writeWithoutCard } from "@repo/chat-core/types";
import type { ChatHintState } from "@repo/hooks/chat-hints";
import type { ThreadReplies } from "@repo/hooks/thread-replies";
import { MESSAGE_WORDS } from "@repo/validation";
import { MessageLine } from "@repo/ui/phone/message-line";
import { MessageMarks } from "@repo/ui/phone/message-words";
import { ReadLine } from "@repo/ui/phone/read-mark";
import { ThreadSummary } from "@repo/ui/phone/thread-summary";
import { AlbumOfferLine, type AlbumOfferKit } from "./album-offer";
import { ChatHintLine } from "./chat-hint-line";
import { ForwardedCard } from "./forwarded-card";
import { LinkPreviewCard } from "./link-preview";
import { MessageGifTile } from "./message-files";
import { RowFiles, type RowFilesState } from "./row-files";
import type { RowKit } from "./row-kit";
import {
  hasReactions,
  ReactionChips,
  type RowReactions,
} from "./row-reactions";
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
  hint,
  albumOffer,
  receipt,
}: {
  parts: RowParts;
  files: RowFilesState;
  reactions: RowReactions;
  /** The chips ride the bubble's lower corner (`chipsRideBubble`). */
  chipsOnBubble: boolean;
  replies: ThreadReplies | null;
  /** What Frapp found in the viewer's own message. */
  hint: ChatHintState | null;
  albumOffer: AlbumOfferKit | null;
  /** The viewer's last message in a one-to-one: sent, or read. */
  receipt: ConversationReadStatus | null;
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
          onLongPress={parts.menu.hold}
        />
      ) : null}
      <RowFiles parts={parts} files={files} />
      {albumOffer ? <AlbumOfferLine offer={albumOffer} own={own} /> : null}
      <MessageMarks
        marks={parts.marks.under}
        own={own}
        under
        // `RowSpoken` says these where the row is read in turn.
        hidden={parts.inTurn}
      />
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
          faces={replies.senders.map((id) => ({
            // Their photo, as their own rows wear it (#7602).
            ...(kit.faceOf?.(id) ?? { name: kit.nameOf?.(id) ?? "" }),
            id,
          }))}
          count={replies.words}
          last={replies.last}
          own={own}
          onPress={() => kit.openThread?.(message)}
        />
      ) : null}
      {message._status === "failed" ? (
        <NotSentLine message={message} kit={kit} own={own} />
      ) : null}
      {writeWithoutCard(message) ? (
        // No Retry: a form's write would be saved twice.
        <MessageLine says={message._error} own={own} />
      ) : null}
      {hint ? (
        <ChatHintLine messageId={message.id} state={hint} own={own} />
      ) : null}
      {receipt ? (
        <View style={own ? styles.receiptOwn : undefined}>
          <ReadLine status={receipt} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ receiptOwn: { alignSelf: "flex-end" } });

/** A forwarded message's card (#4864), with its GIF drawn as a row's is. */
function ForwardedCopy({ parts }: { parts: RowParts }): ReactNode {
  const { message, own, forward, menu } = parts;
  if (!forward || !message.forwarded_from) return null;
  return (
    <ForwardedCard
      forwarded={message.forwarded_from}
      facts={forward}
      gif={(gif) => (
        <MessageGifTile gif={gif} own={own} onLongPress={menu.hold} />
      )}
    />
  );
}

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
  const discard = {
    label: MESSAGE_WORDS.discard,
    danger: true,
    onPress: () => kit.discard(message),
  };
  const retry = {
    label: MESSAGE_WORDS.retry,
    onPress: () => kit.retry(message),
  };
  return (
    <MessageLine
      ink="bad"
      says={(message._final && message._error) || MESSAGE_WORDS.notSent}
      actions={message._final ? [discard] : [retry, discard]}
      own={own}
    />
  );
}
