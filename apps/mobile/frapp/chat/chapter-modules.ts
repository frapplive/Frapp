import type { PlusMenuModuleStatus } from "@repo/chat-core/plus-menu";
import { pollsGateOf, type PollsGate } from "@repo/chat-core/polls";
import {
  paidWriteHold,
  useChapterModulesRead,
  useCurrentChapter,
} from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";

/**
 * Which of the chapter's modules are on, and where that read stands
 * (`useChapterModulesRead` in `@repo/hooks`, the one rule web's and the
 * phone's new chat share), with the phone's connection state: the plus's
 * rows read the status (#7037), a poll card reads whether Polls is on.
 * Web's `useChapterModules` is the same hook.
 */
export function useChapterModules(): {
  status: PlusMenuModuleStatus;
  isEnabled: (moduleKey: string) => boolean;
  /** Whether Polls is on, or why that isn't known (`pollsGateOf`). */
  pollsGate: PollsGate;
  retry: () => void;
} {
  const chapter = useCurrentChapter();
  const read = useChapterModulesRead(chapter, useConnection().isOffline);
  return {
    status: read.status,
    isEnabled: read.isEnabled,
    pollsGate: pollsGateOf({
      pollsEnabled: read.pollsEnabled,
      fetchStatus: chapter.fetchStatus,
    }),
    retry: read.retry,
  };
}

/** Whether Polls is on for the chapter, and a way to read it again. */
export function usePollsGate(): { gate: PollsGate; retry: () => void } {
  const { pollsGate, retry } = useChapterModules();
  return { gate: pollsGate, retry };
}

/**
 * Why a paid write (a change to a task) can't be made right now, or `null`
 * (`paidWriteHold` in `@repo/hooks`, as on web), with the phone's
 * connection state.
 */
export function usePaidWriteHold(): { hold: string | null; loading: boolean } {
  return paidWriteHold(useCurrentChapter(), useConnection().isOffline);
}
