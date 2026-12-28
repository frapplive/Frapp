"use client";

import { useState } from "react";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import type { ChatDensity } from "@repo/chat-core/density";
import { type ChatMessage, writeWithoutCard } from "@repo/chat-core/types";
import { formatLastReplyWhen } from "@repo/formatting";
import { useLocalDay } from "@repo/hooks/use-now";
import { MESSAGE_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { MessageAgendaOffer } from "./agenda-offer";
import { AlbumOfferLine, type AlbumOfferKit } from "./album-offer";
import { ChatHintLine } from "./chat-hint-line";
import { MessageGifImage } from "./gif-image";
import { LinkPreviewCard } from "./link-preview";
import { MessageAttachments } from "./message-files";
import { ReadLine } from "./read-check";
import type { RowAuthor } from "./row-author";
import type { RowKit } from "./row-kit";
import { Reactions } from "./row-reactions";

/**
 * Everything a message draws under its words, in every density: its files,
 * its link's card, the offers, its GIF, reactions, thread and state. On the
 * speaker's side in Bubbles.
 */
export function UnderWords({
  message,
  kit,
  author,
  lead,
  own,
  albumOffer,
  agendaOffer,
  agendaPending,
  chipsOnBubble,
  picking,
  onPickingChange,
  hints,
  receipt,
}: {
  message: ChatMessage;
  kit: RowKit;
  author: RowAuthor;
  lead: ChatDensity;
  /** The viewer's own bubble. */
  own: boolean;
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
      {albumOffer ? <AlbumOfferLine offer={albumOffer} /> : null}
      {agendaOffer && kit.agenda ? (
        <MessageAgendaOffer
          message={message}
          viewerId={kit.viewerId}
          meeting={kit.agenda.meeting}
          pending={agendaPending}
          onAdd={kit.agenda.onAdd}
          onOpen={kit.agenda.onOpen}
        />
      ) : null}
      {message.gif ? <MessageGifImage gif={message.gif} own={own} /> : null}
      <Reactions
        message={message}
        kit={kit}
        own={own}
        overlap={chipsOnBubble}
        picking={picking}
        onPickingChange={onPickingChange}
      />
      {kit.openThread && message.thread && message.thread.reply_count > 0 ? (
        <ThreadSummary
          message={message}
          kit={kit}
          onOpen={() => kit.openThread?.(message)}
        />
      ) : null}
      {message._status === "failed" ? (
        <NotSentLine message={message} kit={kit} />
      ) : null}
      {writeWithoutCard(message) ? (
        <WriteLine message={message} kit={kit} />
      ) : null}
      {hints && !!kit.viewerId && message.sender_id === kit.viewerId ? (
        <ChatHintLine
          messageId={message.id}
          stale={message.is_deleted || !!message.edited_at}
        />
      ) : null}
      {receipt ? <ReadLine status={receipt} /> : null}
    </>
  );
}

/** A message that couldn't be sent: why, Retry and Discard. */
function NotSentLine({ message, kit }: { message: ChatMessage; kit: RowKit }) {
  return (
    <div className="fr:mt-1 fr:flex fr:items-center fr:gap-2">
      <span className="fr:text-meta fr:text-bad">
        {message._final && message._error
          ? message._error
          : MESSAGE_WORDS.notSent}
      </span>
      {/* Refused because its module is off: only Discard (#5448). */}
      {message._final ? null : (
        <Button
          label={MESSAGE_WORDS.retry}
          size="small"
          variant="quiet"
          onClick={() => kit.retry(message)}
        />
      )}
      <Button
        label={MESSAGE_WORDS.discard}
        size="small"
        variant="quietDanger"
        onClick={() => kit.discard(message)}
      />
    </div>
  );
}

/**
 * A command's row with no card to come: what it wrote is saved, or nobody
 * knows. Never Delete, since the row can be the only trace of it, and Retry
 * only where the same request can go again (`message-delivery.md`).
 */
function WriteLine({ message, kit }: { message: ChatMessage; kit: RowKit }) {
  const [trying, setTrying] = useState(false);
  const { replay } = kit;
  return (
    <div className="fr:mt-1 fr:flex fr:items-center fr:gap-2">
      <span className="fr:text-meta fr:text-text-muted">{message._error}</span>
      {message._replay && replay ? (
        <Button
          label={MESSAGE_WORDS.retry}
          size="small"
          variant="quiet"
          pending={trying}
          onClick={() => {
            setTrying(true);
            void replay(message).finally(() => setTrying(false));
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * The replies a message started (R6Chat): who answered, how many, and when
 * last. Pressing it opens the thread beside the conversation (R6Thread).
 */
function ThreadSummary({
  message,
  kit,
  onOpen,
}: {
  message: ChatMessage;
  kit: RowKit;
  onOpen: () => void;
}) {
  useLocalDay();
  const thread = message.thread;
  if (!thread) return null;
  const last = thread.last_reply_at
    ? formatLastReplyWhen(thread.last_reply_at)
    : "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "fr:mt-1.5 fr:inline-flex fr:h-control-small fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-button fr:border fr:border-line fr:bg-fill-hover fr:pr-3 fr:pl-1 fr:text-meta fr:text-text-muted fr:hover:border-line-strong fr:hover:text-text",
        FOCUS_CLASS,
      )}
    >
      {/* Who answered is shown, not read: the count names the button. */}
      <span aria-hidden="true">
        <FaceStack>
          {thread.recent_sender_ids.slice(0, 3).map((id) => (
            // Their photo, as their own rows wear it (#7602).
            <Face
              key={id}
              {...(kit.faceOf?.(id) ?? { name: kit.nameOf(id) })}
              size="small"
            />
          ))}
        </FaceStack>
      </span>
      <span className="fr:font-semibold fr:text-accent-text">
        {MESSAGE_WORDS.replies(thread.reply_count)}
      </span>
      {last ? <span>{MESSAGE_WORDS.lastReplyAt(last)}</span> : null}
    </button>
  );
}
