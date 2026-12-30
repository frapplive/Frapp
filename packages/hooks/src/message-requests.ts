"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { codeOf, statusOf, throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import { refreshHoldIfRefused } from "@repo/chat-core/chat-client";
import { CHANNEL_MESSAGES_GC_TIME } from "@repo/chat-core/channel-cache-life";
import { createHistoryPageFetcher } from "@repo/chat-core/history";
import { compareInstants } from "@repo/chat-core/instant-order";
import { readNewestAhead } from "@repo/chat-core/newest-read";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import {
  chatMessagesKey,
  normalizeRow,
  type ChannelCache,
  type ChatMessage,
} from "@repo/chat-core/types";
import {
  BETWEEN_WORDS as WORDS,
  countLabel,
  MESSAGES_PAGE_WORDS,
  OFFLINE_WORD,
  SHARED_ALREADY_ASKED_CODE,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import { useOutsideFace, type ConversationFace } from "./conversation-face";
import { usePrefetchSharedPeople } from "./conversation-people";
import { canTryAgain, failureLine, sentRefusalOf } from "./error-copy";
import { optionMatchesSearch } from "./fuzzy-match";
import { useGoneAfterRecheck } from "./gone-after-recheck";
import { OTHER_CHAPTERS_KEY, usePutDirect } from "./other-chapters";
import { blockAction, reportAction } from "./other-chapters-view";
import { useSharedConversations } from "./shared-conversations";
import {
  dropReceivedRequest,
  invalidateSharedConversations,
  markRequestOpened,
  putSentRequest,
  requestsIn,
  type ReceivedRequest,
  type SentRequest,
  type SharedConversations,
} from "./shared-conversations-cache";
import { useChannels } from "./use-chat";
import { declineRequest } from "./use-chat-safety";
import type { Tell } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useQueryOnline } from "./use-query-online";
import { useViewerUserId } from "./use-user";

/**
 * The first message to an officer who can only be asked
 * (`spec/behavior/chat/between-chapters.md`): the ones a member sent, the ones
 * they were sent, and one of them open. A request is no conversation until it is
 * accepted. It has no channel, so it is never among them, and nothing here gives
 * its id to what counts, searches or joins one.
 *
 * What a sender is shown of one they sent is what they wrote and when. Nothing
 * else about it reaches the app, and nothing here may guess at it.
 */

export type { ReceivedRequest, SentRequest };

/** Every request in the list, newest first. */
export function useRequests(): {
  received: ReceivedRequest[];
  sent: SentRequest[];
} {
  return requestsIn(useSharedConversations().data);
}

/** Where the request an address or a notice names is now. */
export type RequestPlace =
  | { kind: "waiting" }
  | { kind: "received"; request: ReceivedRequest }
  | { kind: "sent"; request: SentRequest }
  /** It became this conversation. */
  | { kind: "accepted"; channelId: string }
  /** Not theirs, or not waiting anymore. The list was read again to be sure. */
  | { kind: "gone" }
  | { kind: "failed"; error: unknown; retry: () => void; retrying: boolean };

function placeIn(
  list: SharedConversations,
  id: string,
): Extract<RequestPlace, { kind: "received" | "sent" | "accepted" }> | null {
  const { received, sent } = requestsIn(list);
  const theirs = received.find((each) => each.id === id);
  if (theirs) return { kind: "received", request: theirs };
  const own = sent.find((each) => each.id === id);
  if (own) return { kind: "sent", request: own };
  const row = (list.direct ?? []).find(({ request_id: was }) => was === id);
  return row ? { kind: "accepted", channelId: row.id } : null;
}

const holds = (list: SharedConversations, id: string) =>
  placeIn(list, id) !== null;

export function useRequestPlace(id: string | null): RequestPlace {
  // A notice opens one with no list of channels on screen, and the list between
  // chapters waits for that one.
  useChannels();
  const read = useSharedConversations();
  const gone = useGoneAfterRecheck(id, read, holds);
  const { data, error, isError, isFetching, refetch } = read;
  return useMemo(() => {
    const place = id !== null && data ? placeIn(data, id) : null;
    if (place) return place;
    if (gone) return { kind: "gone" };
    return !data && isError
      ? {
          kind: "failed",
          error,
          retry: () => void refetch(),
          retrying: isFetching,
        }
      : { kind: "waiting" };
  }, [id, data, gone, error, isError, isFetching, refetch]);
}

