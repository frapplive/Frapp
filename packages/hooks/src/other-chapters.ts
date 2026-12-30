"use client";

import { useCallback, useMemo } from "react";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { codeOf, statusOf, throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import { refreshHoldIfRefused } from "@repo/chat-core/chat-client";
import {
  draftKeyOf,
  outsidePersonKey,
  writeDraftToOutside,
  type DraftPerson,
  type OutsidePerson,
} from "@repo/chat-core/first-message";
import {
  BETWEEN_WORDS,
  NEW_MESSAGE_WORDS,
  NEW_SHARED_GROUP_REFUSED,
  SHARED_ASK_FIRST_CODE,
  SHARED_CONVERSATIONS_KEY,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { failureLine, sentRefusalOf } from "./error-copy";
import { normalizeWords, optionMatchesSearch } from "./fuzzy-match";
import { markChannelBack } from "./gone-record";
import { searchAtPace } from "./search-pace";
import { useSharedConversations } from "./shared-conversations";
import {
  invalidateSharedConversations,
  putDirectConversation,
  putGroupConversation,
  reachNow,
  type SharedDirect,
} from "./shared-conversations-cache";
import { useDebouncedValue } from "./use-debounced-value";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";

/**
 * Who someone can write to or ask at other chapters, and starting it
 * (`spec/behavior/chat/between-chapters.md`): the reads and writes. What each
 * screen says of them is `other-chapters-view`. None of it is kept on the
 * device, which can be used from another chapter next.
 */

export { outsidePersonKey, type OutsidePerson };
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
  groupPeople: (from: string | null) =>
    [...OTHER_CHAPTERS_KEY, from, "group-people"] as const,
};

/** Someone, for one chapter: they can be in two. */
export type OutsidePersonOf = { userId: string; chapterId: string };

/** Who can be found rarely changes, and a refusal says so when it has. */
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

/** One of them, with who can be written to there. */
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
export const SHORTEST_NAME = 2;

const NOBODY: readonly OutsidePerson[] = [];

/**
 * People at other chapters by name, and for an officer by what they do. While
 * the next letter is asked for, whoever of the last answer still matches stays,
 * so the rows don't blink and nobody is offered for a name that isn't theirs.
 */
export function useOutsidePeople(
  typed: string,
  {
    enabled = true,
    namesOnly = false,
  }: {
    enabled?: boolean;
    /** The API finds nobody by what they do for this member. */
    namesOnly?: boolean;
  } = {},
) {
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
              { label: name, detail: (!namesOnly && title) || undefined },
              now,
            ),
          )
        : answer,
    [older, answer, now, namesOnly],
  );
  return {
    people,
    /**
     * Everyone whose name starts with what is typed was asked for, so finding
     * nobody means that nobody matches. By name alone, two letters are a whole
     * name.
     */
    asked:
      wanted &&
      (!namesOnly ||
        normalizeWords(now).some((word) => word.length > SHORTEST_NAME)),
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

function outsidePersonQuery(
  client: FrappClient,
  from: string | null,
  of: OutsidePersonOf | null,
) {
  return queryOptions({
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
  });
}

/** One person's card. No read without someone to read. */
export function useOutsidePerson(of: OutsidePersonOf | null) {
  const client = useFrappClient();
  const from = useActiveChapterId();
  return useQuery({
    ...outsidePersonQuery(client, from, of),
    enabled: !!from && of !== null,
  });
}

function groupPeopleQuery(client: FrappClient, from: string | null) {
  return queryOptions({
    queryKey: otherChaptersKeys.groupPeople(from),
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/other-chapters/group-people", {
        signal,
      });
      throwUnlessOk(result);
      return result.data!.user_ids;
    },
    staleTime: CHAPTERS_STALE_MS,
  });
}

/**
 * Who of the member's own chapter can be in a group with people of others. It
 * tells who lets themselves be found, so it is read only while somebody of
 * another chapter is in To or about to be offered, never ahead.
 */
