import { useEffect, useRef } from "react";
import {
  CHAT_CARD_WORDS,
  CHAT_ONLY_HOLD_WORD,
  isModuleEnabled,
} from "@repo/validation";
import { formatDay } from "@repo/formatting";
import { useConversationPeople } from "./conversation-people";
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
  name?: string;
  chat_only?: boolean;
  chat_only_since?: string | null;
  /** The day a chapter on its summer off is back. */
  chat_only_until?: string | null;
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
  // Between chapters no one chapter's switch decides, so a poll always is on.
  const between = useConversationPeople() !== null;
  const { isError, refetch } = chapter;

  // Back from an outage with nothing read: read it again.
  const wasOffline = useRef(isOffline);
  useEffect(() => {
    const cameBack = wasOffline.current && !isOffline;
    wasOffline.current = isOffline;
    if (cameBack && !known && isError) void refetch();
  }, [isOffline, known, isError, refetch]);

  return {
    status:
      known || between
        ? "ready"
        : chapter.fetchStatus === "paused" || (isError && isOffline)
          ? "offline"
          : isError
            ? "error"
            : "loading",
    isEnabled: (moduleKey) =>
      (between && moduleKey === "polls") || isModuleEnabled(enabled, moduleKey),
    pollsEnabled:
      between || (known ? isModuleEnabled(enabled, "polls") : undefined),
    retry: () => void refetch(),
  };
}

/** Whether something outside chat can be changed right now. */
export interface PaidWriteHold {
  /** Why not, as the hover word on the control, or `null`. */
  hold: string | null;
  /** The chapter is still being read, so a press waits. */
  loading: boolean;
  /**
   * The chapter isn't paying, so everything outside chat is read only
   * (#8877): a page takes its "New event" away rather than hold it.
   */
  chatOnly: boolean;
}

/**
 * Why a change outside chat (an event, a task, a file) can't be made right
 * now: the chapter is chat only, or the connection is down. The API says
 * which chapters are (`chat_only`), and refuses the write either way; a copy
 * read before it said so holds nothing.
 */
export function paidWriteHold(
  chapter: Pick<ChapterGateRead, "data" | "isPending" | "fetchStatus">,
  isOffline: boolean,
): PaidWriteHold {
  const chatOnly = isChatOnlyChapter(chapter.data);
  return {
    hold: chatOnly
      ? CHAT_ONLY_HOLD_WORD
      : isOffline
        ? CHAT_CARD_WORDS.offline
        : null,
    loading: chapter.isPending && chapter.fetchStatus !== "idle",
    chatOnly,
  };
}

function isChatOnlyChapter(data: unknown): boolean {
  return (data as ChapterFields | undefined)?.chat_only === true;
}

/** Whether the open chapter is chat only, for a page's own "New" things. */
export function useChatOnly(): boolean {
  return isChatOnlyChapter(useCurrentChapter().data);
}

/**
 * The row at the top of every page a chat only chapter can read and not
 * change: "Read only", "Northfield's plan ended October 31", or "Summer off,
 * back August 1". `null` for every other chapter, so the page draws nothing.
 */
export function useReadOnlyNotice(): { title: string; meta: string } | null {
  const chapter = useCurrentChapter().data as ChapterFields | undefined;
  if (!isChatOnlyChapter(chapter)) return null;
  const back = formatDay(chapter?.chat_only_until);
  if (back) {
    return { title: CHAT_ONLY_HOLD_WORD, meta: `Summer off, back ${back}` };
  }
  const name = chapter?.name ?? "Your chapter";
  const day = formatDay(chapter?.chat_only_since);
  return {
    title: CHAT_ONLY_HOLD_WORD,
    meta: day ? `${name}'s plan ended ${day}` : `${name} has no plan`,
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
