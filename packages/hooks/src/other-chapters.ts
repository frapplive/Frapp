"use client";

import { useCallback, useMemo } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { statusOf, throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import { refreshHoldIfRefused } from "@repo/chat-core/chat-client";
import {
  writeDraftToOutside,
  type OutsidePerson,
} from "@repo/chat-core/first-message";
import {
  BETWEEN_WORDS,
  SHARED_CONVERSATIONS_KEY,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { failureLine, sentRefusalOf } from "./error-copy";
import { optionMatchesSearch } from "./fuzzy-match";
import { markChannelBack } from "./gone-record";
import { searchAtPace } from "./search-pace";
import {
  invalidateSharedConversations,
  putDirectConversation,
} from "./shared-conversations-cache";
import { useDebouncedValue } from "./use-debounced-value";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * Who someone can write to at other chapters, and starting it
 * (`spec/behavior/chat/between-chapters.md`): the reads and writes. What each
 * screen says of them is `other-chapters-view`. None of it is kept on the
 * device, which can be used from another chapter next.
 */

export type { OutsidePerson };
export type OutsideTenant = components["schemas"]["OutsideTenantDto"];
export type OtherChapters = components["schemas"]["OtherChaptersDto"];
export type OtherChapter = components["schemas"]["OtherChapterDto"];
export type OutsidePersonCard = components["schemas"]["OutsidePersonCardDto"];

/** Over every read here, for what changes who can be found. */
export const OTHER_CHAPTERS_KEY = ["other-chapters"] as const;

const otherChaptersKeys = {
  list: (from: string | null) => [...OTHER_CHAPTERS_KEY, from, "list"] as const,
  chapter: (from: string | null, chapterId: string | null) =>
    [...OTHER_CHAPTERS_KEY, from, "chapter", chapterId] as const,
  people: (from: string | null, query: string) =>
    [...OTHER_CHAPTERS_KEY, from, "people", query] as const,
  person: (from: string | null, of: OutsidePersonOf | null) =>
    [
      ...OTHER_CHAPTERS_KEY,
      from,
      "person",
      of?.chapterId ?? null,
      of?.userId ?? null,
    ] as const,
};

/** Someone, for one chapter: they can be an officer in two. */
export type OutsidePersonOf = { userId: string; chapterId: string };

/** What tells one row of people from another. */
export const outsidePersonKey = ({
  user_id,
  chapter,
}: {
  user_id: string | null;
  chapter: { id: string | null };
}) => `${user_id}:${chapter.id}`;

/** Officers rarely change, and a refusal says so when they have. */
const CHAPTERS_STALE_MS = 5 * 60_000;

/** The other chapters that have someone to write to. */
export function useOtherChapters({ enabled = true } = {}) {
  const client = useFrappClient();
  const from = useActiveChapterId();
  return useQuery({
    queryKey: otherChaptersKeys.list(from),
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/other-chapters", { signal });
      throwUnlessOk(result);
      return result.data!;
    },
    staleTime: CHAPTERS_STALE_MS,
    enabled: enabled && !!from,
  });
}

/** One of them, with its officers. */
export function useOtherChapter(chapterId: string | null) {
  const client = useFrappClient();
  const from = useActiveChapterId();
  return useQuery({
    queryKey: otherChaptersKeys.chapter(from, chapterId),
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/other-chapters/{chapterId}", {
        signal,
        params: { path: { chapterId: chapterId! } },
      });
      throwUnlessOk(result);
      return result.data!;
    },
    staleTime: CHAPTERS_STALE_MS,
    enabled: !!from && !!chapterId,
  });
}

const TYPING_SETTLES_MS = 200;
/** The API answers nobody for less. */
const SHORTEST_NAME = 2;

const NOBODY: readonly OutsidePerson[] = [];

/**
 * Officers at other chapters by name or by what they do. While the next letter
 * is asked for, whoever of the last answer still matches stays, so the rows
 * don't blink and nobody is offered for a name that isn't theirs.
 */
