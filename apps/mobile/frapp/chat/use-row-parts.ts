import { useEffect, useMemo } from "react";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import {
  drawnCardNote,
  readDrawnCard,
  type DrawnCard,
} from "@repo/chat-core/card-lines";
import type { MessageFlagView } from "@repo/chat-core/flags";
import { isOwnMessage } from "@repo/chat-core/message-actions";
import {
  cardLine,
  messageLine,
  type MessageMark,
} from "@repo/chat-core/message-marks";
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
  /**
   * One quiet line in place of its words: a blocked member's, a deleted one, a
   * card it can't read. `parsed` is every other message's words.
   */
  said: string | null;
  parsed: ParsedBody | null;
  /** The card it draws in place of its words, and the note typed with it. */
  card: DrawnCard | null;
  note: string | null;
  /**
   * Read by a screen reader part by part, not as one element: something under
   * it is a control of its own (a card's options, Retry, an offer).
   */
  inTurn: boolean;
  /** Its words, or its note over a card: not a card or files alone. */
  drawsWords: boolean;
  /** A flag someone put on it: in Bubbles it is on its byline. */
  flag: MessageFlagView | null;
  /**
   * Edited, Pinned and its flag, `after` its words, or `under` a message with
   * none. (Red can't be read on the chapter's color, so no bubble has a flag.)
   */
  marks: { after: MessageMark[]; under: MessageMark[] };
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

const TOMBSTONE_LINE = {
  drawsWords: true,
  marks: { after: [], under: [] },
} satisfies ReturnType<typeof messageLine>;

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
  const said = tombstone
    ? TOMBSTONE_TEXT
    : message.is_deleted
      ? MESSAGE_WORDS.deleted
      : card
        ? null
        : cardLine(message);
  const saysItself = said === null;
  const parsed = useMemo(
    () => (saysItself ? parseMessageBody(words, chips) : null),
    [saysItself, words, chips],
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
  const bubbles = kit.density === "bubbles";
  const flag = quiet ? null : (kit.flagOf?.(message, kit.blockState) ?? null);
  const line = messageLine(message, {
    empty: parsed?.empty ?? false,
    card: card !== null,
    noted: note !== null,
    flag,
    bubbles,
  });
  return {
    message,
    kit,
    quiet,
    own: bubbles && isOwnMessage(message, kit.viewerId),
    sending: message._status === "pending",
    author,
    flair: kit.flair.on && author.flair,
    time: formatMessageTime(message.created_at),
    openAuthor,
    said,
    parsed,
    card,
    note,
    inTurn: !!card || asks,
    flag,
    ...line,
    // A blocked member's is one quiet line, whatever it said.
    ...(tombstone ? TOMBSTONE_LINE : null),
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