/**
 * Sends the first message as a request. The API answers with that request, or
 * with a conversation to write in instead: they came into reach, or had asked
 * first. The words aren't in that one. The same `client_message_id` again is
 * the same request.
 */
export function useSendRequest() {
  const client = useFrappClient();
  const from = useActiveChapterId();
  const queryClient = useQueryClient();
  const putDirect = usePutDirect();
  return useMutation({
    mutationKey: ["shared-conversations", "request"],
    mutationFn: async (body: components["schemas"]["SendSharedRequestDto"]) => {
      const result = await client.POST("/v1/shared-conversations/requests", {
        body,
      });
      throwUnlessOk(result);
      const { request, conversation } = result.data ?? {};
      if (request) return { request, conversation: null };
      if (conversation) return { request: null, conversation };
      throw new Error("No request came back");
    },
    onSuccess: async ({ request, conversation }) => {
      if (conversation) return putDirect(conversation);
      // A read already out would put back the list without it.
      await queryClient.cancelQueries({
        queryKey: SHARED_CONVERSATIONS_KEY,
        exact: true,
      });
      putSentRequest(queryClient, request);
      void invalidateSharedConversations(queryClient);
      void queryClient.invalidateQueries({
        queryKey: [...OTHER_CHAPTERS_KEY, from],
      });
    },
    onError: async (error) => {
      refreshHoldIfRefused(queryClient, error);
      const asked = codeOf(error) === SHARED_ALREADY_ASKED_CODE;
      if (asked || statusOf(error) === 404) {
        void queryClient.invalidateQueries({ queryKey: OTHER_CHAPTERS_KEY });
      }
      // The one there is was sent on another device, so this list lacks it.
      if (asked) await invalidateSharedConversations(queryClient);
    },
  });
}

/** Reads the list again after an answer that the request is no longer there. */
function useRereadIfGone(): (error: unknown) => void {
  const queryClient = useQueryClient();
  return (error) => {
    refreshHoldIfRefused(queryClient, error);
    if (statusOf(error) === 404) {
      void invalidateSharedConversations(queryClient);
    }
  };
}

/** The Supabase client an app reads messages' reactions with. */
type MessageActionsClient = Parameters<typeof createHistoryPageFetcher>[1];

/** How long an accepted conversation is waited for before it is shown anyway. */
const WARM_MS = 1_000;

/**
 * Accepts a request, which makes it a conversation. That one's newest messages
 * and its people are read first, so what is on screen turns into it in place.
 */
export function useAcceptRequest(supabase: MessageActionsClient) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const putDirect = usePutDirect();
  const prefetchPeople = usePrefetchSharedPeople();
  const onError = useRereadIfGone();
  return useMutation({
    mutationKey: ["shared-conversations", "accept-request"],
    mutationFn: async (id: string) => {
      const result = await client.POST(
        "/v1/shared-conversations/requests/{id}/accept",
        { params: { path: { id } } },
      );
      throwUnlessOk(result);
      if (!result.data) throw new Error("No conversation came back");
      return result.data;
    },
    onSuccess: async (row) => {
      // The thread's own reader, which is never called off: the thread joins it.
      const readPage = createHistoryPageFetcher(client, supabase, () => false);
      await Promise.race([
        Promise.all([
          // Under the key its thread reads, so the thread has them as it opens.
          queryClient.prefetchQuery<ChannelCache>({
            queryKey: chatMessagesKey(row.id),
            gcTime: CHANNEL_MESSAGES_GC_TIME,
            queryFn: () => readNewestAhead(queryClient, row.id, readPage),
          }),
          prefetchPeople(row.id),
        ]),
        new Promise((done) => setTimeout(done, WARM_MS)),
      ]);
      await putDirect(row);
    },
    onError,
  });
}

/** Says no to one. Whoever sent it isn't told. */
export function useDeclineRequest() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const onError = useRereadIfGone();
  return useMutation({
    mutationKey: ["shared-conversations", "decline-request"],
    mutationFn: (id: string) => declineRequest(client, id),
    onSuccess: (_done, id) => dropReceivedRequest(queryClient, id),
    onError,
  });
}

/**
 * Says the member looked at one, once each time it is opened, on every device of
 * theirs and to nobody else. One that doesn't go through is left: it reads as
 * new again with the next list, and goes again the next time it is opened.
 */
