"use client";

import { useMemo, type MouseEvent } from "react";
import {
  drawnCardNote,
  readDrawnCard,
  type DrawnCard,
} from "@repo/chat-core/card-lines";
import type { MessageFlagView } from "@repo/chat-core/flags";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { useReplyQuote, type ReplyQuote } from "@repo/hooks/reply-quotes";
import type { RowAuthor } from "./row-author";
import type { RowKit } from "./row-kit";

/** What a sent message says, read once by its row for either layout. */
export type RowParts = {
  message: ChatMessage;
  kit: RowKit;
  author: RowAuthor;
  /**
   * The Holiday season's flair (#6919): on a member's post, never the
   * system's, once the season is on and the chapter's names have loaded.
   */
  flair: boolean;
  flag: MessageFlagView | null;
  /** The card it draws in place of its words, and the note typed with it. */
  card: DrawnCard | null;
  note: string | null;
  /** The quote of what it answers (#8205), and going to it. */
  quote: ReplyQuote | null;
  openQuote: (() => void) | undefined;
  chips: (token: string) => boolean;
  /** A press on an `@` chip (`MessageBody`). */
  onChip:
    | ((
        handle: string,
      ) => ((event: MouseEvent<HTMLButtonElement>) => void) | null)
    | undefined;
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
      return id
        ? (event: MouseEvent<HTMLButtonElement>) =>
            openProfile(id, event.currentTarget)
        : null;
    };
  }, [openProfile, mentionedIn, mentionsKey]);
  // Not over a deleted reply, which no longer says anything to answer with.
  const replyToId = message.is_deleted ? null : message.reply_to_id;
  const quote = useReplyQuote(kit.quotes, replyToId);
  const author = kit.authorOf(message);
  const card = readDrawnCard(message);
  return {
    message,
    kit,
    author,
    flair: !!kit.flair?.on && !!author.flair,
    flag: kit.flagOf?.(message) ?? null,
    card,
    note: drawnCardNote(message, card),
    quote,
    openQuote: replyToId ? () => kit.jumpTo(replyToId) : undefined,
    chips,
    onChip,
  };
}
