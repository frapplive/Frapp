import {
  plusCreateContext,
  type PlusCreateContext,
} from "@repo/chat-core/plus-menu";
import { useChatOnly, useMyPermissions } from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { useChapterModules } from "./chapter-modules";

/**
 * What the plus's form rows read, by the context web's conversation passes:
 * the member's role (`plusCreateForms`), the chapter's modules and the
 * connection (#7090, step 4g3). A form reads the same, so one reached any
 * other way than its row is held by the same rules (#7037).
 */
export function usePlusCreateContext(): PlusCreateContext {
  return plusCreateContext({
    role: useMyPermissions(),
    modules: useChapterModules(),
    offline: useConnection().isOffline,
    chatOnly: useChatOnly(),
    // Read only by a form reached without its row; the plus draws no
    // footer, as web's doesn't.
    roleRetryHint: PHONE_ROLE_RETRY,
  });
}

/** What the member does when their role couldn't be read, on the phone. */
const PHONE_ROLE_RETRY = "Close this and try again.";
