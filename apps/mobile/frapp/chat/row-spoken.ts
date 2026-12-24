import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
} from "@repo/chat-core/forwarded";
import { type ChatMessage, writeWithoutCard } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";
import type { ForwardedFacts } from "./forwarded-card";
import { spokenFiles } from "./message-files";
import type { RowFilesState } from "./row-files";
import type { RowReactions } from "./row-reactions";
import type { ThreadReplies } from "./row-under";
import type { RowParts } from "./use-row-parts";

/**
 * What a row says to a screen reader: what is drawn, not what was typed (no
 * marks, no task's address). A card row isn't one element (its options are
 * each a control, and its words, quote, files and reaction chips are read in
 * turn), so it says the rest: who and when, and what marks the message.
 */
export function spokenRow(
  parts: RowParts,
  {
    files,
    reactions,
    replies,
    pinged,
  }: {
    files: RowFilesState;
    reactions: RowReactions;
    replies: ThreadReplies | null;
    pinged: boolean;
  },
): string {
  const { message, author, time, card, quote, forward, parsed } = parts;
  const who = [author.name, time];
  const marked = [
    parts.edited ? MESSAGE_WORDS.edited : null,
    parts.pinned ? MESSAGE_WORDS.pinned : null,
    pinged ? MESSAGE_WORDS.mentionsYou : null,
  ];
  const said = card
    ? [...who, ...marked, replies?.spoken]
    : [
        ...who,
        quote
          ? MESSAGE_WORDS.replyingTo(quote.author?.name ?? null, quote.text)
          : null,
        parsed ? parsed.spoken : parts.words,
        files.any ? spokenFiles(message, files.shown) : null,
        files.gif ? MESSAGE_WORDS.gif(files.gif.title) : null,
        forward && message.forwarded_from
          ? spokenForward(message.forwarded_from, forward)
          : null,
        parts.preview?.title,
        ...marked,
        ...reactions.entries.map(({ emoji, users }) =>
          MESSAGE_WORDS.reactedWith(users.length, emoji),
        ),
        replies?.spoken,
        parts.sending ? MESSAGE_WORDS.sending : null,
        message._status === "failed" ? MESSAGE_WORDS.notSent : null,
        writeWithoutCard(message) ? message._error : null,
      ];
  return said.filter(Boolean).join(", ");
}

/** A forwarded copy, read in the row's label as its card shows it. */
function spokenForward(
  copy: NonNullable<ChatMessage["forwarded_from"]>,
  facts: ForwardedFacts,
): string {
  if (copy.deleted) return `${FORWARDED_LABEL}: ${FORWARDED_ORIGINAL_DELETED}`;
  if (facts.hidden) return `${FORWARDED_LABEL}: ${facts.hidden}`;
  return `${FORWARDED_LABEL} from ${facts.author}: ${copy.content}`;
}
