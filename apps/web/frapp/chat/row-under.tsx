"use client";

import { useState } from "react";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import { type ChatMessage, writeWithoutCard } from "@repo/chat-core/types";
import { threadReplies } from "@repo/hooks/thread-replies";
import { useLocalDay } from "@repo/hooks/use-now";
import { MESSAGE_WORDS } from "@repo/validation";
import { MessageMarks } from "@repo/ui/web/message-words";
import { MessageLine } from "@repo/ui/web/message-line";
import { ReadLine } from "@repo/ui/web/read-mark";
import { ThreadSummary } from "@repo/ui/web/thread-summary";
import { MessageAgendaOffer } from "./agenda-offer";
import { AlbumOfferLine, type AlbumOfferKit } from "./album-offer";
import { ChatHintLine } from "./chat-hint-line";
import { MessageGifImage } from "./gif-image";
import { LinkPreviewCard } from "./link-preview";
import { MessageAttachments } from "./message-files";
import type { RowKit } from "./row-kit";
import { Reactions } from "./row-reactions";
import type { RowParts } from "./use-row-parts";

/**
 * Everything a message draws under its words, in every density: its files,
 * its link's card, the offers, its GIF, marks, reactions, thread and state. On the
 * speaker's side in Bubbles.
 */
export function UnderWords({
  parts: { message, kit, author, lead, own, sending, marks },
  albumOffer,
  agendaOffer,
  agendaPending,
  chipsOnBubble,
  picking,
  onPickingChange,
  hints,
  receipt,
}: {
  parts: RowParts;
  albumOffer: AlbumOfferKit | null;
  /** The message may offer itself to the next meeting's agenda. */
  agendaOffer: boolean;
  agendaPending: boolean;
  /** Bubbles: the reactions ride the bubble's lower corner (#8029). */
  chipsOnBubble: boolean;
  /** The picker after the reactions. */
  picking: boolean;
  onPickingChange: (open: boolean) => void;
  hints: boolean;
  receipt: ConversationReadStatus | null;
}) {
  return (
    <>
      {message.attachment_count > 0 ? (
        <MessageAttachments
          message={message}
          own={own}
          confirmed={message._status === "confirmed"}
          sender={author}
          onReply={kit.canReply ? () => kit.startReply(message) : undefined}
          onGoTo={() => kit.jumpTo(message.id)}
        />
      ) : null}
      {/* The link's card (#4806): the server clears it on a deleted or
          masked row; the deleted check covers a cached row it hasn't
          reached yet. */}
      {message.link_preview && !message.is_deleted ? (
        // In a Bubbles stack the card would shrink to its words; this holds
        // it at the column's width (to its own cap), as in Cozy, so its
        // picture's held shape doesn't jump when it loads.
        <div
          data-slot="link-preview-width"
          className={
            lead === "bubbles" ? "fr:w-full fr:max-w-side-pane" : undefined
          }
        >
          <LinkPreviewCard
            preview={message.link_preview}
            channelId={message.channel_id}
            messageId={message.id}
          />
        </div>
      ) : null}
      {albumOffer ? <AlbumOfferLine offer={albumOffer} own={own} /> : null}
      {agendaOffer && kit.agenda ? (
        <MessageAgendaOffer
          message={message}
          viewerId={kit.viewerId}
          meeting={kit.agenda.meeting}
          pending={agendaPending}
          own={own}
          onAdd={kit.agenda.onAdd}
          onOpen={kit.agenda.onOpen}
        />
      ) : null}
      {message.gif ? (
        <MessageGifImage gif={message.gif} own={own} sending={sending} />
      ) : null}
      <MessageMarks marks={marks.under} own={own} under />
      <Reactions
        message={message}
        kit={kit}
        own={own}
        overlap={chipsOnBubble}
        picking={picking}
        onPickingChange={onPickingChange}
      />
      <Thread message={message} kit={kit} own={own} />
      {message._status === "failed" ? (
        <NotSentLine message={message} kit={kit} own={own} />
      ) : null}
      {writeWithoutCard(message) ? (
        <WriteLine message={message} kit={kit} own={own} />
      ) : null}
      {hints && !!kit.viewerId && message.sender_id === kit.viewerId ? (
        <ChatHintLine
          messageId={message.id}
          stale={message.is_deleted || !!message.edited_at}
          own={own}
        />
      ) : null}
      {receipt ? <ReadLine status={receipt} /> : null}
    </>
  );
}

/** A message that couldn't be sent: why, Retry and Discard. */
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
      // Refused because its module is off: only Discard (#5448).
      actions={message._final ? [discard] : [retry, discard]}
      own={own}
    />
  );
}

/**
 * A command's row with no card to come: what it wrote is saved, or nobody
 * knows. Never Delete, since the row can be the only trace of it, and Retry
 * only where the same request can go again (`message-delivery.md`).
 */
function WriteLine({
  message,
  kit,
  own,
}: {
  message: ChatMessage;
  kit: RowKit;
  own: boolean;
}) {
  const [trying, setTrying] = useState(false);
  const { replay } = kit;
  const again = () => {
    setTrying(true);
    void replay?.(message).finally(() => setTrying(false));
  };
  return (
    <MessageLine
      says={message._error}
      actions={
        message._replay && replay
          ? [{ label: MESSAGE_WORDS.retry, pending: trying, onPress: again }]
          : undefined
      }
      own={own}
    />
  );
}

/** The replies a message started: a press opens them beside it (R6Thread). */
function Thread({
  message,
  kit,
  own,
}: {
  message: ChatMessage;
  kit: RowKit;
  own: boolean;
}) {
  // "Today" is said by the day it is read.
  useLocalDay();
  const replies = threadReplies(message);
  const open = kit.openThread;
  if (!replies || !open) return null;
  return (
    <ThreadSummary
      faces={replies.senders.map((id) => ({
        // Their photo, as their own rows wear it (#7602).
        ...(kit.faceOf?.(id) ?? { name: kit.nameOf(id) }),
        id,
      }))}
      count={replies.words}
      last={replies.last}
      own={own}
      onClick={() => open(message)}
    />
  );
}
