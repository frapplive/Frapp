"use client";

import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { HomeHeights } from "@repo/hooks/home-places";
import {
  KEPT_HOME_PART,
  KEPT_LAST_MEETING_PART,
  KEPT_OPEN_PART,
} from "@repo/hooks/kept-shell";
import { signingOutHere } from "@/lib/auth/session";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { clearKeptChatBackgrounds } from "@/lib/chat/kept-chat-backgrounds";
import { wipeFirstChunkCache } from "@/lib/chat/first-chunk-wipe";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { writeShellRow } from "./shell-cache";
import { closeShellCache, reopenShellCache } from "./shell-cache-clear";

/**
 * The gate's two hands on what this browser keeps (#8691).
 *
 * `keepOpen` records whether the gate opened the app for this member and
 * chapter, which is what lets the next visit draw from the kept copy.
 * `forget` deletes everything kept, chat's copy included, and drops from
 * memory what nothing on screen reads: for a member the check says has lost
 * the chapter. It also stops this tab keeping more, until the gate opens.
 */
export function useKeptCopy(): {
  keepOpen: (open: boolean) => void;
  forget: () => void;
} {
  const authUserId = useAuthUserId();
  const chapterId = useChapterStore((s) => s.activeChapterId);
  const queryClient = useQueryClient();
  return useMemo(
    () => ({
      keepOpen: (open) => {
        if (!authUserId || !chapterId) return;
        // Not while this tab is signing itself out: the check can still
        // answer during that round trip, and the store was closed for it.
        if (open && !signingOutHere()) reopenShellCache();
        writeShellRow({ authUserId, chapterId }, KEPT_OPEN_PART, open);
      },
      forget: () => {
        closeShellCache();
        clearKeptChatBackgrounds();
        void wipeFirstChunkCache();
        queryClient.removeQueries({ type: "inactive" });
      },
    }),
    [authUserId, chapterId, queryClient],
  );
}

/** Keeps a height for the next visit, under its own row. */
function useKeepRow<T>(
  part: typeof KEPT_HOME_PART | typeof KEPT_LAST_MEETING_PART,
): (value: T) => void {
  const authUserId = useAuthUserId();
  const chapterId = useChapterStore((s) => s.activeChapterId);
  return useCallback(
    (value) => {
      if (!authUserId || !chapterId) return;
      writeShellRow({ authUserId, chapterId }, part, value);
    },
    [authUserId, chapterId, part],
  );
}

/** Keeps how tall the sections over the channels were, for the next visit. */
export const useKeepHomeHeights = () => useKeepRow<HomeHeights>(KEPT_HOME_PART);

/** Keeps how tall Resources' last meeting was, for the next visit. */
export const useKeepLastMeeting = () =>
  useKeepRow<number>(KEPT_LAST_MEETING_PART);
