"use client";

import { useQueries } from "@tanstack/react-query";
import { houseKey, type House } from "./use-house";
import { useFrappClient } from "./use-frapp-client";

/**
 * "Your chapters" at sign-in (Cutover 4.6, #6564; `N-PhoneStates` "Two
 * chapters"): each of the member's chapters drawn as its own house on one
 * street, with its member count and its unread count. The two reads are the
 * ones the app already makes for the chapter it has open (`GET /v1/house`,
 * `GET /v1/channels/unread`), asked once per chapter by naming the chapter
 * on the request (`x-chapter-id`), before any of them is open. The house
 * shares `useHouse`'s cache entry, so the chapter that opens next has it.
 */
export type ChapterOnStreet = {
  /** The chapter's house, or undefined until read (or when refused). */
  house: House | undefined;
  /** Members drawn in the house; null until read. */
  members: number | null;
  /** Unread messages across its channels; null until read. */
  unread: number | null;
};

const unreadKey = (chapterId: string) =>
  ["channels", "unread", "street", chapterId] as const;

export function useChapterStreet(
  chapterIds: readonly string[],
  options?: { enabled?: boolean },
): Record<string, ChapterOnStreet> {
  const client = useFrappClient();
  const enabled = options?.enabled ?? true;
  const headers = (chapterId: string) => ({ "x-chapter-id": chapterId });
  const houses = useQueries({
    queries: chapterIds.map((chapterId) => ({
      queryKey: houseKey(chapterId),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { data, error } = await client.GET("/v1/house", {
          signal,
          headers: headers(chapterId),
        });
        if (error) throw error;
        return data;
      },
      staleTime: 60_000,
      retry: false,
      enabled,
    })),
  });
  const unread = useQueries({
    queries: chapterIds.map((chapterId) => ({
      queryKey: unreadKey(chapterId),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { data, error } = await client.GET("/v1/channels/unread", {
          signal,
          headers: headers(chapterId),
        });
        if (error) throw error;
        return data ?? [];
      },
      staleTime: 15_000,
      retry: false,
      enabled,
    })),
  });
  const street: Record<string, ChapterOnStreet> = {};
  chapterIds.forEach((chapterId, index) => {
    const house = houses[index]?.data as House | undefined;
    const counts = unread[index]?.data as
      | readonly { unread_count?: number }[]
      | undefined;
    street[chapterId] = {
      house,
      members: house ? house.members.length : null,
      unread: counts
        ? counts.reduce((sum, row) => sum + (row.unread_count ?? 0), 0)
        : null,
    };
  });
  return street;
}

/**
 * Which house the street outlines first: the chapter this device last had
 * open when it is still one of the member's, else the first.
 */
export function firstOnStreet(
  chapterIds: readonly string[],
  lastUsed: string | null | undefined,
): string | null {
  if (lastUsed && chapterIds.includes(lastUsed)) return lastUsed;
  return chapterIds[0] ?? null;
}
