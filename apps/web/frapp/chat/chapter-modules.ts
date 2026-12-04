"use client";

import { useEffect, useRef } from "react";
import { pollsGateOf, type PollsGate } from "@repo/chat-core/polls";
import type { PlusMenuModuleStatus } from "@repo/chat-core/plus-menu";
import { useCurrentChapter } from "@repo/hooks";
import {
  CHAT_CARD_WORDS,
  isModuleEnabled,
  isSubscriptionStatus,
  subscriptionWriteState,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";

type ChapterRead = {
  enabled_modules?: Record<string, boolean>;
  subscription_status?: unknown;
  past_due_since?: string | null;
};

/**
 * Which of the chapter's modules are on, from the member's view of the
 * chapter (`GET /v1/chapters/current`, which every member can read), and
 * where that read stands: the poll card's Vote, Close poll and the plus's
 * rows all answer from it, so they can't disagree.
 *
 * As today's module gate (`use-chapter-module-gate.ts`, behind the fence):
 * a read that failed while the connection was down says "offline", not
 * "error", and is read again once the connection comes back, which the
 * query's own reconnect refetch misses when only the API was unreachable
 * (#2267).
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
  const enabled = (chapter.data as ChapterRead | undefined)?.enabled_modules;
  const known = chapter.data !== undefined;
  const { isError, refetch } = chapter;

  // Back from an outage with nothing read: read it again.
  const wasOffline = useRef(isOffline);
  useEffect(() => {
    const cameBack = wasOffline.current && !isOffline;
    wasOffline.current = isOffline;
    if (cameBack && !known && isError) void refetch();
  }, [isOffline, known, isError, refetch]);

  const status: PlusMenuModuleStatus = known
    ? "ready"
    : chapter.fetchStatus === "paused" || (isError && isOffline)
      ? "offline"
      : isError
        ? "error"
        : "loading";
  return {
    status,
    isEnabled: (moduleKey) => isModuleEnabled(enabled, moduleKey),
    pollsGate: pollsGateOf({
      pollsEnabled: known ? isModuleEnabled(enabled, "polls") : undefined,
      fetchStatus: chapter.fetchStatus,
    }),
    retry: () => void refetch(),
  };
}

/**
 * Why a paid write (an event, a task, a change to one) can't be made right
 * now, or `null`: the chapter's subscription doesn't allow it (#841), or the
 * connection is down. `loading` while the chapter is still being read, so a
 * press on a lapsed chapter is held rather than refused late, as today's
 * `useSubscriptionGate` holds it. One gate for the whole new tree is #6805.
 */
export function usePaidWriteHold(): { hold: string | null; loading: boolean } {
  const chapter = useCurrentChapter();
  const { isOffline } = useNetwork();
  const data = chapter.data as ChapterRead | undefined;
  const status = data?.subscription_status;
  const subscription = isSubscriptionStatus(status)
    ? subscriptionWriteState({
        status,
        pastDueSince: data?.past_due_since ?? null,
      })
    : null;
  return {
    hold:
      subscription && !subscription.allowed
        ? subscription.reason
        : isOffline
          ? CHAT_CARD_WORDS.offline
          : null,
    loading: chapter.isPending && chapter.fetchStatus !== "idle",
  };
}
