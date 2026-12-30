import type { QueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk/types";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";

/**
 * The cached conversations between chapters, for what acts on a channel by
 * its id. Its own module so `use-chat` can write to them without importing
 * the hooks that read them, which import `use-chat`.
 */

/** `GET /v1/shared-conversations`. */
export type SharedConversations =
  components["schemas"]["SharedConversationListDto"];
/** One council's conversations, as the list groups them. */
export type SharedCouncil = SharedConversations["councils"][number];
/** One conversation in it. */
export type SharedConversation = SharedCouncil["channels"][number];
/** Two people at two chapters writing to each other. */
export type SharedDirect = SharedConversations["direct"][number];
/** A group with people of several chapters. */
export type SharedGroup = SharedConversations["groups"][number];
type AnyShared = SharedDirect | SharedGroup | SharedConversation;
/** A first message that waits for whoever it was sent to. */
export type SentRequest = components["schemas"]["SentRequestDto"];
/** One that waits for the caller. */
export type ReceivedRequest = components["schemas"]["ReceivedRequestDto"];

/**
 * Where someone at another chapter was met, which is what a report or a block
 * is about.
 */
export type MetIn = { channelId: string } | { requestId: string };

function cachedSharedConversations(
  queryClient: QueryClient,
): SharedConversations | undefined {
  return queryClient.getQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
  );
}

type Requests = { received: ReceivedRequest[]; sent: SentRequest[] };
const NO_REQUESTS: Requests = { received: [], sent: [] };

/**
 * The requests in the list, which are no conversations: nothing that counts,
 * searches, opens or marks a channel read may be given one. An API from before
 * them answers none.
 */
export const requestsIn = (list: SharedConversations | undefined): Requests =>
  (list?.requests as Requests | undefined) ?? NO_REQUESTS;

/** The groups in the list. An API from before them answers none. */
export const groupsIn = (
  list: SharedConversations | undefined,
): readonly SharedGroup[] =>
  (list?.groups as SharedGroup[] | undefined) ?? NO_GROUPS;
const NO_GROUPS: readonly SharedGroup[] = [];

/** Every conversation in the list. An API from before `direct` answers none of those. */
export const conversationsIn = (list: SharedConversations): AnyShared[] => [
  ...(list.direct ?? []),
  ...groupsIn(list),
  ...list.councils.flatMap(({ channels }) => channels),
];

/** The ids the cached list holds; none while there is no list. */
export function sharedChannelIds(queryClient: QueryClient): string[] {
  const list = cachedSharedConversations(queryClient);
  return list ? conversationsIn(list).map(({ id }) => id) : [];
}

export function isSharedChannel(
  queryClient: QueryClient,
  channelId: string,
): boolean {
  return sharedChannelIds(queryClient).includes(channelId);
}

export function invalidateSharedConversations(
  queryClient: QueryClient,
): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: SHARED_CONVERSATIONS_KEY,
    exact: true,
  });
}

/** Writes `patch` over one cached conversation; without its row, no change. */
export function patchSharedConversation(
  queryClient: QueryClient,
  channelId: string,
  patch: <Row extends AnyShared>(row: Row) => Row,
): void {
  const patched = <Row extends AnyShared>(row: Row) =>
    row.id === channelId ? patch(row) : row;
  queryClient.setQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
    (list) =>
      list && {
        ...list,
        direct: (list.direct ?? []).map(patched),
        groups: groupsIn(list).map(patched),
        councils: list.councils.map((council) =>
          council.channels.some((channel) => channel.id === channelId)
            ? { ...council, channels: council.channels.map(patched) }
            : council,
        ),
      },
  );
}

/**
 * Puts one the member just started, accepted or brought back in the cached
 * list, in the place of the request it was if it was one: one write, so nobody
 * is there twice or not at all.
 */
export function putDirectConversation(
  queryClient: QueryClient,
  row: SharedDirect,
): void {
  queryClient.setQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
    (list) => {
      if (!list) return list;
      const direct = list.direct ?? [];
      const { received, sent } = requestsIn(list);
      const waits = ({ id }: { id: string }) => id !== row.request_id;
      return {
        ...list,
        requests: {
          received: received.filter(waits),
          sent: sent.filter(waits),
        },
        direct: direct.some(({ id }) => id === row.id)
          ? direct.map((held) => (held.id === row.id ? row : held))
          : [row, ...direct],
      };
    },
  );
}

