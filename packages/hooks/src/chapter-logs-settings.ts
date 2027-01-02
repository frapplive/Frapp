"use client";

import { useMemo } from "react";
import {
  CHAPTER_LOGS_COPY,
  CHAPTER_LOGS_PERMISSIONS,
  CHAPTER_LOGS_TITLE,
  canAll,
} from "@repo/validation";
import {
  CHAPTER_LOG_ANY,
  CHAPTER_LOG_NO_FILTERS,
  chapterLogFilterRows,
  chapterLogRow,
  groupChapterLogRows,
  useChapterLogs,
  type ChapterLogFilters,
  type ChapterLogRow,
} from "./chapter-logs";
import type { FilterRow } from "./filter-rows";
import { useKeptView } from "./kept-view";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Logs (3F10, #7452; R15Settings): the chapter's record
 * of officer changes, newest first, grouped by day, filtered the one way a
 * list filters: the Filter button with Kind, Person and When,
 * and the filters that are on as chips under it. Web's page and the phone's
 * screen both draw this model; the rows and their reading are today's
 * (`chapter-logs.ts`, which web's Logs tab and the phone's Logs screen
 * share). `spec/behavior/settings/README.md` § Audit Rules.
 *
 * Who reads it is the route's: `GET /v1/audit-log` takes
 * `chapter-config:view` and `members:view` (`CHAPTER_LOGS_PERMISSIONS`).
 * Logs is read-only, so offline changes nothing but the read.
 */
export const CHAPTER_LOGS_WORDS = {
  title: CHAPTER_LOGS_TITLE,
  ...CHAPTER_LOGS_COPY,
  loading: "Loading the logs",
  cantOpen: "Your role can't read the chapter's logs.",
} as const;

/** Who reads the Logs: the route's two permissions. */
export function chapterLogsAccess(
  permissions: readonly string[] | null | undefined,
): { reads: boolean } {
  return { reads: canAll(CHAPTER_LOGS_PERMISSIONS, permissions ?? []) };
}

/**
 * The three filters as `FilterRow`s, which both apps' Filter button and
 * chips draw: Kind, Person, When, each with its "any" first.
 */
export function chapterLogsFilterRows(
  people: readonly { user_id: string; display_name: string }[],
  filters: ChapterLogFilters,
  set: (next: ChapterLogFilters) => void,
): FilterRow[] {
  return chapterLogFilterRows(people).map((row) => ({
    key: row.key,
    label: row.label,
    options: row.options,
    value: filters[row.key],
    anyValue: CHAPTER_LOG_ANY,
    onChange: (value: string) => set({ ...filters, [row.key]: value }),
  }));
}

/** How many of the filters are on. */
export function chapterLogsFiltersOn(filters: ChapterLogFilters): number {
  return Object.values(filters).filter((value) => value !== CHAPTER_LOG_ANY)
    .length;
}

/** Where the page's read stands. */
type ChapterLogsStatus = "loading" | "error" | "empty" | "ready";

export function useChapterLogsSettings() {
  const granted = useMyPermissions().data?.permissions;
  const access = chapterLogsAccess(granted as readonly string[] | undefined);
  // Kept for coming back from what a line opened, which takes the page's place.
  const [filters, setFilters] = useKeptView<ChapterLogFilters>(
    "logs:filters",
    CHAPTER_LOG_NO_FILTERS,
  );
  const logs = useChapterLogs(filters, { enabled: access.reads });
  const roster = useChapterRoster({ enabled: access.reads });
  const { nameFor } = useMemberDisplayNames();

  const filterRows = useMemo(
    () => chapterLogsFilterRows(roster.data ?? [], filters, setFilters),
    [roster.data, filters, setFilters],
  );
  const groups: { day: string; rows: ChapterLogRow[] }[] = useMemo(() => {
    const entries = logs.data?.pages.flat() ?? [];
    return groupChapterLogRows(
      entries.map((entry) => chapterLogRow(entry, nameFor)),
    );
  }, [logs.data, nameFor]);
  const on = chapterLogsFiltersOn(filters);

  const status: ChapterLogsStatus =
    logs.data === undefined
      ? logs.isError
        ? "error"
        : "loading"
      : groups.length === 0
        ? "empty"
        : "ready";

  return {
    access,
    status,
    groups,
    filterRows,
    filtersOn: on,
    clearFilters: () => setFilters(CHAPTER_LOG_NO_FILTERS),
    emptyLine:
      on > 0 ? CHAPTER_LOGS_WORDS.filteredEmpty : CHAPTER_LOGS_WORDS.empty,
    error: logs.error,
    retrying: logs.isRefetching,
    retry: () => void logs.refetch(),
    hasMore: logs.hasNextPage === true,
    loadingMore: logs.isFetchingNextPage,
    more: () => void logs.fetchNextPage(),
  };
}
