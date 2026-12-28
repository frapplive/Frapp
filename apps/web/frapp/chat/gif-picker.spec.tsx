import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GifResult } from "@repo/hooks/use-gifs";
import { GIF_PICKER_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({
  autoplay: true,
  results: [] as GifResult[],
  more: {} as Record<string, boolean>,
  loadMore: vi.fn(),
}));
vi.mock("@repo/hooks/autoplay-gifs", () => ({
  useAutoplayGifs: () => state.autoplay,
}));
vi.mock("@repo/hooks/use-gifs", () => ({
  useGifSearch: () => ({
    results: state.results,
    isLoading: false,
    isSearching: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: state.loadMore,
    refetch: vi.fn(),
    ...state.more,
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
  state.more = {};
  state.loadMore.mockReset();
  vi.unstubAllGlobals();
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
    expect(tile.querySelector(".ui-picture-mark-frame")).toBeNull();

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

/** The list's foot, which asks for the next page as it comes near. */
describe("GifPicker's next page", () => {
  const watch = () => {
    const seen: { reach: () => void; root: unknown }[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(
          tell: (entries: { isIntersecting: boolean }[]) => void,
          { root }: { root?: unknown },
        ) {
          seen.push({ reach: () => tell([{ isIntersecting: true }]), root });
        }
        observe() {}
        disconnect() {}
      },
    );
    return seen;
  };

  it("loads as the foot comes near the end of the list's own box", () => {
    const seen = watch();
    state.results = [gif("a", "Wave")];
    state.more = { hasNextPage: true };
    openPicker();
    const { reach, root } = seen.at(-1)!;
    const tile = screen.getByRole("button", {
      name: GIF_PICKER_WORDS.send("Wave"),
    });
    expect((root as Element).contains(tile)).toBe(true);
    expect(state.loadMore).not.toHaveBeenCalled();
    reach();
    expect(state.loadMore).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["there is none", {}],
    ["one is loading", { hasNextPage: true, isFetchingNextPage: true }],
  ])("asks for nothing while %s", (_, more) => {
    const seen = watch();
    state.results = [gif("a", "Wave")];
    state.more = more;
    openPicker();
    expect(seen).toHaveLength(0);
  });

  it("waits for its button once a page failed", () => {
    const seen = watch();
    state.results = [gif("a", "Wave")];
    state.more = { hasNextPage: true, isFetchNextPageError: true };
    openPicker();
    expect(seen).toHaveLength(0);
    fireEvent.click(
      screen.getByRole("button", { name: GIF_PICKER_WORDS.moreFailed }),
    );
    expect(state.loadMore).toHaveBeenCalledTimes(1);
  });
});
