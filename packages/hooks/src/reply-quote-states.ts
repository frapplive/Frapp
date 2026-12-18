import { DELETED_MESSAGE_PLACEHOLDER } from "@repo/chat-core/reply-preview";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { MESSAGE_WORDS } from "@repo/validation";
import type { ReplyQuote } from "./reply-quotes";

/**
 * Every state a reply's quote is drawn in (#8205), written out rather than
 * computed by `replyQuote`, so web's and the phone's row specs each draw
 * their quote in all of them and check the same things: whether it names
 * someone, whether its words are quiet, and whether a press goes anywhere.
 */
export type ReplyQuoteState = {
  name: string;
  quote: ReplyQuote;
  /** What the quote shows: the author's name (if any) and the words. */
  shows: { name: string | null; text: string };
  /** The words are a placeholder, drawn quiet and italic. */
  quiet: boolean;
  /** A press (a click, a tap) goes to the original. */
  opens: boolean;
};

const author = {
  name: "Evan Kouzoukas",
  src: null,
  tint: { fill: "#4a1f2e", text: "#f0739a" },
  roleColor: "#f0739a",
};

export const REPLY_QUOTE_STATES: readonly ReplyQuoteState[] = [
  {
    name: "words",
    quote: {
      author,
      text: "Clean up after yourselves",
      quiet: false,
      opens: true,
    },
    shows: { name: author.name, text: "Clean up after yourselves" },
    quiet: false,
    opens: true,
  },
  {
    name: "deleted",
    quote: {
      author,
      text: DELETED_MESSAGE_PLACEHOLDER,
      quiet: true,
      opens: false,
    },
    shows: { name: author.name, text: DELETED_MESSAGE_PLACEHOLDER },
    quiet: true,
    opens: false,
  },
  {
    name: "hidden",
    quote: { author: null, text: TOMBSTONE_TEXT, quiet: true, opens: false },
    shows: { name: null, text: TOMBSTONE_TEXT },
    quiet: true,
    opens: false,
  },
  {
    name: "earlier",
    quote: {
      author: null,
      text: MESSAGE_WORDS.earlierMessage,
      quiet: true,
      opens: true,
    },
    shows: { name: null, text: MESSAGE_WORDS.earlierMessage },
    quiet: true,
    opens: true,
  },
];
