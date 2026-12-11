import { throwUnlessOk, type components } from "@repo/api-sdk";
import { useCallback, useMemo } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useDebouncedValue } from "./use-debounced-value";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * GIF search for chat's GIF picker (#4631), web and phone. The API holds the
 * provider key and the PG-13 ceiling; these hooks only page through
 * `/v1/gifs/*`. Behavior: `spec/behavior/chat/README.md` § GIFs.
 */
const gifKeys = createChapterQueryKeys("gifs");

/** One picker result. Send its `token` with the GIF: the API refuses one without. */
export type GifResult = components["schemas"]["GifResultDto"];

/**
 * What a send carries for a picked result: the full rendition, which the
 * message shows, and the token the API signed the result with. The shape of
 * chat-core's `OutgoingGif`, restated because `@repo/hooks` does not depend on
 * chat-core.
 */
export interface GifToSend {
  provider: string;
  id: string;
  title: string;
  url: string;
  width: number;
  height: number;
  token: string;
}

export function gifToSend(gif: GifResult, provider: string): GifToSend {
  return {
    provider: provider.toLowerCase(),
    id: gif.id,
    title: gif.title,
    url: gif.full.url,
    width: gif.full.width,
    height: gif.full.height,
    token: gif.token,
  };
}

/** How long a typed search waits for the member to stop typing. */
const GIF_SEARCH_DEBOUNCE_MS = 300;

/**
 * Whether this server has GIF search set up. The composer hides its GIF
 * button until this says yes, so an unset key never shows a broken picker.
 * A failed read reads as "not set up", for the same reason.
 */
export function useGifAvailability() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const query = useQuery({
    queryKey: gifKeys.detail(chapterId!, "availability"),
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/gifs/availability", { signal });
      throwUnlessOk(result);
      return result.data!;
    },
    staleTime: 30 * 60_000,
    enabled: !!chapterId,
  });
  return {
    available: query.data?.available === true,
    provider: query.data?.provider ?? "",
  };
}

/**
 * Trending GIFs for a blank search, else search results, a page at a time.
 * `query` is what the member typed; it is debounced here, so the caller
 * passes the field's value straight through. Holds the previous results on
 * screen while the next search loads, so the grid never flashes empty.
 */
export function useGifSearch(query: string, enabled = true) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const settled = useDebouncedValue(query.trim(), GIF_SEARCH_DEBOUNCE_MS);
  const result = useInfiniteQuery({
    queryKey: gifKeys.list(chapterId!, { q: settled }),
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      const page = pageParam as number;
      const response = settled
        ? await client.GET("/v1/gifs/search", {
            signal,
            params: { query: { q: settled, page } },
          })
        : await client.GET("/v1/gifs/trending", {
            signal,
            params: { query: { page } },
          });
      throwUnlessOk(response);
      return response.data!;
    },
    getNextPageParam: (last) => last.next_page ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    enabled: enabled && !!chapterId,
  });
  const results: GifResult[] = [];
  const seen = new Set<string>();
  for (const page of result.data?.pages ?? []) {
    for (const gif of page.results) {
      if (seen.has(gif.id)) continue;
      seen.add(gif.id);
      results.push(gif);
    }
  }
  return {
    results,
    isLoading: result.isLoading,
    isError: result.isError,
    /** True between a keystroke and its results replacing the old ones. */
    isSearching:
      query.trim() !== settled ||
      (result.isFetching && result.isPlaceholderData),
    hasNextPage: result.hasNextPage,
    isFetchingNextPage: result.isFetchingNextPage,
    /** The last next-page load failed; nothing loads more until a retry. */
    isFetchNextPageError: result.isFetchNextPageError,
    fetchNextPage: result.fetchNextPage,
    refetch: result.refetch,
  };
}

/**
 * The member's favorite GIFs (#5772), newest first: the picker's Favorites
 * tab, and the star on every tile. Per member, so the same list in every
 * chapter; each comes back signed, so it sends as a search result does.
 *
 * `favorites` holds only signed rows, so a picker never sends one without a
 * token. A GIF starred from a chat message is unsigned until the list is read
 * again (`useToggleMessageGifFavorite`); `isStarred` counts it at once.
 */
