import { createContext } from "react";

/**
 * What changing a kept chat on the server also changes on the device: the
 * thread it is open as (`ask-thread-store.ts`). Its own file, because the
 * threads read the kept chats and the kept chats' mutations reach back here.
 * Null with no `AskThreadsProvider` above, where no thread is open.
 */
export interface AskThreadMemory {
  forget: (conversationId: string) => void;
  forgetSaved: () => void;
  forgetAnswered: () => void;
  rename: (conversationId: string, title: string) => void;
}

export const AskThreadMemoryContext = createContext<AskThreadMemory | null>(
  null,
);