export function useMarkRequestOpened(request: ReceivedRequest | null): void {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const online = useQueryOnline();
  const said = useRef<string | null>(null);
  const id = request && !request.opened ? request.id : null;
  useEffect(() => {
    if (id === null || !online || said.current === id) return;
    said.current = id;
    markRequestOpened(queryClient, id);
    void client
      .POST("/v1/shared-conversations/requests/{id}/open", {
        params: { path: { id } },
      })
      .catch(() => undefined);
  }, [id, online, client, queryClient]);
}

/**
 * A request as the message it will be: accepted, it has the same id, words and
 * time, so what was drawn from this is drawn again unchanged.
 */
export function requestMessage(
  request: ReceivedRequest | SentRequest,
  viewerId: string | null,
): ChatMessage {
  const { person, chapter } = request;
  const theirs = "opened" in request;
  return normalizeRow({
    id: request.id,
    channel_id: request.id,
    sender_id: theirs ? person.user_id : viewerId,
    author_name: theirs ? person.name : null,
    from_chapter_id: theirs ? chapter.id : null,
    content: request.content,
    created_at: request.sent_at,
    sender_blocked: false,
  });
}

/** Why an answer to a request didn't go through. */
function requestProblem(error: unknown, what: string): string {
  if (statusOf(error) === 404) return WORDS.requestGone;
  return sentRefusalOf(error, "chat.shared_") ?? failureLine(error, what);
}

/** Where answering this one goes on to: the others that wait, or Messages. */
export function useNextAfterRequest(
  id: string | null,
): "requests" | "messages" {
  const { received } = useRequests();
  return received.some((each) => each.id !== id) ? "requests" : "messages";
}

/**
 * The request each app's failure on screen is about. Not the hook's own, since
 * a failure outlives the screen it came from, and answering another request
 * must leave it there.
 */
const failedOn = new WeakMap<QueryClient, string>();

/** What the open request's two buttons and its menu ask about first. */
type Asking = "decline" | "report" | "block";

/**
 * One request open on its own, for web's pane and the phone's screen: which of
 * its states it is in, what its foot holds, and what each press does. The
 * screen draws it and says where to go.
 *
 * What was drawn stays while the answer is on its way, so accepting turns the
 * request into its conversation in place, and declining never shows it gone
 * before the screen has left.
 */
