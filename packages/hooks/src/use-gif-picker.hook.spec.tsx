import { GIF_PICKER_WORDS } from "@repo/validation";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GifResult } from "./use-gifs";

const gif = (id: string) => ({ id, title: id }) as GifResult;
const read = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  favorites: {} as Record<string, unknown>,
  asked: [] as [string, boolean][],
  mutate: vi.fn(),
  refused: (() => {}) as (error: Error, input: { starred: boolean }) => void,
}));
vi.mock("./use-gifs", () => ({
  useGifSearch: (query: string, on: boolean) => {
    read.asked.push([query, on]);
    return read.search;
  },
  useGifFavorites: () => read.favorites,
  useToggleGifFavorite: (refused: typeof read.refused) => {
    read.refused = refused;
    return { mutate: read.mutate };
  },
}));
vi.mock("./autoplay-gifs", () => ({ useAutoplayGifs: () => true }));

import { useGifPicker } from "./use-gif-picker";

const onFailed = vi.fn();
const picker = () => renderHook(() => useGifPicker(onFailed)).result;

beforeEach(() => {
  read.asked = [];
  read.mutate.mockReset();
  onFailed.mockReset();
  read.search = {
    results: [gif("a")],
    isLoading: false,
    isSearching: false,
    isError: false,
    hasNextPage: true,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  };
  read.favorites = {
    favorites: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isStarred: (id: string) => id === "kept",
  };
});

describe("the GIF picker's list", () => {
  it("keeps the last results, waiting, while the next search loads", () => {
    read.search = { ...read.search, isSearching: true };
    const { list } = picker().current;
    expect(list.shows).toMatchObject({ kind: "gifs", waiting: true });
    expect(list.busy).toBe(true);
  });

  it("says what was searched when nothing matches", () => {
    read.search = { ...read.search, results: [], hasNextPage: false };
    const result = picker();
    act(() => result.current.setQuery(" zz "));
    expect(result.current.list).toMatchObject({
      more: null,
      shows: { kind: "none", line: GIF_PICKER_WORDS.noMatch("zz") },
    });
  });

  it("never says so of words it hasn't searched yet", () => {
    read.search = { ...read.search, results: [], isSearching: true };
    expect(picker().current.list).toMatchObject({
      busy: true,
      shows: { kind: "loading" },
    });
  });

  it("starts at the top for each new search", () => {
    const result = picker();
    const tops = [result.current.list.startsOver];
    act(() => result.current.setQuery("dance"));
    tops.push(result.current.list.startsOver);
    act(() => result.current.setTab("favorites"));
    tops.push(result.current.list.startsOver);
    expect(new Set(tops).size).toBe(3);
  });

  it("fails only with nothing to show, and tries again", () => {
    read.search = { ...read.search, isError: true };
    expect(picker().current.list.shows.kind).toBe("gifs");
    read.search = { ...read.search, results: [] };
    const { shows } = picker().current.list;
    expect(shows).toMatchObject({ title: GIF_PICKER_WORDS.failed });
    if (shows.kind === "failed") shows.retry();
    expect(read.search.refetch).toHaveBeenCalledTimes(1);
  });

  it("offers the next page, and again when it failed", () => {
    const { more } = picker().current.list;
    expect(more).toMatchObject({ loading: false, failed: false });
    more!.load();
    expect(read.search.fetchNextPage).toHaveBeenCalledTimes(1);
    read.search = { ...read.search, isFetchNextPageError: true };
    expect(picker().current.list.more).toMatchObject({ failed: true });
  });

  it("reads favorites in place of the search, which stops asking", () => {
    const result = picker();
    act(() => result.current.setTab("favorites"));
    expect(read.asked.at(-1)).toEqual(["", false]);
    expect(result.current.list).toMatchObject({
      shows: { kind: "none", line: GIF_PICKER_WORDS.noFavorites },
      more: null,
    });
  });
});

describe("the favorites", () => {
  it("stay when reading them again fails, which says so only with none", () => {
    read.favorites = { ...read.favorites, isError: true };
    const result = picker();
    act(() => result.current.setTab("favorites"));
    expect(result.current.list.shows).toMatchObject({
      kind: "failed",
      title: GIF_PICKER_WORDS.favoritesFailed,
    });
    read.favorites = { ...read.favorites, favorites: [gif("kept")] };
    act(() => result.current.setQuery("again"));
    expect(result.current.list.shows.kind).toBe("gifs");
  });
});

describe("a star", () => {
  it.each([
    ["a", true, GIF_PICKER_WORDS.starFailed],
    ["kept", false, GIF_PICKER_WORDS.unstarFailed],
  ])("on %s flips it, and says when it didn't take", (id, starred, words) => {
    picker().current.star(gif(id));
    const [input, ...perPress] = read.mutate.mock.calls[0]!;
    expect(input).toMatchObject({ starred });
    // Told by the mutation, which outlives the picker and the next star.
    expect(perPress).toEqual([]);
    read.refused(new Error("offline"), input);
    expect(onFailed.mock.calls[0]![0]).toContain(words);
  });
});
