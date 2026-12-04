/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FrappThemeProvider } from "@/lib/theme";

// Add GIF to favorites on a GIF message's long press: it reads the member's
// favorites to say Add or Remove, and stars by the message.

const state = vi.hoisted(() => ({
  available: true,
  provider: "KLIPY",
  favorites: [] as { id: string }[],
  mutate: vi.fn(),
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useGifAvailability: () => ({
      available: state.available,
      provider: state.provider,
    }),
    useGifFavorites: () => ({ favorites: state.favorites }),
    useToggleMessageGifFavorite: () => ({ mutate: state.mutate }),
  };
});

vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, MUTED_GOLD_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(MUTED_GOLD_BRANDING);
});

import { GifFavoriteRow } from "./gif-favorite-row";
import { ListRow } from "@/components/list-section";

const gif = {
  provider: "klipy",
  id: "dance",
  title: "Happy dance",
  url: "https://static.klipy.com/dance.gif",
  width: 498,
  height: 280,
};

function render(target = gif): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <GifFavoriteRow messageId="m1" gif={target} />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

beforeEach(() => {
  state.available = true;
  state.favorites = [];
  state.mutate.mockReset();
  vi.spyOn(Alert, "alert").mockImplementation(() => {});
});

describe("GifFavoriteRow", () => {
  it("adds by the message when the GIF isn't a favorite yet", () => {
    const row = render().root.findByType(ListRow);
    expect(row.props.label).toBe("Add GIF to favorites");
    act(() => row.props.onPress());
    expect(state.mutate).toHaveBeenCalledWith(
      { messageId: "m1", gif, starred: true },
      expect.anything(),
    );
  });

  it("offers Remove once it is one", () => {
    state.favorites = [{ id: "dance" }];
    const row = render().root.findByType(ListRow);
    expect(row.props.label).toBe("Remove GIF from favorites");
    act(() => row.props.onPress());
    expect(state.mutate.mock.calls[0]![0]).toMatchObject({ starred: false });
  });

  it("says why when the server refuses", () => {
    const row = render().root.findByType(ListRow);
    act(() => row.props.onPress());
    act(() =>
      state.mutate.mock.calls[0]![1].onError(
        new Error("You can keep up to 200"),
      ),
    );
    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't add to favorites",
      "You can keep up to 200",
    );
  });

  it("draws nothing where GIFs aren't set up, or for another provider's GIF", () => {
    state.available = false;
    expect(render().root.findAllByType(ListRow)).toHaveLength(0);
    state.available = true;
    expect(
      render({ ...gif, provider: "tenor" }).root.findAllByType(ListRow),
    ).toHaveLength(0);
  });
});
