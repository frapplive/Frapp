"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
} from "react";
import type { ReactNode } from "react";
import {
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk/types";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  isBetweenChapters,
  isOneToOne,
  type MentionCandidate,
} from "@repo/validation";
import { onFirstTry } from "./first-try";
import { useFrappClient, type FrappClient } from "./use-frapp-client";
import { useViewerUserId } from "./use-user";

/**
 * Who is in one conversation between chapters
 * (`spec/behavior/chat/between-chapters.md`). People from other chapters are
 * never put on the chapter's roster, where a picker or a mention elsewhere
 * would offer them: their names reach only what is drawn inside
 * {@link ConversationPeopleProvider}.
 */

type SharedPeople = components["schemas"]["SharedConversationPeopleDto"];
export type SharedPerson = SharedPeople["people"][number];
/** A chapter or council with its mark, as a sender's tag draws it. */
type SharedChapter = SharedPeople["chapters"][number];

/** Under `["channels", id]`, so it goes when its channel does. */
function sharedPeopleKey(channelId: string) {
  return ["channels", channelId, "people"] as const;
}

function sharedPeopleQuery(client: FrappClient, channelId: string) {
  return queryOptions({
    queryKey: sharedPeopleKey(channelId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/shared-conversations/{id}/people",
        { signal, params: { path: { id: channelId } } },
      );
      if (error || !data) throw error ?? new Error("No people returned");
      return data;
    },
    staleTime: 60_000,
  });
}

/** The people of a conversation between chapters; no read without an id. */
export function useSharedPeople(channelId: string | null) {
  const client = useFrappClient();
  return useQuery({
    ...sharedPeopleQuery(client, channelId ?? ""),
    enabled: channelId !== null,
  });
}

/** Reads them ahead of the conversation that is about to open. */
export function usePrefetchSharedPeople(): (
  channelId: string,
) => Promise<void> {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useCallback(
    (channelId) =>
      queryClient.prefetchQuery(sharedPeopleQuery(client, channelId)),
    [client, queryClient],
  );
}

/**
 * One row per person. Someone who wrote for one chapter and is here for
 * another has a row for each, and the one they are here for says who they are.
 */
export function onePerPerson(people: readonly SharedPerson[]): SharedPerson[] {
  const byId = new Map<string, SharedPerson>();
  for (const person of people) {
    const held = byId.get(person.user_id);
    if (!held || (person.here && !held.here)) byId.set(person.user_id, person);
  }
  return [...byId.values()];
}

/** A person as an `@` can name them. */
export const asMentionCandidate = (person: SharedPerson): MentionCandidate => ({
  user_id: person.user_id,
  display_name: person.name,
});

/** The chapter someone wrote for, and what they do there while they do it. */
export type SenderTag = {
  /** Its name is all that is left of one that was deleted. */
  chapter: Pick<SharedChapter, "name" | "mark_text"> & { color: string | null };
  role: string | null;
};

const seatKey = (userId: string, chapterId: string | null) =>
  `${userId}:${chapterId}`;

/** The people around what is drawn inside one conversation between chapters. */
export interface ConversationPeople {
  channelId: string;
  type: string;
  viewerId: string | null;
  queryKey: QueryKey;
  /** Everyone who wrote here or is here; undefined until they are read. */
  people: readonly SharedPerson[] | undefined;
  personById: ReadonlyMap<string, SharedPerson>;
  chapterById: ReadonlyMap<string, SharedChapter>;
  tagFor: (message: ChatMessage) => SenderTag | null;
  /** The first read is out, so what is drawn by it waits. */
  coming: boolean;
  read: Pick<
    ReturnType<typeof useSharedPeople>,
    | "isPending"
    | "isError"
    | "isFetching"
    | "fetchStatus"
    | "errorUpdateCount"
    | "refetch"
  >;
}

const ConversationPeopleContext = createContext<ConversationPeople | null>(
  null,
);

/**
 * Mount around everything drawn for one open conversation: its rows, its
 * composer, its threads and its panes. A chapter's own channel passes through
 * and reads nothing.
 */
export function ConversationPeopleProvider({
  channel,
  children,
}: {
  channel: { id: string; type?: string | null };
  children?: ReactNode;
}) {
  const channelId = isBetweenChapters(channel) ? channel.id : null;
  const type = channel.type ?? "";
  const viewerId = useViewerUserId({ enabled: channelId !== null });
  const {
    data,
    isPending,
    isError,
    isFetching,
    fetchStatus,
    errorUpdateCount,
    failureCount,
    refetch,
  } = useSharedPeople(channelId);
  const coming = onFirstTry({
    data,
    fetchStatus,
    errorUpdateCount,
    failureCount,
  });
  const value = useMemo((): ConversationPeople | null => {
    if (channelId === null) return null;
    const people = data && onePerPerson(data.people);
    const personById = new Map(
      people?.map((person) => [person.user_id, person]),
    );
    const chapterById = new Map(
      data?.chapters.map((chapter) => [chapter.id, chapter]),
    );
    const ownChapterId = viewerId && personById.get(viewerId)?.chapter_id;
    const seats = new Map(
      data?.people.map((person) => [
        seatKey(person.user_id, person.chapter_id),
        person,
      ]),
    );
    return {
      channelId,
      type,
      viewerId,
      queryKey: sharedPeopleKey(channelId),
      people,
      personById,
      chapterById,
      tagFor: ({ sender_id: senderId, from_chapter_id: from, _status }) => {
        if (!senderId) return null;
        // With one other person there, whose the rest are needs no saying.
        if (senderId === viewerId && isOneToOne({ type })) return null;
        // The server names the chapter when it has the message: until then it
        // is the sender's own, so their byline doesn't change as it lands.
        const sender = personById.get(senderId);
        const chapterId =
          from ??
          (_status !== "confirmed" && sender?.here ? sender.chapter_id : null);
        const chapter = chapterId && chapterById.get(chapterId);
        if (!chapter) {
          // A message read before their chapter was deleted still has its id.
          const gone = seats.get(seatKey(senderId, null))?.chapter_name;
          return gone
            ? {
                chapter: { name: gone, mark_text: null, color: null },
                role: null,
              }
            : null;
        }
        // A group says who is from elsewhere, not that the rest are from here.
        if (type === "SHARED_GROUP" && chapter.id === ownChapterId) return null;
        const seat = seats.get(seatKey(senderId, chapterId));
        return { chapter, role: seat?.here ? seat.title : null };
      },
      coming,
      read: {
        isPending,
        isError,
        isFetching,
        fetchStatus,
        errorUpdateCount,
        refetch,
      },
    };
  }, [
    channelId,
    type,
    viewerId,
    data,
    coming,
    isPending,
    isError,
    isFetching,
    fetchStatus,
    errorUpdateCount,
    refetch,
  ]);
  return createElement(ConversationPeopleContext.Provider, { value }, children);
}

/** The people of the conversation around this, or null in a chapter's own. */
export function useConversationPeople(): ConversationPeople | null {
  return useContext(ConversationPeopleContext);
}