export function useOutsidePeople(typed: string, { enabled = true } = {}) {
  const client = useFrappClient();
  const from = useActiveChapterId();
  const now = typed.trim();
  const settled = useDebouncedValue(now, TYPING_SETTLES_MS);
  const wanted = enabled && !!from && now.length >= SHORTEST_NAME;
  const read = useQuery({
    queryKey: otherChaptersKeys.people(from, settled),
    queryFn: async ({ signal }) => {
      const { data } = await searchAtPace(client, signal, () =>
        client.GET("/v1/other-chapters/people", {
          signal,
          params: { query: { q: settled } },
        }),
      );
      return data!.people;
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    enabled: wanted && settled.length >= SHORTEST_NAME,
    // Offline it fails and says so, rather than waiting without a word.
    networkMode: "always",
    refetchOnReconnect: true,
  });
  const older = now !== settled || read.isPlaceholderData;
  const answer = (wanted && read.data) || NOBODY;
  const people = useMemo(
    () =>
      older
        ? answer.filter(({ name, title }) =>
            optionMatchesSearch(
              { label: name, detail: title ?? undefined },
              now,
            ),
          )
        : answer,
    [older, answer, now],
  );
  return {
    people,
    /** Whether anyone was asked for at all. */
    asked: wanted,
    /** The answer to what is typed now isn't in yet. */
    coming:
      wanted &&
      (now !== settled ||
        read.isPending ||
        (read.isPlaceholderData && !read.isError)),
    failed: wanted && read.isError,
    error: read.error,
    retry: () => void read.refetch(),
    retrying: read.isFetching,
  };
}

/** One person's card. No read without someone to read. */
export function useOutsidePerson(of: OutsidePersonOf | null) {
  const client = useFrappClient();
  const from = useActiveChapterId();
  return useQuery({
    queryKey: otherChaptersKeys.person(from, of),
    queryFn: async ({ signal }) => {
      const result = await client.GET(
        "/v1/other-chapters/{chapterId}/people/{userId}",
        { signal, params: { path: of! } },
      );
      throwUnlessOk(result);
      return result.data!;
    },
    staleTime: 60_000,
    enabled: !!from && of !== null,
  });
}

/**
 * Starts a conversation with someone at another chapter, or brings back the one
 * there is: a pair has one, so asking twice makes no second. It is in the list
 * before this answers, so it can be opened at once.
 */
export function useStartDirect() {
  const client = useFrappClient();
  const from = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["shared-conversations", "start"],
    mutationFn: async (body: components["schemas"]["StartSharedDirectDto"]) => {
      const result = await client.POST("/v1/shared-conversations", { body });
      throwUnlessOk(result);
      if (!result.data) throw new Error("No conversation came back");
      return result.data;
    },
    onSuccess: async (row) => {
      markChannelBack(row.id);
      // A read already out would put back the list without it.
      await queryClient.cancelQueries({
        queryKey: SHARED_CONVERSATIONS_KEY,
        exact: true,
      });
      putDirectConversation(queryClient, row);
      void invalidateSharedConversations(queryClient);
      // Their card opens it from now on.
      void queryClient.invalidateQueries({
        queryKey: [...OTHER_CHAPTERS_KEY, from, "person"],
      });
    },
    onError: (error) => {
      refreshHoldIfRefused(queryClient, error);
      if (statusOf(error) === 404) {
        void queryClient.invalidateQueries({ queryKey: OTHER_CHAPTERS_KEY });
      }
    },
  });
}

/**
 * Why something about someone at another chapter didn't work: the API's own
 * sentence, that they can't be found, or `what` and the reason.
 */
export function outsideProblem(
  error: unknown,
  what: string = BETWEEN_WORDS.startFailed,
): string {
  return (
    sentRefusalOf(error, "chat.shared_") ??
    (statusOf(error) === 404
      ? SHARED_NOT_FOUND_REFUSAL
      : failureLine(error, what))
  );
}

/**
 * Message, on someone's card: the conversation there is, or New message with
 * them in To.
 */
export function useWriteToOutside(
  draftOwner: string | null,
  {
    openConversation,
    openNewMessage,
  }: {
    openConversation: (channelId: string) => void;
    openNewMessage: () => void;
  },
): (card: OutsidePersonCard) => void {
  const from = useActiveChapterId();
  return useCallback(
    ({ user_id, name, avatar_url, title, chapter, channel_id: channelId }) => {
      if (channelId) return openConversation(channelId);
      const person = { user_id, name, avatar_url, title, chapter };
      writeDraftToOutside(draftOwner, from, person);
      openNewMessage();
    },
    [draftOwner, from, openConversation, openNewMessage],
  );
}
