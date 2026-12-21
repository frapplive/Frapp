import { createContext, useCallback, useContext } from "react";
import type { AskConversation } from "@repo/hooks";
import type { AskAccess } from "@repo/validation";

export interface AskOpenBridge {
  /** Whether this member has Frapp Intelligence (`"yes"`). */
  access: AskAccess;
  /** The saved thread open on Ask's screen, or null. */
  conversationId: string | null;
  /** Whether the open thread (ignoring channel turns) has a question in flight. */
  threadWorking: boolean;
  /** Starts a new thread unless the open thread has a question in flight. */
  startNewThread: () => void;
  /** Opens a saved thread into the shared Ask conversation. */
  openThread: AskConversation["open"];
  /** Stores words for Ask's field (Search's "about …"). */
  keepDraft: (text: string) => void;
}

/**
 * Provided by `ChannelAskBridge` at the root of `FrappShell` so any way in to
 * Frapp Intelligence (`useOpenAsk`, `AskChatRows`) can check access, start or
 * open a thread, and hand in a draft without importing native auth/crypto
 * modules in isolated screen tests.
 */
export const AskOpenBridgeContext = createContext<AskOpenBridge | null>(null);

export function useAskBridgeAccess(): AskAccess {
  return useContext(AskOpenBridgeContext)?.access ?? "no";
}

export function useAskThreadState(): {
  conversationId: string | null;
  threadWorking: boolean;
} {
  const bridge = useContext(AskOpenBridgeContext);
  return {
    conversationId: bridge?.conversationId ?? null,
    threadWorking: bridge?.threadWorking ?? false,
  };
}

export function useStartNewAskThread(): () => void {
  const bridge = useContext(AskOpenBridgeContext);
  return useCallback(() => {
    bridge?.startNewThread();
  }, [bridge]);
}

export function useOpenAskThread(): AskConversation["open"] | null {
  return useContext(AskOpenBridgeContext)?.openThread ?? null;
}

export function useKeepAskDraftFromBridge(): (text: string) => void {
  const bridge = useContext(AskOpenBridgeContext);
  return useCallback(
    (text: string) => {
      bridge?.keepDraft(text);
    },
    [bridge],
  );
}
