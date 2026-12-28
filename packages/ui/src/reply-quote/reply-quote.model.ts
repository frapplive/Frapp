import type { ReplyQuote } from "@repo/hooks/reply-quotes";
import { MESSAGE_WORDS } from "@repo/validation";

export type ReplyQuoteProps<Src = string> = {
  /** What it reads (`replyQuote`). */
  quote: ReplyQuote<Src>;
  /** Goes to the original; left out where nothing can be gone to. */
  onOpen?: () => void;
};

/** Where its line runs, both from the row's content (`replyElbow`). */
export type ReplyLineProps = {
  /** Where the line drops: the face's center, or the words' edge. */
  from: number;
  /** Where the quote starts. */
  to: number;
};

/** What a screen reader hears where the quote is a press of its own. */
export const replyQuoteSays = ({ author, text }: ReplyQuote<unknown>) =>
  `${MESSAGE_WORDS.replyingTo(author?.name ?? null, text)}. ${MESSAGE_WORDS.goToOriginal}`;