function patchGroups(
  queryClient: QueryClient,
  patch: (groups: readonly SharedGroup[]) => SharedGroup[],
): void {
  queryClient.setQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
    (list) => list && { ...list, groups: patch(groupsIn(list)) },
  );
}

/** Puts a group the member just started, or had started already, in the list. */
export function putGroupConversation(
  queryClient: QueryClient,
  row: SharedGroup,
): void {
  patchGroups(queryClient, (groups) =>
    groups.some(({ id }) => id === row.id)
      ? groups.map((held) => (held.id === row.id ? row : held))
      : [row, ...groups],
  );
}

/** Takes one the member left out of it. Any other id changes nothing: `false`. */
export function dropGroupConversation(
  queryClient: QueryClient,
  channelId: string,
): boolean {
  const list = cachedSharedConversations(queryClient);
  if (!groupsIn(list).some(({ id }) => id === channelId)) return false;
  patchGroups(queryClient, (groups) =>
    groups.filter(({ id }) => id !== channelId),
  );
  return true;
}

function patchRequests(
  queryClient: QueryClient,
  patch: (requests: Requests) => Requests,
): void {
  queryClient.setQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
    (list) => list && { ...list, requests: patch(requestsIn(list)) },
  );
}

/** Puts one the member just sent over the others. */
export function putSentRequest(
  queryClient: QueryClient,
  request: SentRequest,
): void {
  patchRequests(queryClient, ({ received, sent }) => ({
    received,
    sent: [request, ...sent.filter(({ id }) => id !== request.id)],
  }));
}

/** Marks one as looked at. */
export function markRequestOpened(queryClient: QueryClient, id: string): void {
  patchRequests(queryClient, ({ received, sent }) => ({
    received: received.map((each) =>
      each.id === id ? { ...each, opened: true } : each,
    ),
    sent,
  }));
}

/**
 * Takes one the member declined, reported or blocked out of the cached list,
 * then reads the list again. A read already out would put it back.
 */
export async function dropReceivedRequest(
  queryClient: QueryClient,
  id: string,
): Promise<void> {
  await queryClient.cancelQueries({
    queryKey: SHARED_CONVERSATIONS_KEY,
    exact: true,
  });
  patchRequests(queryClient, ({ received, sent }) => ({
    received: received.filter((each) => each.id !== id),
    sent,
  }));
  void invalidateSharedConversations(queryClient);
}

/** Someone at another chapter, for the job they do there. */
type Someone = {
  user_id: string | null;
  chapter: { id: string | null };
  /** What a finder's row or their card says of writing to them. */
  reach?: "open" | "request" | "sent" | "none";
  /** What a card knows of the conversation there is. */
  channel_id?: string | null;
};

/** What pressing someone at another chapter does now. */
export type ReachNow =
  /** The conversation there is. */
  | { to: "conversation"; channelId: string }
  /** The request between the two. Writing to someone who asked accepts theirs. */
  | { to: "request"; requestId: string; theirs: boolean }
  /** They were asked, but not from here: there is nothing to open. */
  | { to: "asked" }
  /** They can't be written to. */
  | { to: "nobody" }
  /** A new message, as itself or as a request. */
  | { to: "new"; reach: "open" | "request" };

/**
 * What writing to `person` means, from what the member has with them already in
 * the whole list, what they hid included. A group they are both in is no way to
 * write to someone, so none is read here.
 * A conversation counts once somebody wrote in it, or while they are in reach:
 * one opened empty takes no words after either of them changes jobs, and the
 * API puts it away when they are asked.
 */
export function reachNow(
  person: Someone,
  list: SharedConversations | undefined,
): ReachNow {
  const withThem = (each: {
    person: { user_id: string | null };
    chapter: { id: string | null };
  }) =>
    each.person.user_id !== null &&
    each.person.user_id === person.user_id &&
    each.chapter.id === person.chapter.id;
  const { reach = "open", channel_id: known } = person;
  const row = list?.direct?.find((each) => each.id === known || withThem(each));
  const written = row && (row.latest !== null || row.request_id !== null);
  if (row && (written || reach === "open")) {
    return { to: "conversation", channelId: row.id };
  }
  if (known && !row) return { to: "conversation", channelId: known };
  const { received, sent } = requestsIn(list);
  const theirs = received.find(withThem);
  const request = theirs ?? sent.find(withThem);
  if (request) {
    return {
      to: "request",
      requestId: request.id,
      theirs: theirs !== undefined,
    };
  }
  if (reach === "sent") return { to: "asked" };
  return reach === "none" ? { to: "nobody" } : { to: "new", reach };
}
