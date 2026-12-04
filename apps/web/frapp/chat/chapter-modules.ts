"use client";

import { pollsGateOf, type PollsGate } from "@repo/chat-core/polls";
import type { PlusMenuModuleStatus } from "@repo/chat-core/plus-menu";
import { useCurrentChapter } from "@repo/hooks";
import { isModuleEnabled } from "@repo/validation";

/**
 * Which of the chapter's modules are on, from the member's view of the
 * chapter (`GET /v1/chapters/current`, which every member can read), and
 * where that read stands: the poll card's Vote, Close poll and the plus's
 * rows all answer from it, so they can't disagree.
 */
export function useChapterModules(): {
  status: PlusMenuModuleStatus;
  isEnabled: (moduleKey: string) => boolean;
  /** Whether Polls is on, or why that isn't known (`pollsGateOf`). */
  pollsGate: PollsGate;
  retry: () => void;
} {
  const chapter = useCurrentChapter();
  const enabled = (
    chapter.data as { enabled_modules?: Record<string, boolean> } | undefined
  )?.enabled_modules;
  const known = chapter.data !== undefined;
  const status: PlusMenuModuleStatus = known
    ? "ready"
    : chapter.fetchStatus === "paused"
      ? "offline"
      : chapter.isError
        ? "error"
        : "loading";
  return {
    status,
    isEnabled: (moduleKey) => isModuleEnabled(enabled, moduleKey),
    pollsGate: pollsGateOf({
      pollsEnabled: known ? isModuleEnabled(enabled, "polls") : undefined,
      fetchStatus: chapter.fetchStatus,
    }),
    retry: () => void chapter.refetch(),
  };
}
