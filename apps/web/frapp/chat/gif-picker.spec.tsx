import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GifResult } from "@repo/hooks";
import { GIF_PICKER_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({
  autoplay: true,
  results: [] as GifResult[],
}));
vi.mock("@repo/hooks", () => ({
  useAutoplayGifs: () => state.autoplay,
  useGifSearch: () => ({
    results: state.results,
    isLoading: false,
    isSearching: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useGifFavorites: () => ({
    favorites: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isStarred: () => false,
  }),
  useToggleGifFavorite: () => ({ mutate: vi.fn() }),
}));

import { GifPicker } from "./gif-picker";

// A search result as `useGifSearch` maps the API's answer.
function gif(id: string, title: string): GifResult {
  return {
    id,
    title,
    preview: { url: `https://gifs.test/${id}.webp`, width: 200, height: 150 },
    full: { url: `https://gifs.test/${id}-full.webp`, width: 400, height: 300 },
    token: `signed-${id}`,
  };
}

afterEach(() => {
  cleanup();
  state.autoplay = true;
  state.results = [];
});

function openPicker() {
  const onPick = vi.fn();
  render(
    <GifPicker
      anchor={<button type="button">GIF</button>}
      open
      onOpenChange={vi.fn()}
      provider="KLIPY"
      onPick={onPick}
    />,
  );
  return { onPick };
}

/** The new look's web GIF picker and Play GIFs automatically (#6817). */
describe("GifPicker tiles", () => {
  it("play on sight with the switch on", () => {
    state.results = [gif("a", "Wave")];
    openPicker();
    const tile = screen.getByRole("button", {
      name: GIF_PICKER_WORDS.send("Wave"),
    });
    expect(tile.querySelector("img")).toHaveAttribute(
      "src",
      "https://gifs.test/a.webp",
    );
    expect(tile.querySelector('[data-slot="gif-still"]')).toBeNull();
  });

  it("hold still with the switch off, play while hovered or focused, and still send on a click", () => {
    state.autoplay = false;
    state.results = [gif("a", "Wave")];
    const { onPick } = openPicker();
    const tile = screen.getByRole("button", {
      name: GIF_PICKER_WORDS.send("Wave"),
    });
    expect(tile.querySelector('[data-slot="gif-still"]')).not.toBeNull();
    expect(tile.querySelector("img")).toBeNull();
    // A tap sends, so the tile carries no GIF mark.
    expect(tile.querySelector('[data-slot="gif-badge"]')).toBeNull();

    fireEvent.pointerEnter(tile);
    expect(tile.querySelector("img")).toHaveAttribute(
      "src",
      "https://gifs.test/a.webp",
    );
    fireEvent.pointerLeave(tile);
    expect(tile.querySelector("img")).toBeNull();
    fireEvent.focus(tile);
    expect(tile.querySelector("img")).not.toBeNull();

    fireEvent.click(tile);
    expect(onPick).toHaveBeenCalledWith(state.results[0]);
  });
});
