import { useContext, type MouseEvent } from "react";
import { FORWARDED_LABEL } from "@repo/chat-core/forwarded";
import { isDrawnCard } from "@repo/chat-core/message-actions";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";
import { EmojiText } from "@repo/ui/web/emoji";
import { ForwardedCard, type ForwardedFacts } from "./forwarded-card";
import { MessageGifImage } from "./gif-image";
import { MessageBody } from "./message-body";
import { OnAccentContext } from "./on-accent";

/**
 * The words of a message: its text, a card's one line, or "Deleted". A
 * pinned message is drawn whole with these too (R15Messages), where an
 * event, poll or task keeps its one line: the pinned list is a list of
 * raised rows, and a card inside one wouldn't stand apart from it. Open it
 * from there to see the card in the conversation.
 */
export function Words({
  message,
  chips,
  onChip,
  forward,
  copy = true,
}: {
  message: ChatMessage;
  chips: (token: string) => boolean;
  /** A press on an `@` chip (`MessageBody`). */
  onChip?: (
    handle: string,
  ) => ((event: MouseEvent<HTMLButtonElement>) => void) | null;
  /**
   * A forwarded copy's facts, which draw its whole card (#4864); without
   * them a copy is drawn as its words under "Forwarded" (the pinned list).
   */
  forward?: ForwardedFacts | null;
  /**
   * Draws a forwarded copy after the words. Bubbles draws it bare beside the
   * bubble instead (`ForwardedCopy`), so it passes `false`.
   */
  copy?: boolean;
}) {
  // On the viewer's own bubble the quiet lines keep the bubble's own text,
  // since a faint grey on the accent isn't a pair (`OnAccentContext`).
  const onAccent = useContext(OnAccentContext);
  if (message.is_deleted) {
    return (
      <span className={onAccent ? "fr:italic" : "fr:text-text-faint"}>
        {MESSAGE_WORDS.deleted}
      </span>
    );
  }
  if (isDrawnCard(message)) {
    return (
      <span className={onAccent ? undefined : "fr:text-text-muted"}>
        <EmojiText text={replyPreviewText(message)} />
      </span>
    );
  }
  return (
    <>
      {message.content.trim() ? (
        <MessageBody content={message.content} chips={chips} onChip={onChip} />
      ) : null}
      {copy ? (
        <ForwardedCopy message={message} chips={chips} forward={forward} />
      ) : null}
    </>
  );
}

/**
 * A forwarded copy (#4864): its whole card from its facts, or without them
 * its words under "Forwarded" (the pinned list). Nothing for a copy whose
 * original was deleted or whose sender the viewer blocked.
 */
export function ForwardedCopy({
  message,
  chips,
  forward,
}: {
  message: ChatMessage;
  chips: (token: string) => boolean;
  forward?: ForwardedFacts | null;
}) {
  const copy = message.forwarded_from;
  if (!copy || message.is_deleted || isDrawnCard(message)) return null;
  if (forward) {
    return (
      <ForwardedCard
        forwarded={copy}
        facts={forward}
        gif={(gif) => <MessageGifImage gif={gif} />}
      />
    );
  }
  if (copy.deleted || copy.sender_blocked) return null;
  return (
    <span className="fr:mt-1 fr:block fr:border-l-2 fr:border-line-strong fr:pl-3">
      <span className="fr:block fr:text-small fr:text-text-faint">
        {FORWARDED_LABEL}
      </span>
      <MessageBody content={copy.content} chips={chips} />
    </span>
  );
}

/**
 * Whether a message has words for Compact's name to lead: its own text, or
 * the "Deleted" line. A message of only files, a GIF or a forwarded copy
 * puts the name on a line of its own above them.
 */
export function hasLeadableWords(message: ChatMessage): boolean {
  return message.is_deleted || message.content.trim().length > 0;
}

/**
 * Whether a message has words for a bubble: its own text, a card's one line,
 * or the "Deleted" line. One of only files, a GIF or a forwarded copy draws
 * them bare, with no empty bubble above.
 */
export function hasBubbleWords(message: ChatMessage): boolean {
  return hasLeadableWords(message) || isDrawnCard(message);
}

/** Tells a screen reader a message is still on its way. */
export function SendingSpoken({ message }: { message: ChatMessage }) {
  return message._status === "pending" ? (
    <span className="fr:sr-only">{MESSAGE_WORDS.sending}</span>
  ) : null;
}
