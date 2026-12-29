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
/** Two officers at two chapters writing to each other. */
export type SharedDirect = SharedConversations["direct"][number];

function cachedSharedConversations(
  queryClient: QueryClient,
): SharedConversations | undefined {
  return queryClient.getQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
  );
}

/** Every conversation in the list. An API from before `direct` answers none of those. */
export const conversationsIn = (
  list: SharedConversations,
): (SharedDirect | SharedConversation)[] => [
  ...(list.direct ?? []),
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
  patch: <Row extends SharedConversation | SharedDirect>(row: Row) => Row,
): void {
  const patched = <Row extends SharedConversation | SharedDirect>(row: Row) =>
    row.id === channelId ? patch(row) : row;
  queryClient.setQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
    (list) =>
      list && {
        ...list,
        direct: (list.direct ?? []).map(patched),
        councils: list.councils.map((council) =>
          council.channels.some((channel) => channel.id === channelId)
            ? { ...council, channels: council.channels.map(patched) }
            : council,
        ),
      },
  );
}

/** Puts one the member just started, or brought back, in the cached list. */
export function putDirectConversation(
  queryClient: QueryClient,
  row: SharedDirect,
): void {
  queryClient.setQueryData<SharedConversations>(
    SHARED_CONVERSATIONS_KEY,
    (list) => {
      if (!list) return list;
      const direct = list.direct ?? [];
      return {
        ...list,
        direct: direct.some(({ id }) => id === row.id)
          ? direct.map((held) => (held.id === row.id ? row : held))
          : [row, ...direct],
      };
    },
  );
}
