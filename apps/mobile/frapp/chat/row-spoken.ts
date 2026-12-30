import { importedReactionGlyph } from "@repo/chat-core/imported-reactions";
import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
} from "@repo/chat-core/forwarded";
import {
  CONVERSATION_READ_STATUS_LABEL,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import { messageMarks } from "@repo/chat-core/message-marks";
import { type ChatMessage, writeWithoutCard } from "@repo/chat-core/types";
import { spokenReplies, type ThreadReplies } from "@repo/hooks/thread-replies";
import { chapterTagDrawn } from "@repo/ui/phone/chapter-tag";
import { MESSAGE_WORDS } from "@repo/validation";
import type { ForwardedFacts } from "./forwarded-card";
import { spokenFiles } from "./message-files";
import type { RowFilesState } from "./row-files";
import type { RowReactions } from "./row-reactions";
import type { RowParts } from "./use-row-parts";

/**
 * What a row says to a screen reader: what is drawn, not what was typed (no
 * marks, no task's address). A row read in turn (`RowParts.inTurn`) says who
 * and when and what marks the message, and the rest is read where it is drawn.
 */
export function spokenRow(
  parts: RowParts,
  {
    files,
    reactions,
    replies,
    pinged,
    receipt,
  }: {
    files: RowFilesState;
    reactions: RowReactions;
    replies: ThreadReplies | null;
    pinged: boolean;
    receipt: ConversationReadStatus | null;
  },
): string {
  const { message, author, time, quote, forward, parsed } = parts;
  const thread = replies ? spokenReplies(replies) : null;
  const who = [
    author.name,
    author.tag ? chapterTagDrawn(author.tag).spoken : null,
    time,
  ];
  const marks = parts.quiet ? [] : messageMarks(message, parts.flag);
  const marked = [
    ...marks.map(({ says }) => says),
    pinged ? MESSAGE_WORDS.mentionsYou : null,
  ];
  const said = parts.inTurn
    ? [...who, ...marked, thread]
    : [
        ...who,
        quote
          ? MESSAGE_WORDS.replyingTo(quote.author?.name ?? null, quote.text)
          : null,
        parsed ? parsed.spoken : parts.said,
        files.any ? spokenFiles(message, files.shown) : null,
        files.gif ? MESSAGE_WORDS.gif(files.gif.title) : null,
        forward && message.forwarded_from
          ? spokenForward(message.forwarded_from, forward)
          : null,
        parts.preview?.title,
        ...marked,
        ...reactions.imported.map((reaction) =>
          MESSAGE_WORDS.importedReaction(
            reaction.count,
            importedReactionGlyph(reaction),
          ),
        ),
        ...reactions.entries.map(({ emoji, users }) =>
          MESSAGE_WORDS.reactedWith(users.length, emoji),
        ),
        thread,
        parts.sending ? MESSAGE_WORDS.sending : null,
        writeWithoutCard(message) ? message._error : null,
        receipt ? CONVERSATION_READ_STATUS_LABEL[receipt] : null,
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
