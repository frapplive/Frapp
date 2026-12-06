import { pollsGateOf, type PollsGate } from "@repo/chat-core/polls";
import {
  paidWriteHold,
  useChapterModulesRead,
  useCurrentChapter,
} from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";

/**
 * Whether Polls is on for the chapter, or why that isn't known, and a way
 * to read it again: the one rule web's new chat shares
 * (`useChapterModulesRead` in `@repo/hooks`), with the phone's connection
 * state.
 */
export function usePollsGate(): { gate: PollsGate; retry: () => void } {
  const chapter = useCurrentChapter();
  const read = useChapterModulesRead(chapter, useConnection().isOffline);
  return {
    gate: pollsGateOf({
      pollsEnabled: read.pollsEnabled,
      fetchStatus: chapter.fetchStatus,
    }),
    retry: read.retry,
  };
}

/**
 * Why a paid write (a change to a task) can't be made right now, or `null`
 * (`paidWriteHold` in `@repo/hooks`, as on web), with the phone's
 * connection state.
 */
export function usePaidWriteHold(): { hold: string | null; loading: boolean } {
  return paidWriteHold(useCurrentChapter(), useConnection().isOffline);
}
