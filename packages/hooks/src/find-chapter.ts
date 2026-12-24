"use client";

/**
 * Finding a chapter's own rules (#8311), the same on web and the phone: what
 * the directory's answer reads as, and what is counted of it. The steps
 * themselves are `./use-find-flow`.
 *
 * A subpath export (`@repo/hooks/find-chapter`), like `./founding`, so a
 * screen and its spec read the same rules.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { StartFindWay, StartFunnelStep, StartWay } from "@repo/validation";
import type { ChapterDirectoryResult } from "./use-chapter-directory";
import {
  useStartStepFailed,
  useStartStepReached,
  type RecordStartStep,
} from "./use-start-funnel";

/**
 * What the results draw for what is typed.
 *
 * - `off`: too little typed to ask.
 * - `first`: no answer to show yet (the skeleton).
 * - `failed`: the directory didn't answer; the screen offers to ask again.
 * - `nothing` and `rows`: the directory's answer. `behind` says it answers
 *   an earlier query, not what is typed now: rows stay as they are until the
 *   next answer lands, since a list that dims at every letter blinks, and an
 *   empty answer holds its place unseen,
 *   since "No chapter by that name." would be said of a name nobody asked.
 */
export type DirectoryAnswer =
  | { kind: "off" | "first" | "failed" }
  | { kind: "nothing"; behind: boolean }
  | { kind: "rows"; rows: ChapterDirectoryResult[]; behind: boolean };

/**
 * Reads the directory's answer for the results. `asked` is `typed` after
 * the search's wait (`useDebouncedValue`), and `search` is
 * `useChapterDirectorySearch(asked, { enabled: on })`, both held by the
 * screen for as long as it is mounted.
 *
 * An answer is `behind` while TanStack serves an earlier query's rows, and
 * also during the wait itself, when `asked` is still the last query. And a
 * search that starts again after it switched off (the field cleared, then
 * typed in) starts from `first` until `asked` has caught up once, so the
 * answer cached for the query before the gap never shows under the new one.
 */
export function useDirectoryAnswer({
  on,
  typed,
  asked,
  search,
}: {
  on: boolean;
  /** What is in the field, trimmed. */
  typed: string;
  asked: string;
  search: {
    isError: boolean;
    isPending: boolean;
    isPlaceholderData: boolean;
    data?: unknown;
  };
}): DirectoryAnswer {
  const level = on && asked.trim() === typed;
  const [caught, setCaught] = useState(level);
  if (!on && caught) setCaught(false);
  else if (level && !caught) setCaught(true);

  if (!on) return { kind: "off" };
  if (!caught && !level) return { kind: "first" };
  if (search.isError) return { kind: "failed" };
  if (search.isPending) return { kind: "first" };
  const rows = Array.isArray(search.data)
    ? (search.data as ChapterDirectoryResult[])
    : [];
  const behind = search.isPlaceholderData || !level;
  return rows.length === 0
    ? { kind: "nothing", behind }
    : { kind: "rows", rows, behind };
}

/**
 * Find your chapter's part of the start funnel (#8874). One page holds three
 * of its steps: choosing a way in, looking for the chapter, and typing in
 * one the directory doesn't list. Starting to search is the way in called
 * `start-chapter`; a page that comes back with a search already typed counts
 * only the search.
 */
export function useFindChapterFunnel({
  record,
  ready,
  searching,
  adding,
  hasChapter,
  chaptersError,
  searchError,
  offline,
  inFront = true,
}: {
  record: RecordStartStep;
  /** The page's reads are in, and it is staying. */
  ready: boolean;
  searching: boolean;
  /** Add your chapter is open. */
  adding: boolean;
  /** Undefined while the account's chapters aren't known. */
  hasChapter: boolean | undefined;
  /** Each read's error while it is failing, else null. */
  chaptersError: unknown;
  searchError: unknown;
  offline: boolean;
  /** On the phone, whether no screen is open over this one. */
  inFront?: boolean;
}): {
  /** A way in other than searching was taken. */
  goBy: (way: Exclude<StartWay, "start-chapter">) => void;
  /** A chapter was picked from the directory, or Add your chapter opened. */
  found: (how: StartFindWay) => void;
  /** The chapter picked is already on Frapp. */
  foundOnFrapp: () => void;
  /** Add your chapter's form was finished. */
  described: () => void;
} {
  const at: StartFunnelStep | null = adding
    ? "describe-chapter"
    : !ready
      ? null
      : searching
        ? "find-chapter"
        : "choose-way-in";
  const before = useRef<StartFunnelStep | null>(null);
  useEffect(() => {
    if (before.current === "choose-way-in" && at === "find-chapter") {
      record({
        step: "choose-way-in",
        outcome: "finished",
        way: "start-chapter",
        has_chapter: hasChapter,
      });
    }
    before.current = at;
  }, [at, hasChapter, record]);
  useStartStepReached(
    record,
    at ? { step: at, has_chapter: hasChapter } : null,
    inFront,
  );
  useStartStepFailed(record, "choose-way-in", chaptersError, offline);
  useStartStepFailed(record, "find-chapter", searchError, offline);
  const goBy = useCallback(
    (way: StartWay) =>
      void record({
        step: "choose-way-in",
        outcome: "finished",
        way,
        has_chapter: hasChapter,
      }),
    [hasChapter, record],
  );
  const found = useCallback(
    (how: StartFindWay) =>
      void record({ step: "find-chapter", outcome: "finished", how }),
    [record],
  );
  const foundOnFrapp = useCallback(
    () =>
      void record({
        step: "find-chapter",
        outcome: "failed",
        reason: "already_on_frapp",
      }),
    [record],
  );
  const described = useCallback(
    () => void record({ step: "describe-chapter", outcome: "finished" }),
    [record],
  );
  return { goBy, found, foundOnFrapp, described };
}
