import {
  REPLY_QUOTE_STATES,
  type ReplyQuoteState,
} from "@repo/hooks/reply-quote-states";

/** Every state it can be in, as both apps' message rows draw them too. */
export const replyQuoteStates: Record<string, ReplyQuoteState> =
  Object.fromEntries(REPLY_QUOTE_STATES.map((state) => [state.name, state]));
