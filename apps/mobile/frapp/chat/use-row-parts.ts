import { useEffect, useMemo } from "react";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import {
  drawnCardNote,
  readDrawnCard,
  type DrawnCard,
} from "@repo/chat-core/card-lines";
import {
  isOwnMessage,
  showsEditedMarker,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { useReplyQuote, type ReplyQuote } from "@repo/hooks/reply-quotes";
import { useLocalDay } from "@repo/hooks/use-now";
import { MESSAGE_WORDS } from "@repo/validation";
import type { ForwardedFacts } from "./forwarded-card";
import {
  parseMessageBody,
  type ChipPress,
  type ParsedBody,
} from "./message-body";
import type { RowKit } from "./row-kit";
import { useRowHold, type RowHold } from "./row-press";

/** What a sent message says, read once by its row for either layout. */
export type RowParts = {
  message: ChatMessage;
  kit: RowKit;
  /** A blocked member's message or a deleted one: one quiet line. */
  quiet: boolean;
  /** Only Bubbles sides a message: the viewer's own sits right. */
  own: boolean;
  sending: boolean;
  author: ReturnType<RowKit["authorOf"]>;
  /** The Holiday season's hat and mark, on a member's post. */
  flair: boolean;
  /** The author line's time, with its day before today (#8536). */
  time: string;
  /** Opens the sender's page, from their name or face. */
  openAuthor: (() => void) | undefined;
  /** The words, and `parsed` for a message that isn't `quiet`. */
  words: string;
  parsed: ParsedBody | null;
  /** The card it draws in place of its words, and the note typed with it. */
  card: DrawnCard | null;
  note: string | null;
  /**
   * Read by a screen reader part by part, not as one element: something under
   * it is a control of its own (a card's options, Retry, an offer).
   */
  inTurn: boolean;
  edited: boolean;
  pinned: boolean;
  /** The quote of what it answers (#8205), and going to it. */
  quote: ReplyQuote<string | number> | null;
  openQuote: (() => void) | undefined;
  /** A forwarded copy's author, channel and placeholder. */
  forward: ForwardedFacts | null;
  /** The link's card, never over a deleted or blocked message. */
  preview: ChatMessage["link_preview"] | null;
  onChip: ChipPress | null;
  menu: RowHold;
};

export function useRowParts(
  message: ChatMessage,
  kit: RowKit,
  {
    tombstone,
    asks,
  }: {
    tombstone: boolean;
    /** A line under the words asks for an answer. */
    asks: boolean;
  },
): RowParts {
  const quiet = tombstone || message.is_deleted;
  const author = kit.authorOf(message);
  const card = tombstone ? null : readDrawnCard(message);
  const menu = useRowHold(message, kit, !tombstone);
  const { hold } = menu;
  // Read again when the day turns, so the time's day words move.
  useLocalDay();
  const chips = useMentionChips(message);
  // Over a card, only the note: the words sent can also name what it shows.
  const note = drawnCardNote(message, card);
  const words = note ?? message.content;
  const parsed = useMemo(
    () => (quiet ? null : parseMessageBody(words, chips)),
    [quiet, words, chips],
  );
  // Not over a deleted reply, which no longer says anything (#8205).
  const quoting = quiet ? null : message.reply_to_id;
  const quote = useReplyQuote(kit.quotes, quoting);
  const { jumpTo, openProfile, mentionedIn, nameDrawn } = kit;
  const quoted = quote?.author?.name;
  useEffect(
    () =>
      quoting && quoted
        ? nameDrawn?.({ on: "quote", messageId: quoting, drawn: quoted })
        : undefined,
    [nameDrawn, quoting, quoted],
  );
  const quoteOpens = !!quote?.opens;
  const openQuote = useMemo(
    () => (quoting && quoteOpens && jumpTo ? () => jumpTo(quoting) : undefined),
    [quoting, quoteOpens, jumpTo],
  );
  const profileId = tombstone ? null : (author.profileId ?? null);
  const openAuthor = useMemo(
    () => (openProfile && profileId ? () => openProfile(profileId) : undefined),
    [openProfile, profileId],
  );
  const onChip = useMemo<ChipPress | null>(
    () =>
      openProfile && mentionedIn
        ? {
            open: (handle) => {
              const id = mentionedIn(message, handle);
              return id ? () => openProfile(id) : null;
            },
            hold,
          }
        : null,
    [openProfile, mentionedIn, message, hold],
  );
  return {
    message,
    kit,
    quiet,
    own: kit.density === "bubbles" && isOwnMessage(message, kit.viewerId),
    sending: message._status === "pending",
    author,
    flair: kit.flair.on && author.flair,
    time: formatMessageTime(message.created_at),
    openAuthor,
    words: tombstone
      ? TOMBSTONE_TEXT
      : message.is_deleted
        ? MESSAGE_WORDS.deleted
        : words,
    parsed,
    card,
    note,
    inTurn: !!card || asks,
    edited: !quiet && showsEditedMarker(message),
    pinned: !quiet && message.is_pinned,
    quote,
    openQuote,
    forward:
      quiet || !message.forwarded_from
        ? null
        : (kit.forwardOf?.(message, kit.blockState) ?? null),
    preview: quiet ? null : (message.link_preview ?? null),
    onChip,
    menu,
  };
}