export function useOpenRequest(
  id: string | null,
  {
    supabase,
    openConversation,
    leave,
    tell,
    clear,
  }: {
    /** The app's own, which reads the reactions on the first messages. */
    supabase: MessageActionsClient;
    /** Opens the conversation it became, in the request's place. */
    openConversation: (channelId: string) => void;
    /** Goes back once it is answered: to the others that wait, or Messages. */
    leave: (to: "requests" | "messages") => void;
    tell: Tell;
    /** Takes down what `tell` said failed. */
    clear: () => void;
  },
) {
  const queryClient = useQueryClient();
  const place = useRequestPlace(id);
  const next = useNextAfterRequest(id);
  const stopped = useSharedConversations().data?.stopped != null;
  const online = useQueryOnline();
  const viewerId = useViewerUserId();
  const faceOf = useOutsideFace();
  const accept = useAcceptRequest(supabase);
  const decline = useDeclineRequest();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [answered, setAnswered] = useState<string | null>(null);

  const drawn =
    place.kind === "received" || place.kind === "sent" ? place : null;
  const [held, setHeld] = useState(drawn);
  if (drawn && drawn !== held) setHeld(drawn);
  const accepting = accept.isPending;
  const keeps =
    accepting ||
    answered === id ||
    place.kind === "waiting" ||
    place.kind === "accepted";
  const shown =
    drawn ?? (keeps && held?.request.id === id && id !== null ? held : null);
  const request = shown?.request ?? null;
  const incoming = shown?.kind === "received" ? shown.request : null;
  useMarkRequestOpened(place.kind === "received" ? place.request : null);

  const clearFailed = () => {
    if (id === null || failedOn.get(queryClient) !== id) return;
    failedOn.delete(queryClient);
    clear();
  };
  const channelId = place.kind === "accepted" ? place.channelId : null;
  const open = useEffectEvent((became: string) => {
    clearFailed();
    openConversation(became);
  });
  useEffect(() => {
    if (channelId !== null && !accepting) open(channelId);
  }, [channelId, accepting]);

  const closeAsk = () => setAsking(null);
  const done = () => {
    clearFailed();
    setAnswered(id);
    setAsking(null);
    leave(next);
  };
  const failed = (error: unknown, what: string, again: () => void) => {
    if (id !== null) failedOn.set(queryClient, id);
    tell(
      requestProblem(error, what),
      "failed",
      canTryAgain(error) ? again : undefined,
    );
  };
  const acceptIt = () => {
    if (id === null || accepting || decline.isPending) return;
    clearFailed();
    // The promise, not `mutate`'s own `onError`: that one is dropped once the
    // screen has gone, and the failure would never be said.
    accept
      .mutateAsync(id)
      .catch((error: unknown) => failed(error, WORDS.acceptFailed, acceptIt));
  };
  const declineIt = () => {
    if (id === null || accepting || decline.isPending) return;
    clearFailed();
    // `onSuccess` is dropped with the screen: there is nothing to leave then.
    decline.mutateAsync(id, { onSuccess: done }).catch((error: unknown) => {
      if (statusOf(error) === 404) closeAsk();
      failed(error, WORDS.declineFailed, declineIt);
    });
  };

  const name = request?.person.name ?? "";
  const userId = request?.person.user_id ?? null;
  const met = request && { requestId: request.id };
  const offline = online ? null : OFFLINE_WORD;
  return {
    /** `loading` too for one that is a conversation already, on its way there. */
    state:
      shown?.kind ??
      (place.kind === "gone" || place.kind === "failed"
        ? place.kind
        : "loading"),
    failed:
      place.kind === "failed"
        ? {
            title: WORDS.requestFailed,
            error: place.error,
            retry: place.retry,
            retrying: place.retrying,
          }
        : null,
    request,
    name,
    /** "Treasurer, Delta Nu Rho". */
    line:
      request && WORDS.personLine(request.person.title, request.chapter.name),
    face: request && faceOf({ ...request.person, chapter: request.chapter }),
    /** Whose card its name opens; nobody once their account is deleted. */
    person:
      request && userId !== null
        ? { userId, chapterId: request.chapter.id }
        : null,
    message: request && requestMessage(request, viewerId),
    /** In place of the message box, on one the member sent. */
    locked: shown?.kind === "sent" ? WORDS.requestSent(name) : null,
    /** The two buttons under one they were sent. */
    accept: {
      label: WORDS.accept,
      spoken: WORDS.aboutRequest(WORDS.accept, name),
      pending: accepting,
      /** Why it can't be pressed. */
      unmet: offline ?? (stopped ? WORDS.stoppedShort : null),
      press: acceptIt,
    },
    decline: {
      label: WORDS.decline,
      spoken: WORDS.aboutRequest(WORDS.decline, name),
      disabled: accepting,
      unmet: offline,
      press: () => setAsking("decline"),
    },
    /** The rows of its ⋯, on one they were sent. */
    actions:
      incoming && met
        ? [
            { ...reportAction(met), onPress: () => setAsking("report") },
            ...(userId === null
              ? []
              : [
                  {
                    ...blockAction(name, met),
                    onPress: () => setAsking("block"),
                  },
                ]),
          ]
        : [],
    /** What Decline asks, with the two rows that go further. */
    declining: {
      open: asking === "decline",
      title: WORDS.declineRequest(name),
      line: WORDS.declineLine(name),
      commit: WORDS.decline,
      pending: decline.isPending,
      confirm: declineIt,
      close: () => {
        if (!decline.isPending) closeAsk();
      },
      rows: [
        ...(userId === null
          ? []
          : [
              {
                label: WORDS.blockSender(name),
                track: "Decline: block",
                icon: "block" as const,
                onPress: () => setAsking("block"),
              },
            ]),
        {
          label: WORDS.report,
          track: "Decline: report",
          icon: "report" as const,
          onPress: () => setAsking("report"),
        },
      ],
    },
    /** What the report form is about, `null` while it is shut. */
    reporting: asking === "report" ? met : null,
    /** Whom the block dialog is about, `null` while it is shut. */
    blocking:
      asking === "block" && userId !== null && met
        ? { target: { userId, name }, met }
        : null,
    closeAsk,
    /** Call it once a report has gone or they are blocked, which answer it too. */
    answered: done,
    /** Whether Back has other requests to go to. */
    othersWait: next === "requests",
  };
}

/** Its words on one line, as a conversation's row says a message. */
const requestLine = (request: SentRequest): string =>
  replyPreviewText({ content: request.content });

const nameMatches = ({ person }: SentRequest, search: string) =>
  optionMatchesSearch({ label: person.name }, search);

/** The ones to or from someone of this name; all of them for none. */
export const requestsNamed = <Request extends SentRequest>(
  requests: Request[],
  search: string,
): Request[] =>
  search.trim()
    ? requests.filter((request) => nameMatches(request, search))
    : requests;

