import { createContext, useContext } from "react";

/** The message menu's row that opens the who-reacted sheet on All (#6635). */
export const SEE_REACTIONS_LABEL = "See reactions";
/** A reaction chip's accessibility action beside its toggle (#6635). */
export const SEE_WHO_REACTED_A11Y_LABEL = "See who reacted";

/**
 * Opens the who-reacted sheet (#6635) on a message, at one emoji's tab
 * (its `action_type`) or, with `null`, at All.
 */
export type SeeReactions = (
  messageId: string,
  actionType: string | null,
) => void;

/**
 * Provided by a screen that hosts the who-reacted sheet (s05's thread and the
 * open-thread screen), read by every reaction chip (`ReactionRow` in
 * `components/chat/message-item.tsx`). A context rather than a prop because
 * the chips sit under every card kind as well as every message, and each would
 * otherwise have to hand it down. Without a provider a chip's long-press opens
 * the message actions, as it did before.
 */
export const SeeReactionsContext = createContext<SeeReactions | null>(null);

export function useSeeReactions(): SeeReactions | null {
  return useContext(SeeReactionsContext);
}
