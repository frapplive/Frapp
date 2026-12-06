"use client";

import { pollsGateOf, type PollsGate } from "@repo/chat-core/polls";
import type { PlusMenuModuleStatus } from "@repo/chat-core/plus-menu";
import {
  paidWriteHold,
  useChapterModulesRead,
  useCurrentChapter,
} from "@repo/hooks";
import { useNetwork } from "@/lib/providers/network-provider";

/**
 * Which of the chapter's modules are on, and where that read stands
 * (`useChapterModulesRead` in `@repo/hooks`, the one rule web's and the
 * phone's new chat share), with web's connection state.
 */
export function useChapterModules(): {
  status: PlusMenuModuleStatus;
  isEnabled: (moduleKey: string) => boolean;
  /** Whether Polls is on, or why that isn't known (`pollsGateOf`). */
  pollsGate: PollsGate;
  retry: () => void;
} {
  const chapter = useCurrentChapter();
  const { isOffline } = useNetwork();
  const read = useChapterModulesRead(chapter, isOffline);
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

/**
 * Why a paid write can't be made right now, or `null` (`paidWriteHold` in
 * `@repo/hooks`), with web's connection state.
 */
export function usePaidWriteHold(): { hold: string | null; loading: boolean } {
  return paidWriteHold(useCurrentChapter(), useNetwork().isOffline);
}
