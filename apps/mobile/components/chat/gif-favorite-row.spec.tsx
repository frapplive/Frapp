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
  visible: true,
  starred: false,
  toggle: vi.fn(),
  onError: undefined as undefined | ((error: Error, starring: boolean) => void),
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useMessageGifFavorite: (
      _messageId: string,
      _gif: unknown,
      onError: (error: Error, starring: boolean) => void,
    ) => {
      state.onError = onError;
      return {
        visible: state.visible,
        starred: state.starred,
        toggle: state.toggle,
      };
    },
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
  state.visible = true;
  state.starred = false;
  state.toggle.mockReset();
  vi.spyOn(Alert, "alert").mockImplementation(() => {});
});

describe("GifFavoriteRow", () => {
  it("adds when the GIF isn't a favorite yet", () => {
    const row = render().root.findByType(ListRow);
    expect(row.props.label).toBe("Add GIF to favorites");
    act(() => row.props.onPress());
    expect(state.toggle).toHaveBeenCalled();
  });

  it("offers Remove once it is one", () => {
    state.starred = true;
    const row = render().root.findByType(ListRow);
    expect(row.props.label).toBe("Remove GIF from favorites");
  });

  it("says why when the server refuses", () => {
    render();
    act(() => state.onError!(new Error("You can keep up to 200"), true));
    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't add to favorites",
      "You can keep up to 200",
    );
  });

  it("draws nothing when the hook says not to show it", () => {
    state.visible = false;
    expect(render().root.findAllByType(ListRow)).toHaveLength(0);
  });
});
