import { createContext, useContext } from "react";

/** Opens the tall emoji picker (#6967) to react to one message. */
export type PickReaction = (messageId: string) => void;

/**
 * Provided by a screen that hosts the reaction picker (`useReactionPicker`),
 * read by the + at the end of a message's reaction chips. The twin of
 * `SeeReactionsContext`, and a context for the same reason: the chips sit
 * under every card kind as well as every message. Without a provider the
 * chips end without a +.
 */
export const PickReactionContext = createContext<PickReaction | null>(null);

export function usePickReaction(): PickReaction | null {
  return useContext(PickReactionContext);
}
