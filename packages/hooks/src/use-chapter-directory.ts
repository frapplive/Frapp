"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useFrappClient } from "./use-frapp-client";

/** A row from `GET /v1/chapter-directory/search` (Chunk 02 endpoint). */
export interface ChapterDirectoryResult {
  id: string;
  org_letters: string;
  org_name: string;
  archetype: string;
  chapter_designation: string | null;
  university: string;
  university_short: string;
  founded_year: number | null;
  /**
   * One accent seed, not a pair — `accent-engine.md` §1. The `dark` half went
   * with #1225; nothing had read it since #1224 removed `branding.colors.dark`.
   * Still optional: the column is unconstrained jsonb and defaults to `{}`.
   */
  default_colors: { accent?: string } | null;
  website: string | null;
  /**
   * Whether a chapter on Frapp already links this row (#6562): Find your
   * chapter marks it "already on Frapp" and leads to joining, so nobody
   * founds a second copy. False for one the caller started in the last day
   * and is alone in, which picking the row opens again (#8873). Optional for
   * an API that predates it.
   */
  on_frapp?: boolean;
}

/** Every directory read's key starts with this: invalidate it when a row's state changed. */
export const CHAPTER_DIRECTORY_KEY = ["chapter-directory"] as const;

/** Minimum query length before we hit the directory endpoint. */
export const DIRECTORY_MIN_QUERY_LENGTH = 2;

export function useChapterDirectorySearch(
  query: string,
  options?: { university?: string; enabled?: boolean },
) {
  const client = useFrappClient();
  const q = query.trim();
  const university = options?.university?.trim() || undefined;
  const enabled =
    (options?.enabled ?? true) && q.length >= DIRECTORY_MIN_QUERY_LENGTH;

  // Whether the answer TanStack would keep came from a stretch of searching
  // that never switched off. TanStack keeps the last query that had data
  // across a disabled stretch, so without this "sigma", then "s" (off), then
  // "kappa" would show sigma's rows for kappa and skip the first-answer
  // state. Cleared when the search switches off, set again once a real answer
  // lands.
  const keepable = useRef(false);

  const result = useQuery({
    queryKey: [...CHAPTER_DIRECTORY_KEY, "search", q, university ?? null],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chapter-directory/search", {
        signal,
        params: { query: { q, ...(university ? { university } : {}) } },
      });
      if (error) throw error;
      return (data ?? []) as ChapterDirectoryResult[];
    },
    enabled,
    staleTime: 60_000,
    // Typing more keeps the last answer on screen until the next arrives
    // (#3436): every keystroke is a new key, and without this the results
    // fell back to a loading state and back, moving everything under them.
    // `isPlaceholderData` says the rows are an earlier query's. Only an
    // answer asked while the search stayed on is kept: never while the
    // search is off (too short a query), and never one from before it
    // switched off, so a caller never reads an old answer for a query it
    // didn't ask, and a fresh search starts from its first-answer state.
    placeholderData: (previous) =>
      enabled && keepable.current ? previous : undefined,
  });

  const answered = result.isSuccess && !result.isPlaceholderData;
  useEffect(() => {
    if (!enabled) keepable.current = false;
    else if (answered) keepable.current = true;
  }, [enabled, answered]);

  return result;
}