export function useGroupPeople({ enabled }: { enabled: boolean }) {
  const client = useFrappClient();
  const from = useActiveChapterId();
  return useQuery({
    ...groupPeopleQuery(client, from),
    enabled: enabled && !!from,
  });
}

/**
 * Who of these can't be in a group anymore, asked again: the API says that
 * someone can't, never who. Someone whose answer doesn't come isn't in it.
 */
export function useAskWhoCantGroup(): (
  to: readonly DraftPerson[],
) => Promise<ReadonlySet<string>> {
  const client = useFrappClient();
  const from = useActiveChapterId();
  const queryClient = useQueryClient();
  return useCallback(
    async (to) => {
      const now = { staleTime: 0, retry: false } as const;
      const own = to.some((person) => typeof person === "string")
        ? await queryClient
            .fetchQuery({ ...groupPeopleQuery(client, from), ...now })
            .catch(() => null)
        : null;
      const cant = await Promise.all(
        to.map(async (person) => {
          if (typeof person === "string") {
            return own !== null && !own.includes(person);
          }
          const of = { userId: person.user_id, chapterId: person.chapter.id };
          return queryClient
            .fetchQuery({ ...outsidePersonQuery(client, from, of), ...now })
            .then(
              (card) => !card.can_group,
              (error: unknown) => statusOf(error) === 404,
            );
        }),
      );
      return new Set(to.filter((_, at) => cant[at]).map(draftKeyOf));
    },
    [client, from, queryClient],
  );
}

/** Puts a row the API answered with in the list between chapters. */
async function putInList(
  queryClient: QueryClient,
  id: string,
  put: () => void,
): Promise<void> {
  markChannelBack(id);
  // A read already out would put back the list without it.
  await queryClient.cancelQueries({
    queryKey: SHARED_CONVERSATIONS_KEY,
    exact: true,
  });
  put();
  void invalidateSharedConversations(queryClient);
}

/**
 * Puts a conversation the API answered with in the list, before whoever asked
 * for it opens it.
 */
export function usePutDirect(): (row: SharedDirect) => Promise<void> {
  const from = useActiveChapterId();
  const queryClient = useQueryClient();
  return useCallback(
    async (row) => {
      await putInList(queryClient, row.id, () =>
        putDirectConversation(queryClient, row),
      );
      // Their card opens it from now on.
      void queryClient.invalidateQueries({
        queryKey: [...OTHER_CHAPTERS_KEY, from, "person"],
      });
    },
    [from, queryClient],
  );
}

/**
 * Starts a conversation with someone at another chapter, or brings back the one
 * there is: a pair has one, so asking twice makes no second. It is in the list
 * before this answers, so it can be opened at once. `accepted` says it answered
 * a request of theirs too.
 */
export function useStartDirect() {
  const client = useFrappClient();
  const from = useActiveChapterId();
  const queryClient = useQueryClient();
  const putDirect = usePutDirect();
  return useMutation({
    mutationKey: ["shared-conversations", "start"],
    mutationFn: async (body: components["schemas"]["StartSharedDirectDto"]) => {
      const result = await client.POST("/v1/shared-conversations", { body });
      throwUnlessOk(result);
      if (!result.data) throw new Error("No conversation came back");
      return result.data;
    },
    onSuccess: putDirect,
    onError: (error, { user_id: userId, chapter_id: chapterId }) => {
      refreshHoldIfRefused(queryClient, error);
      if (codeOf(error) === SHARED_ASK_FIRST_CODE) {
        queryClient.setQueryData<OutsidePersonCard>(
          otherChaptersKeys.person(from, { userId, chapterId }),
          (card) => card && { ...card, reach: "request", can_group: false },
        );
      } else if (statusOf(error) !== 404) return;
      void queryClient.invalidateQueries({ queryKey: OTHER_CHAPTERS_KEY });
    },
  });
}

/**
 * Starts a group with people of several chapters. The same people again are the
 * group the member started before, until somebody of another chapter has written
 * in it: `created` is false then, and it can have no texts left. It is in the
 * list before this answers, so it can be opened at once.
 */
