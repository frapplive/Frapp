import type { ReactNode } from "react";
import { AskThreadsProvider } from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";

/**
 * The member's threads with Frapp Intelligence (`spec/behavior/ai.md` §
 * Threads), held above every place that shows one: the chat list, Ask's
 * screens, and a channel a member asked `@Frapp` from (#4713). A turn asked
 * in one is there in the others.
 *
 * They are the signed-in member's, in the chapter they are in: either
 * changing starts over, so nothing asked as one account or in one chapter is
 * shown in another.
 */
export function AskThreadsHost({ children }: { children: ReactNode }) {
  const { userId, chapterId } = useAuthSession();
  return (
    <AskThreadsProvider scope={`${userId ?? ""}:${chapterId ?? ""}`}>
      {children}
    </AskThreadsProvider>
  );
}
