import { useEffect, useRef } from "react";
import {
  CHAT_CARD_WORDS,
  SUBSCRIPTION_HOLD_WORDS,
  isModuleEnabled,
  isSubscriptionStatus,
  subscriptionWriteState,
} from "@repo/validation";
import { useCurrentChapter } from "./use-chapters";

/**
 * The member's read of their chapter (`useCurrentChapter`), as the gates
 * below need it. Passed in rather than read here, so web's and the phone's
 * wrappers each read it (and a spec's stand-in for it) the one way they
 * already do, with their own connection state beside it.
 */
export type ChapterGateRead = {
  data: unknown;
  isError: boolean;
  isPending: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  refetch: () => unknown;
};

type ChapterFields = {
  enabled_modules?: Record<string, boolean>;
  subscription_status?: unknown;
  past_due_since?: string | null;
};

/** Where the read of which modules are on stands. */
export type ChapterModulesStatus = "ready" | "offline" | "error" | "loading";

/**
 * Which of the chapter's modules are on, from the member's view of the
 * chapter (`GET /v1/chapters/current`, which every member can read), and
 * where that read stands: a poll card's vote, Close poll and the plus's
 * rows all answer from it, so they can't disagree. One rule for web's new
 * chat and the phone's (`chapter-modules.ts` in each), each passing its own
 * connection state.
 *
 * As today's module gate (`use-chapter-module-gate.ts`, behind the fence):
 * a read that failed while the connection was down says "offline", not
 * "error", and is read again once the connection comes back, which the
 * query's own reconnect refetch misses when only the API was unreachable
 * (#2267).
 */
export function useChapterModulesRead(
  chapter: ChapterGateRead,
  isOffline: boolean,
): {
  status: ChapterModulesStatus;
  isEnabled: (moduleKey: string) => boolean;
  /** Whether Polls is on; `undefined` until the chapter is read. */
  pollsEnabled: boolean | undefined;
  retry: () => void;
} {
  const enabled = (chapter.data as ChapterFields | undefined)?.enabled_modules;
  const known = chapter.data !== undefined;
  const { isError, refetch } = chapter;

  // Back from an outage with nothing read: read it again.
  const wasOffline = useRef(isOffline);
  useEffect(() => {
    const cameBack = wasOffline.current && !isOffline;
    wasOffline.current = isOffline;
    if (cameBack && !known && isError) void refetch();
  }, [isOffline, known, isError, refetch]);

  return {
    status: known
      ? "ready"
      : chapter.fetchStatus === "paused" || (isError && isOffline)
        ? "offline"
        : isError
          ? "error"
          : "loading",
    isEnabled: (moduleKey) => isModuleEnabled(enabled, moduleKey),
    pollsEnabled: known ? isModuleEnabled(enabled, "polls") : undefined,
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
export function paidWriteHold(
  chapter: Pick<ChapterGateRead, "data" | "isPending" | "fetchStatus">,
  isOffline: boolean,
): { hold: string | null; loading: boolean } {
  const data = chapter.data as ChapterFields | undefined;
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
        ? SUBSCRIPTION_HOLD_WORDS[subscription.code]
        : isOffline
          ? CHAT_CARD_WORDS.offline
          : null,
    loading: chapter.isPending && chapter.fetchStatus !== "idle",
  };
}

/**
 * Whether the chapter keeps minutes in Frapp, once the chapter has been read
 * (`spec/behavior/meetings.md`). False while it loads, and false while the
 * chapter has `meetings` switched off: then no minutes row, screen or entry
 * is drawn anywhere, on web or the phone. Reads the member's view of the
 * chapter, which every member can read, never the officers' config (#1982).
 */
export function useMeetingsOn(): boolean {
  const chapter = useCurrentChapter().data;
  return !!chapter && isModuleEnabled(chapter.enabled_modules, "meetings");
}

/** Whether the chapter has its documents on, read as {@link useMeetingsOn} is. */
export function useDocumentsOn(): boolean {
  const chapter = useCurrentChapter().data;
  return !!chapter && isModuleEnabled(chapter.enabled_modules, "documents");
}
