"use client";

import { useMemo } from "react";
import {
  drawnCardNote,
  readDrawnCard,
  type DrawnCard,
} from "@repo/chat-core/card-lines";
import type { ChatDensity } from "@repo/chat-core/density";
import type { MessageFlagView } from "@repo/chat-core/flags";
import { isOwnMessage } from "@repo/chat-core/message-actions";
import {
  cardLine,
  drawsNothing,
  messageLine,
  type MessageMark,
} from "@repo/chat-core/message-marks";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { useReplyQuote, type ReplyQuote } from "@repo/hooks/reply-quotes";
import { useLocalDay } from "@repo/hooks/use-now";
import { MESSAGE_WORDS } from "@repo/validation";
import type { OpensMention } from "./message-body";
import type { RowKit } from "./row-kit";
import { leadOf } from "./row-lead";

/** What a sent message says, read once by its row for either layout. */
export type RowParts = {
  message: ChatMessage;
  kit: RowKit;
  /** The member's density here. */
  lead: ChatDensity;
  /** Only Bubbles sides a message: the viewer's own sits right. */
  own: boolean;
  sending: boolean;
  /** The author line's time, with its day before today (#8536). */
  time: string;
  author: ReturnType<RowKit["authorOf"]>;
  /**
   * The Holiday season's flair (#6919): on a member's post, never the
   * system's, once the season is on and the chapter's names have loaded.
   */
  flair: boolean;
  flag: MessageFlagView | null;
  /** The card it draws in place of its words, and the note typed with it. */
  card: DrawnCard | null;
  note: string | null;
  /** Said for it in place of its words: a deleted one, a card it can't read. */
  said: string | null;
  /** Its words, or its note over a card: not a card or files alone. */
  drawsWords: boolean;
  /**
   * Edited, Pinned and its flag, `after` its words, or `under` a message with
   * none. In Bubbles the flag is on its byline (red can't be read on the
   * chapter's color).
   */
  marks: { after: MessageMark[]; under: MessageMark[] };
  /** The quote of what it answers (#8205), and going to it. */
  quote: ReplyQuote | null;
  openQuote: (() => void) | undefined;
  chips: (token: string) => boolean;
  onChip: OpensMention | undefined;
};

export function useRowParts(message: ChatMessage, kit: RowKit): RowParts {
  const chips = useMentionChips(message);
  // Held still across renders (and across reaction toggles on this row), so
  // the words' memo holds and a row isn't parsed again unless its mentions or
  // roster change.
  const { openProfile, mentionedIn } = kit;
  const mentionsKey = (message.mentions ?? []).join(",");
  const onChip = useMemo(() => {
    if (!openProfile) return undefined;
    const mentionTarget = {
      mentions: mentionsKey ? mentionsKey.split(",") : [],
    } as ChatMessage;
    return (handle: string) => {
      const id = mentionedIn(mentionTarget, handle);
      return id ? (at: HTMLElement) => openProfile(id, at) : null;
    };
  }, [openProfile, mentionedIn, mentionsKey]);
  // Not over a deleted reply, which no longer says anything to answer with.
  const replyToId = message.is_deleted ? null : message.reply_to_id;
  const quote = useReplyQuote(kit.quotes, replyToId);
  const author = kit.authorOf(message);
  const card = readDrawnCard(message);
  const note = drawnCardNote(message, card);
  const said = message.is_deleted
    ? MESSAGE_WORDS.deleted
    : card
      ? null
      : cardLine(message);
  const lead = leadOf(kit);
  const flag = kit.flagOf?.(message) ?? null;
  const line = messageLine(message, {
    empty: said === null && drawsNothing(note ?? message.content),
    card: card !== null,
    noted: note !== null,
    flag,
    bubbles: lead === "bubbles",
  });
  // Read again when the day turns, so the time's day words move.
  useLocalDay();
  return {
    message,
    kit,
    lead,
    own: lead === "bubbles" && isOwnMessage(message, kit.viewerId),
    sending: message._status === "pending",
    time: formatMessageTime(message.created_at),
    author,
    flair: !!kit.flair?.on && !!author.flair,
    flag,
    card,
    note,
    said,
    ...line,
    quote,
    openQuote: replyToId ? () => kit.jumpTo(replyToId) : undefined,
    chips,
    onChip,
  };
}
