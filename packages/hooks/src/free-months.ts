"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk/types";
import { formatDay } from "@repo/formatting";
import { FREE_MONTHS_EACH } from "@repo/validation";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";

/**
 * Bringing a chapter in (#8877): the link a chapter shares, who came by it,
 * and the free months it was given. A section of Plan and billing on both
 * apps. When a chapter counts as up and running is private, so no screen
 * says it.
 */
export type FreeMonths = components["schemas"]["FreeMonthsDto"];

export const FREE_MONTHS_WORDS = {
  title: "Bring in a chapter",
  offer: `You both get ${FREE_MONTHS_EACH} free months`,
  copyLink: "Copy link",
  share: "Share link",
  shareFailed: "Couldn't share the link",
  loading: "Loading free months",
  loadFailed: "Free months didn't load",
  starting: "Getting started",
  up: "Up and running",
  months: (count: number) => `+${count} months`,
  broughtYou: (name: string) => `${name} brought you in`,
  aChapter: "A chapter",
  activeThrough: (day: string) => `Active through ${day}`,
} as const;

export function freeMonthsQuery(client: FrappClient, chapterId: string | null) {
  return queryOptions({
    queryKey: ["billing", "free-months", chapterId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/billing/free-months", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
  });
}

/** `enabled` is false for a council, which has no free months to earn. */
export function useFreeMonths(enabled: boolean) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({ ...freeMonthsQuery(client, chapterId), enabled });
}

export type FreeMonthsRow = {
  key: string;
  title: string;
  meta?: string;
  value: string;
};

/**
 * One row a chapter: those brought in, the newest first, then the one that
 * brought this chapter in. Months whose other chapter is gone keep a row.
 */
export function freeMonthsRows(
  { brought, credits }: FreeMonths,
  now: Date = new Date(),
): FreeMonthsRow[] {
  const through = (day: string | null | undefined) => {
    const said = formatDay(day, now);
    return said ? FREE_MONTHS_WORDS.activeThrough(said) : undefined;
  };
  const listed = new Set<string>();
  const rows = brought.map((chapter): FreeMonthsRow => {
    const credit = credits.find(
      (one) =>
        one.reason === "brought" && one.other_chapter_id === chapter.chapter_id,
    );
    if (credit) listed.add(credit.id);
    return {
      key: chapter.chapter_id,
      title: chapter.name,
      meta: through(credit?.active_through),
      value: credit
        ? FREE_MONTHS_WORDS.months(credit.months)
        : chapter.up_and_running
          ? FREE_MONTHS_WORDS.up
          : FREE_MONTHS_WORDS.starting,
    };
  });
  return [
    ...rows,
    ...credits
      .filter((credit) => !listed.has(credit.id))
      .map((credit) => {
        const name = credit.chapter ?? FREE_MONTHS_WORDS.aChapter;
        return {
          key: credit.id,
          title:
            credit.reason === "was_brought"
              ? FREE_MONTHS_WORDS.broughtYou(name)
              : name,
          meta: through(credit.active_through),
          value: FREE_MONTHS_WORDS.months(credit.months),
        };
      }),
  ];
}
