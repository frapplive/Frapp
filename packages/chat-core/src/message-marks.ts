import { MESSAGE_WORDS } from "@repo/validation";
import { messageFlagCaption, type MessageFlagView } from "./flags";
import { isDrawnCard, showsEditedMarker } from "./message-actions";
import { replyPreviewText } from "./reply-preview";
import type { ChatMessage } from "./types";

/** A quiet word that marks a message. */
export type MessageMark = { says: string; important?: boolean };

/** A flag's caption: "Important · flagged by Sam". */
export const flagMark = (flag: MessageFlagView): MessageMark => ({
  says: messageFlagCaption(flag),
  important: flag.important,
});

/**
 * What marks a message, in the order both apps draw it: Edited, Pinned, then
 * its flag. A deleted one has none.
 */
export function messageMarks(
  message: Pick<ChatMessage, "is_deleted" | "is_pinned" | "edited_at">,
  flag?: MessageFlagView | null,
): MessageMark[] {
  if (message.is_deleted) return [];
  return [
    ...(showsEditedMarker(message) ? [{ says: MESSAGE_WORDS.edited }] : []),
    ...(message.is_pinned ? [{ says: MESSAGE_WORDS.pinned }] : []),
    ...(flag ? [flagMark(flag)] : []),
  ];
}

/**
 * The one quiet line that stands for a card where it isn't drawn: in the
 * pinned list, and in the channel when this version can't read what is in it.
 * `null` for a message that isn't a card.
 */
export const cardLine = (message: ChatMessage): string | null =>
  isDrawnCard(message) ? replyPreviewText(message) : null;

/** Longer than any run of marks someone types by itself. */
const EMPTY_AT_MOST = 200;
/** Quote and list marks, then at most a title's `#`s, a rule or a fence. */
const EMPTY_LINE =
  /^(?:\s*(?:>|(?:[-*+]|\d{1,9}[.)])(?=\s|$)))*\s*(?:#{1,6}|([-*_])(?:\s*\1){2,}|`{3,}|~{3,})?\s*$/;

/**
 * Whether what someone sent draws no words at all: nothing, or only marks,
 * such as `---` or a lone `#`.
 */
export const drawsNothing = (content: string) =>
  content.trim() === "" ||
  (content.length <= EMPTY_AT_MOST &&
    content.split("\n").every((line) => EMPTY_LINE.test(line)));

/**
 * Whether a message draws words, and where its marks go: after the last one,
 * or on a line of their own under a message with none. A card draws only its
 * note. In Bubbles the flag is on the byline, since red can't be read on the
 * chapter's color.
 */
export function messageLine(
  message: Pick<ChatMessage, "is_deleted" | "is_pinned" | "edited_at">,
  {
    empty,
    card,
    noted,
    flag,
    bubbles,
  }: {
    /** What it says, or its card's note, draws nothing. */
    empty: boolean;
    card: boolean;
    /** Its card has a note. */
    noted: boolean;
    flag: MessageFlagView | null;
    bubbles: boolean;
  },
): {
  drawsWords: boolean;
  marks: { after: MessageMark[]; under: MessageMark[] };
} {
  const drawsWords = message.is_deleted || (!empty && (!card || noted));
  const marks = messageMarks(message, bubbles ? null : flag);
  return {
    drawsWords,
    marks: { after: drawsWords ? marks : [], under: drawsWords ? [] : marks },
  };
}
