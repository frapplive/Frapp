import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GifFavoriteMenuItem } from "./gif-favorite-menu-item";

// Add GIF to favorites in a GIF message's More menu: Add or Remove by the
// member's favorites, starring by the message.

const state = vi.hoisted(() => ({
  visible: true,
  starred: false,
  toggle: vi.fn(),
  toast: vi.fn(),
  onError: undefined as undefined | ((error: Error, starring: boolean) => void),
  args: [] as unknown[],
}));

vi.mock("@/lib/hooks/use-toast", () => ({
  toast: state.toast,
  useToast: () => ({ toast: state.toast }),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMessageGifFavorite: (
    messageId: string,
    gif: unknown,
    onError: (error: Error, starring: boolean) => void,
  ) => {
    state.args = [messageId, gif];
    state.onError = onError;
    return {
      visible: state.visible,
      starred: state.starred,
      toggle: state.toggle,
    };
  },
}));

const gif = {
  provider: "klipy",
  id: "dance",
  title: "Happy dance",
  url: "https://static.klipy.com/dance.gif",
  width: 498,
  height: 280,
};

function renderItem(target = gif) {
  render(
    <DropdownMenu open modal={false}>
      <DropdownMenuTrigger>More</DropdownMenuTrigger>
      <DropdownMenuContent>
        <GifFavoriteMenuItem messageId="m1" gif={target} />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
}

beforeEach(() => {
  state.visible = true;
  state.starred = false;
  state.toggle.mockReset();
  state.toast.mockReset();
});
afterEach(cleanup);

describe("GifFavoriteMenuItem", () => {
  it("adds this message's GIF, and toasts the server's reason when refused", () => {
    renderItem();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Add GIF to favorites" }),
    );
    expect(state.toggle).toHaveBeenCalled();
    expect(state.args).toEqual(["m1", gif]);
    state.onError!(new Error("You can keep up to 200"), true);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Couldn't add to favorites",
        description: "You can keep up to 200",
      }),
    );
  });

  it("offers Remove for a favorite", () => {
    state.starred = true;
    renderItem();
    expect(
      screen.getByRole("menuitem", { name: "Remove GIF from favorites" }),
    ).toBeTruthy();
  });

  it("is absent when the hook says not to show it", () => {
    state.visible = false;
    renderItem();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