export function useStartGroup() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["shared-conversations", "start-group"],
    mutationFn: async (body: components["schemas"]["StartSharedGroupDto"]) => {
      const result = await client.POST("/v1/shared-conversations/groups", {
        body,
      });
      throwUnlessOk(result);
      if (!result.data) throw new Error("No conversation came back");
      return result.data;
    },
    onSuccess: ({ conversation }) =>
      putInList(queryClient, conversation.id, () =>
        putGroupConversation(queryClient, conversation),
      ),
    onError: (error) => {
      refreshHoldIfRefused(queryClient, error);
      const status = statusOf(error);
      if (status === 404) {
        void queryClient.invalidateQueries({ queryKey: OTHER_CHAPTERS_KEY });
      } else if (status === undefined || status >= 500) {
        // It can have been made all the same: the list finds it.
        void invalidateSharedConversations(queryClient);
      }
    },
  });
}

/** Why a group couldn't be started. It never says who can't be in it. */
export const groupProblem = (error: unknown): string =>
  statusOf(error) === 404
    ? NEW_SHARED_GROUP_REFUSED
    : outsideProblem(error, NEW_MESSAGE_WORDS.startFailed);

/**
 * Why something about someone at another chapter didn't work: the API's own
 * sentence, that they can't be found, or `what` and the reason. The sentence
 * for someone who can only be asked is for an app that can't ask them.
 */
export function outsideProblem(
  error: unknown,
  what: string = BETWEEN_WORDS.startFailed,
): string {
  if (codeOf(error) === SHARED_ASK_FIRST_CODE) {
    return BETWEEN_WORDS.goesAsRequest;
  }
  return (
    sentRefusalOf(error, "chat.shared_") ??
    (statusOf(error) === 404
      ? SHARED_NOT_FOUND_REFUSAL
      : failureLine(error, what))
  );
}

/**
 * What pressing someone at another chapter does, wherever they are found: opens
 * the conversation or the request there is, or New message with them in To.
 * Someone already asked, whose request isn't in this list (it was sent from
 * another chapter, or is an old one), is only said to have been. Answers
 * whether New message is where they are now: nothing else was opened.
 */
export function useWriteToOutside(
  draftOwner: string | null,
  {
    openConversation,
    openRequest,
    openNewMessage,
    tell,
  }: {
    /**
     * Left out where they are picked for a message being written: they go in To,
     * and New message sends it to the conversation there is.
     */
    openConversation?: (channelId: string) => void;
    openRequest: (requestId: string) => void;
    /** They are in its To. */
    openNewMessage: () => void;
    /** Shows the sentence for someone who can't be written to. */
    tell: (line: string) => void;
  },
): (person: OutsidePerson | OutsidePersonCard) => boolean {
  const from = useActiveChapterId();
  const shared = useSharedConversations().data;
  return (person) => {
    const now = reachNow(person, shared);
    if (now.to === "request") {
      openRequest(now.requestId);
      return false;
    }
    if (now.to === "asked" || now.to === "nobody") {
      tell(
        now.to === "asked"
          ? BETWEEN_WORDS.alreadyAsked
          : SHARED_NOT_FOUND_REFUSAL,
      );
      return true;
    }
    if (now.to === "conversation" && openConversation) {
      openConversation(now.channelId);
      return false;
    }
    const { user_id, name, avatar_url, title, chapter } = person;
    const reach = now.to === "new" ? now.reach : "open";
    writeDraftToOutside(draftOwner, from, [
      {
        user_id,
        name,
        avatar_url,
        title,
        chapter,
        reach,
        can_group: person.can_group ?? false,
      },
    ]);
    openNewMessage();
    return true;
  };
}

/** Message all: New message with everyone given to it in To. */
export function useMessageAll(
  draftOwner: string | null,
  openNewMessage: () => void,
): (people: readonly OutsidePerson[]) => void {
  const from = useActiveChapterId();
  return (people) => {
    writeDraftToOutside(draftOwner, from, people, { all: true });
    openNewMessage();
  };
}