/** A request in a list, as a conversation's row draws one. */
export type RequestRow = {
  id: string;
  title: string;
  /** With the letters of the chapter they are at. */
  face: ConversationFace;
  line: string;
  /** What a screen reader hears of one not looked at, `null` once it was. */
  unread: string | null;
};

/** Rows of either kind, for the list of requests and for Messages. */
export function useRequestRows(): (
  request: ReceivedRequest | SentRequest,
) => RequestRow {
  const faceOf = useOutsideFace();
  return (request) => ({
    id: request.id,
    title: request.person.name,
    face: faceOf({ ...request.person, chapter: request.chapter }),
    line: requestLine(request),
    unread: "opened" in request && !request.opened ? WORDS.requestNew : null,
  });
}

/**
 * The list of every request waiting, for web's pane and the phone's screen,
 * narrowed by a name where the screen has one to search.
 */
export function useRequestsPage(search = ""): {
  loading: boolean;
  failed: {
    title: string;
    error: unknown;
    retry: () => void;
    retrying: boolean;
  } | null;
  /** The line in place of the rows, `null` while there are any or none known. */
  empty: string | null;
  rows: RequestRow[];
} {
  // Opened cold, with no list of channels on screen, which this one waits for.
  useChannels();
  const { data, error, isError, isFetching, refetch } =
    useSharedConversations();
  const rowOf = useRequestRows();
  const { received } = requestsIn(data);
  const rows = requestsNamed(received, search).map(rowOf);
  return {
    loading: !data && !isError,
    failed:
      !data && isError
        ? {
            title: WORDS.requestsFailed,
            error,
            retry: () => void refetch(),
            retrying: isFetching,
          }
        : null,
    empty:
      !data || rows.length > 0
        ? null
        : received.length > 0
          ? MESSAGES_PAGE_WORDS.noMatch
          : WORDS.noRequests,
    rows,
  };
}

/** As many as stand on the row before its name. */
const FACES_SHOWN = 2;

/**
 * The row over Messages that opens the requests, `null` for none waiting. While
 * a name is searched for it stands only for someone of that name.
 */
export function useRequestsRow(search = ""): {
  title: string;
  /** "2", at its end. */
  count: string;
  /** What a screen reader hears: "Requests, 2". */
  spoken: string;
  /** The newest two, over each other. */
  faces: { id: string; name: string; face: ConversationFace }[];
} | null {
  const { received } = useRequests();
  const faceOf = useOutsideFace();
  if (requestsNamed(received, search).length === 0) return null;
  const count = countLabel(received.length);
  return {
    title: WORDS.requests,
    count,
    spoken: WORDS.requestsCounted(count),
    faces: received.slice(0, FACES_SHOWN).map(({ id, person, chapter }) => ({
      id,
      name: person.name,
      // Too small for the letters: they would cover the face.
      face: { ...faceOf({ ...person, chapter }), chapter: undefined },
    })),
  };
}

/** A row of Messages: a conversation, or a request the member sent. */
export type MessagesRow<Conversation> =
  | { kind: "conversation"; id: string; conversation: Conversation }
  | { kind: "request"; id: string; request: SentRequest };

/**
 * Messages' rows in the order they are drawn: the conversations as they come
 * (`orderConversations`), and each request the member sent where its time puts
 * it among those that aren't pinned. For drawing only: nothing else may take a
 * request for a conversation.
 */
export function messagesRows<Conversation extends { id: string }>(
  ordered: readonly Conversation[],
  sent: readonly SentRequest[],
  by: {
    latestAt: (conversation: Conversation) => string | undefined;
    pinned: (conversation: Conversation) => boolean;
  },
): MessagesRow<Conversation>[] {
  const waiting = [...sent].sort((a, b) =>
    compareInstants(b.sent_at, a.sent_at),
  );
  const rows: MessagesRow<Conversation>[] = [];
  const add = (request: SentRequest) =>
    rows.push({ kind: "request", id: request.id, request });
  for (const conversation of ordered) {
    const at = by.latestAt(conversation);
    while (
      waiting[0] &&
      !by.pinned(conversation) &&
      // One with no message is the oldest.
      (!at || compareInstants(waiting[0].sent_at, at) > 0)
    ) {
      add(waiting.shift()!);
    }
    rows.push({ kind: "conversation", id: conversation.id, conversation });
  }
  waiting.forEach(add);
  return rows;
}