export function useGifFavorites(enabled = true) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const query = useQuery({
    queryKey: gifKeys.detail(chapterId!, "favorites"),
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/gifs/favorites", { signal });
      throwUnlessOk(result);
      return result.data!.results;
    },
    staleTime: 5 * 60_000,
    enabled: enabled && !!chapterId,
  });
  const all = query.data ?? EMPTY;
  const favorites = useMemo(() => all.filter((gif) => !!gif.token), [all]);
  // Held still while the list is, so a row's menu built from it is too.
  const isStarred = useCallback(
    (id: string) => all.some((gif) => gif.id === id),
    [all],
  );
  return {
    favorites,
    isStarred,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

const EMPTY: GifResult[] = [];

/**
 * The mutation both stars share (#5772): the list changes at once and changes
 * back if the server refuses, and one queue (`scope`) holds every star and
 * unstar, from the picker or a message, so a quick star then unstar reaches
 * the server in that order; otherwise the slower POST lands last and the undo
 * is lost. `onError` is the mutation's own, so it runs after the control that
 * started it has unmounted (a menu that closed on select).
 */
function useFavoriteMutation<Input extends { starred: boolean }>(
  request: (input: Input) => Promise<Parameters<typeof throwUnlessOk>[0]>,
  optimistic: (input: Input) => GifResult,
  onError?: (error: Error, input: Input) => void,
) {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const key = gifKeys.detail(chapterId!, "favorites");
  return useMutation<void, Error, Input, { previous: GifResult[] | undefined }>(
    {
      mutationKey: ["gifs", "favorite"],
      scope: { id: "gif-favorite" },
      onMutate: async (input) => {
        await queryClient.cancelQueries({ queryKey: key, exact: true });
        const previous = queryClient.getQueryData<GifResult[]>(key);
        const gif = optimistic(input);
        const rest = (previous ?? []).filter((item) => item.id !== gif.id);
        queryClient.setQueryData<GifResult[]>(
          key,
          input.starred ? [gif, ...rest] : rest,
        );
        return { previous };
      },
      mutationFn: async (input) => {
        throwUnlessOk(await request(input));
      },
      onError: (error, input, context) => {
        // Starred before the list ever loaded: there is nothing to put back,
        // and setQueryData ignores undefined, so drop the guess instead.
        if (context?.previous === undefined) {
          queryClient.removeQueries({ queryKey: key, exact: true });
        } else {
          queryClient.setQueryData(key, context.previous);
        }
        onError?.(error, input);
      },
      // Refetched even with nothing on screen reading it, so a star from a
      // closed menu is signed before a picker opens.
      onSettled: () =>
        queryClient.invalidateQueries({
          queryKey: key,
          exact: true,
          refetchType: "all",
        }),
    },
  );
}

/**
 * Stars or unstars a picker result (#5772). The star turns at once and turns
 * back if the server refuses; a refusal's reason (the limit) is the error's
 * message.
 */
export function useToggleGifFavorite() {
  const client = useFrappClient();
  return useFavoriteMutation<{ gif: GifResult; starred: boolean }>(
    ({ gif, starred }) =>
      starred
        ? client.POST("/v1/gifs/favorites", {
            body: {
              id: gif.id,
              title: gif.title,
              preview: gif.preview,
              full: gif.full,
              token: gif.token,
            },
          })
        : client.DELETE("/v1/gifs/favorites/{gifId}", {
            params: { path: { gifId: gif.id } },
          }),
    ({ gif }) => gif,
  );
}

/** The GIF a chat message shows: its `metadata.gif`, or a forward's copy. */
export interface MessageGifRef {
  provider: string;
  id: string;
  title: string;
  url: string;
  width: number;
  height: number;
}

/**
 * Stars or unstars the GIF a chat message shows, from the message. A star
 * names the message and the API reads the GIF from it; an unstar is the
 * picker's own. The message holds only the full rendition and no token, so
 * the row it adds at once is unsigned until the refetch (`useGifFavorites`
 * keeps it out of what a picker sends).
 */
export function useToggleMessageGifFavorite(
  onError?: (error: Error, input: { starred: boolean }) => void,
) {
  const client = useFrappClient();
  return useFavoriteMutation<{
    messageId: string;
    gif: MessageGifRef;
    starred: boolean;
  }>(
    ({ messageId, gif, starred }) =>
      starred
        ? client.POST("/v1/gifs/favorites/messages/{messageId}", {
            params: { path: { messageId } },
          })
        : client.DELETE("/v1/gifs/favorites/{gifId}", {
            params: { path: { gifId: gif.id } },
          }),
    ({ gif }) => {
      const rendition = { url: gif.url, width: gif.width, height: gif.height };
      return {
        id: gif.id,
        title: gif.title,
        preview: rendition,
        full: rendition,
        token: "",
      };
    },
    onError,
  );
}

/**
 * Add GIF to favorites on a GIF message, web's More menu and the phone's
 * long-press sheet alike: whether to show the row, what it reads, and what a
 * press does. Hidden where GIFs aren't set up, and for a GIF from a provider
 * the server no longer uses, which Favorites could never send. `onError`
 * gets the server's reason and whether it was a star.
 */
export function useMessageGifFavorite(
  messageId: string,
  gif: MessageGifRef,
  onError: (error: Error, starring: boolean) => void,
) {
  const { available, provider } = useGifAvailability();
  const visible = available && gif.provider === provider.toLowerCase();
  const { isStarred } = useGifFavorites(visible);
  const { mutate } = useToggleMessageGifFavorite((error, { starred }) =>
    onError(error, starred),
  );
  const starred = visible && isStarred(gif.id);
  return {
    visible,
    starred,
    toggle: () => mutate({ messageId, gif, starred: !starred }),
  };
}
