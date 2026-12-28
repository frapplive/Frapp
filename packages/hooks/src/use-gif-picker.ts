import { GIF_PICKER_WORDS } from "@repo/validation";
import { useState } from "react";
import { useAutoplayGifs } from "./autoplay-gifs";
import { failureLine } from "./error-copy";
import {
  type GifResult,
  useGifFavorites,
  useGifSearch,
  useToggleGifFavorite,
} from "./use-gifs";

export type GifTab = "search" | "favorites";
export const GIF_TABS = [
  { value: "search", label: GIF_PICKER_WORDS.search },
  { value: "favorites", label: GIF_PICKER_WORDS.favorites },
] as const satisfies readonly { value: GifTab; label: string }[];

/** What stands in the picker's list, whichever tab it is. */
export type GifList = {
  shows:
    | { kind: "failed"; title: string; retry: () => void }
    | { kind: "loading" }
    | { kind: "none"; line: string }
    | { kind: "gifs"; gifs: readonly GifResult[]; waiting: boolean };
  /** Being read, or read again for what was typed. */
  busy: boolean;
  /** It starts at the top when this changes: a new search. */
  startsOver: string;
  /** There is a next page, or its last load failed and waits to be asked. */
  more: { load: () => void; loading: boolean; failed: boolean } | null;
};

/**
 * The GIF picker's rules on both apps (#4631, #5772): trending GIFs until
 * they type, then search, a page at a time; their favorites; and the star
 * that keeps one. The last results stay while the next search loads.
 */
export function useGifPicker(onFailed: (line: string) => void) {
  const [tab, setTab] = useState<GifTab>("search");
  const [query, setQuery] = useState("");
  const search = useGifSearch(query, tab === "search");
  const favorites = useGifFavorites();
  // On the mutation, not on each press of a star: it still speaks once the
  // picker has closed, or another star was pressed.
  const { mutate } = useToggleGifFavorite((error, { starred }) =>
    onFailed(
      failureLine(
        error,
        starred ? GIF_PICKER_WORDS.starFailed : GIF_PICKER_WORDS.unstarFailed,
      ),
    ),
  );
  const autoplay = useAutoplayGifs();

  const star = (gif: GifResult) =>
    mutate({ gif, starred: !favorites.isStarred(gif.id) });

  return {
    tab,
    setTab,
    query,
    setQuery,
    list:
      tab === "search" ? searchList(search, query) : favoritesList(favorites),
    autoplay,
    isStarred: favorites.isStarred,
    star,
  };
}

function searchList(
  search: ReturnType<typeof useGifSearch>,
  query: string,
): GifList {
  const { results, isLoading, isSearching } = search;
  return {
    shows:
      search.isError && results.length === 0
        ? {
            kind: "failed",
            title: GIF_PICKER_WORDS.failed,
            retry: () => void search.refetch(),
          }
        : isLoading || (isSearching && results.length === 0)
          ? // The last search may have found nothing; this one hasn't said yet.
            { kind: "loading" }
          : results.length === 0
            ? { kind: "none", line: GIF_PICKER_WORDS.noMatch(query.trim()) }
            : { kind: "gifs", gifs: results, waiting: isSearching },
    busy: isLoading || isSearching,
    startsOver: query,
    more:
      search.hasNextPage || search.isFetchNextPageError
        ? {
            load: () => void search.fetchNextPage(),
            loading: search.isFetchingNextPage,
            failed: search.isFetchNextPageError,
          }
        : null,
  };
}

function favoritesList({
  favorites,
  isLoading,
  isError,
  refetch,
}: ReturnType<typeof useGifFavorites>): GifList {
  return {
    shows:
      isError && favorites.length === 0
        ? {
            kind: "failed",
            title: GIF_PICKER_WORDS.favoritesFailed,
            retry: () => void refetch(),
          }
        : isLoading
          ? { kind: "loading" }
          : favorites.length === 0
            ? { kind: "none", line: GIF_PICKER_WORDS.noFavorites }
            : { kind: "gifs", gifs: favorites, waiting: false },
    busy: isLoading,
    startsOver: "favorites",
    more: null,
  };
}
