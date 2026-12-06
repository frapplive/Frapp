import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GifResult } from "@repo/hooks";

const state = vi.hoisted(() => ({
  results: [] as GifResult[],
  searchError: false,
  searchLoading: false,
  queries: [] as { query: string; enabled: boolean }[],
  favorites: [] as GifResult[],
  favoritesError: false,
  starred: new Set<string>(),
  toggles: [] as { id: string; starred: boolean }[],
  failToggle: false,
  toasts: [] as string[],
  fetchNextPage: vi.fn(),
  haptics: 0,
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/haptics", async () => ({
  ...(await vi.importActual<typeof import("@/lib/haptics")>("@/lib/haptics")),
  pressHaptic: () => {
    state.haptics += 1;
  },
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useGifSearch: (query: string, enabled: boolean) => {
    state.queries.push({ query, enabled });
    return {
      results: state.results,
      isLoading: state.searchLoading,
      isSearching: false,
      isError: state.searchError,
      hasNextPage: true,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      fetchNextPage: state.fetchNextPage,
      refetch: vi.fn(),
    };
  },
  useGifFavorites: () => ({
    favorites: state.favorites,
    isLoading: false,
    isError: state.favoritesError,
    refetch: vi.fn(),
    isStarred: (id: string) => state.starred.has(id),
  }),
  useToggleGifFavorite: () => ({
    mutate: (
      { gif, starred }: { gif: GifResult; starred: boolean },
      options: { onError: (error: unknown) => void },
    ) => {
      state.toggles.push({ id: gif.id, starred });
      if (state.failToggle) options.onError(new Error("nope"));
    },
  }),
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import { GIF_PICKER_WORDS } from "@repo/validation";
import { size } from "@/frapp/theme";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { GifPicker, gifColumns, gifTileHeight } from "./gif-picker";

function gif(id: string, width = 200, height = 200, title = ""): GifResult {
  return {
    id,
    title,
    preview: { url: `https://gifs.test/${id}.webp`, width, height },
    full: { url: `https://gifs.test/${id}-full.webp`, width, height },
  } as unknown as GifResult;
}

/**
 * The phone's GIF sheet (#6995, step 4g): web's picker, with a Search |
 * Favorites switch, two columns, a tap to send and press and hold to star.
 */
describe("the GIF picker on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.results = [gif("a", 200, 100, "Wave"), gif("b"), gif("c")];
    state.searchError = false;
    state.searchLoading = false;
    state.queries = [];
    state.favorites = [];
    state.favoritesError = false;
    state.starred = new Set();
    state.toggles = [];
    state.failToggle = false;
    state.toasts = [];
    state.fetchNextPage.mockClear();
    state.haptics = 0;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (onPick = vi.fn(), onClose = vi.fn()) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <GifPicker
            open
            onClose={onClose}
            provider="KLIPY"
            onPick={onPick}
          />
        </FrappUi>,
      );
    });
    return { onPick, onClose };
  };
  const byLabel = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" && node.props.accessibilityLabel === label,
    );
  const press = async (label: string, how: "onPress" | "onLongPress" = "onPress") => {
    const [node] = byLabel(label);
    expect(node, label).toBeDefined();
    await act(async () => node!.props[how]?.({ nativeEvent: {} }));
  };

  it("opens on Search, with trending GIFs under the provider's field", async () => {
    await draw();
    expect(byLabel(GIF_PICKER_WORDS.field("KLIPY"))).not.toHaveLength(0);
    expect(byLabel(GIF_PICKER_WORDS.send("Wave"))).toHaveLength(1);
    expect(byLabel(GIF_PICKER_WORDS.send(""))).toHaveLength(2);
    // A blank query is trending; the search runs while its side is shown.
    expect(state.queries.at(-1)).toEqual({ query: "", enabled: true });
  });

  it("sends a GIF with one tap, and closes", async () => {
    const { onPick, onClose } = await draw();
    await press(GIF_PICKER_WORDS.send("Wave"));
    expect(onClose).toHaveBeenCalled();
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
  });

  it("stars a GIF on press and hold, with a tap you can feel, and shows the star only once starred", async () => {
    await draw();
    const starOn = () =>
      tree!.root.findAll(
        (node) => typeof node.type !== "string" && node.props.name === "starred",
      );
    expect(starOn()).toHaveLength(0);
    await press(GIF_PICKER_WORDS.send("Wave"), "onLongPress");
    expect(state.toggles).toEqual([{ id: "a", starred: true }]);
    expect(state.haptics).toBe(1);

    state.starred = new Set(["a"]);
    await act(async () => {
      tree!.update(
        <FrappUi>
          <GifPicker open onClose={vi.fn()} provider="KLIPY" onPick={vi.fn()} />
        </FrappUi>,
      );
    });
    expect(starOn()).toHaveLength(1);
    const [wave] = byLabel(GIF_PICKER_WORDS.send("Wave"));
    expect(wave!.props.accessibilityState).toEqual({ selected: true });
    expect(wave!.props.accessibilityActions).toEqual([
      { name: "star", label: GIF_PICKER_WORDS.unstar },
    ]);
    await act(async () => wave!.props.onLongPress());
    expect(state.toggles.at(-1)).toEqual({ id: "a", starred: false });
  });

  it("says when a star didn't take", async () => {
    state.failToggle = true;
    await draw();
    await press(GIF_PICKER_WORDS.send("Wave"), "onLongPress");
    expect(state.toasts[0]).toMatch(
      new RegExp(`^${GIF_PICKER_WORDS.starFailed}\\. `),
    );
  });

  it("switches to Favorites, which lists the starred GIFs or says there are none", async () => {
    await draw();
    await press(GIF_PICKER_WORDS.favorites);
    expect(screenText(tree!)).toContain(GIF_PICKER_WORDS.noFavorites);
    // The search isn't asked while Favorites is shown.
    expect(state.queries.at(-1)?.enabled).toBe(false);
    expect(byLabel(GIF_PICKER_WORDS.field("KLIPY"))).toHaveLength(0);

    state.favorites = [gif("kept", 200, 200, "Kept")];
    await act(async () => {
      tree!.update(
        <FrappUi>
          <GifPicker open onClose={vi.fn()} provider="KLIPY" onPick={vi.fn()} />
        </FrappUi>,
      );
    });
    expect(byLabel(GIF_PICKER_WORDS.send("Kept"))).toHaveLength(1);
  });

  it("says when GIFs didn't load, and when a search matches nothing", async () => {
    state.searchError = true;
    state.results = [];
    await draw();
    expect(screenText(tree!)).toContain(GIF_PICKER_WORDS.failed);

    state.searchError = false;
    await act(async () => {
      tree!.update(
        <FrappUi>
          <GifPicker open onClose={vi.fn()} provider="KLIPY" onPick={vi.fn()} />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain(GIF_PICKER_WORDS.noMatch(""));
  });

  it("asks for the next page near the list's foot, once", async () => {
    await draw();
    const list = tree!.root.findAll(
      (node) => node.type === ("ScrollView" as never) && !!node.props.onScroll,
    )[0]!;
    const near = {
      nativeEvent: {
        contentOffset: { y: 900 },
        contentSize: { height: 1000 },
        layoutMeasurement: { height: 80 },
      },
    };
    act(() => list.props.onScroll(near));
    act(() => list.props.onScroll(near));
    expect(state.fetchNextPage).toHaveBeenCalledTimes(1);
  });
});

describe("the GIF columns", () => {
  it("holds a tile between a row's height and one and a half photos'", () => {
    expect(gifTileHeight(gif("wide", 400, 10), 180)).toBe(size.row);
    expect(gifTileHeight(gif("tall", 10, 400), 180)).toBe(size.photo * 1.5);
    expect(gifTileHeight(gif("square", 100, 100), 180)).toBe(180);
  });

  it("puts each GIF in the shorter column, so the two stay level", () => {
    const columns = gifColumns(
      [gif("tall", 10, 400), gif("one"), gif("two"), gif("three")],
      120,
    );
    expect(columns.map((column) => column.map((g) => g.id))).toEqual([
      ["tall", "three"],
      ["one", "two"],
    ]);
  });
});

