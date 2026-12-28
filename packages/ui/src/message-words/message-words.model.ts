import type { MessageMark } from "@repo/chat-core/message-marks";

export type MessageWordsProps = {
  /** In a list of messages: the pinned ones. */
  size?: "row";
  /** On the viewer's own bubble, in the ink that reads there. */
  own?: boolean;
  /** Said in place of the message: that it was deleted, a card's one line. */
  quiet?: boolean;
  /** Still on its way. */
  sending?: boolean;
};

export const wordsPicks = ({ size, own, quiet, sending }: MessageWordsProps) =>
  ({
    size,
    on: own ? "own" : undefined,
    ink: quiet ? "quiet" : undefined,
    state: sending ? "sending" : undefined,
  }) as const;

/** The three sizes a typed title comes in. */
export const TITLE_PARTS = { 1: "heading", 2: "title", 3: "strong" } as const;
export type TitleLevel = keyof typeof TITLE_PARTS;

export type MessageMarksProps = {
  marks: readonly MessageMark[];
  /** On a line of its own, under a message with no words to follow. */
  under?: boolean;
  /** That line, at the side of the viewer's own bubble. */
  own?: boolean;
};
