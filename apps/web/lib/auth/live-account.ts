import { MemberFacingError } from "@repo/hooks/error-copy";
import { readSession } from "@/lib/auth/request-token";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * The signed-in account right now: the one the API client's token is for.
 * Read through `readSession`, which bounds a session read stuck behind a
 * sign-in refresh the network never answers.
 */
export async function liveUserId(): Promise<string | null> {
  const { data } = await readSession(createSupabaseBrowserClient());
  return data.session?.user?.id ?? null;
}

/**
 * The check a long upload runs before each step (backwork's bulk upload and
 * its other files, the folder import, both trees): refuses, in `message`,
 * once the active chapter is no longer `chapterId`, the signed-in account is
 * no longer `userId`, or `ended` says the run has stopped. The account is
 * read live, so a sign-in in another tab stops the next request.
 */
export function liveAccountGuard({
  userId,
  chapterId,
  message,
  ended = () => false,
}: {
  /** Null when nobody was signed in as it began: then nothing files. */
  userId: string | null;
  chapterId: string | null;
  message: string;
  ended?: () => boolean;
}): () => Promise<void> {
  return async () => {
    const stale = () =>
      ended() || useChapterStore.getState().activeChapterId !== chapterId;
    if (stale() || (await liveUserId()) !== userId || stale()) {
      throw new MemberFacingError(message);
    }
  };
}
