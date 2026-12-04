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
  available: true,
  favorites: [] as { id: string }[],
  mutate: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: state.toast }),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGifAvailability: () => ({
    available: state.available,
    provider: "KLIPY",
  }),
  useGifFavorites: () => ({ favorites: state.favorites }),
  useToggleMessageGifFavorite: () => ({ mutate: state.mutate }),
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
  state.available = true;
  state.favorites = [];
  state.mutate.mockReset();
  state.toast.mockReset();
});
afterEach(cleanup);

describe("GifFavoriteMenuItem", () => {
  it("adds by the message, and toasts the reason when refused", () => {
    renderItem();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Add GIF to favorites" }),
    );
    expect(state.mutate).toHaveBeenCalledWith(
      { messageId: "m1", gif, starred: true },
      expect.anything(),
    );
    state.mutate.mock.calls[0]![1].onError(new Error("You can keep up to 200"));
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Couldn't add to favorites",
        description: "You can keep up to 200",
      }),
    );
  });

  it("offers Remove for a favorite", () => {
    state.favorites = [{ id: "dance" }];
    renderItem();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Remove GIF from favorites" }),
    );
    expect(state.mutate.mock.calls[0]![0]).toMatchObject({ starred: false });
  });

  it("is absent where GIFs aren't set up, or for another provider's GIF", () => {
    state.available = false;
    renderItem();
    expect(screen.queryByRole("menuitem")).toBeNull();
    cleanup();
    state.available = true;
    renderItem({ ...gif, provider: "tenor" });
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
