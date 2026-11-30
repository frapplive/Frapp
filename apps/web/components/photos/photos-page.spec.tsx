import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setAddress } from "@/tests/address-search-params";

const state = vi.hoisted(() => ({
  albums: {
    data: undefined as unknown,
    isPending: false,
    isError: false,
    error: null as unknown,
  },
  refetch: vi.fn(() => Promise.resolve()),
  deleteAlbum: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePhotoAlbums: () => ({
    ...state.albums,
    isFetching: false,
    fetchStatus: "idle",
    refetch: state.refetch,
  }),
  useDeletePhotoAlbum: () => ({
    mutateAsync: state.deleteAlbum,
    isPending: false,
  }),
  useCreatePhotoAlbum: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdatePhotoAlbum: () => ({ mutateAsync: vi.fn(), isPending: false }),
  usePhotoAlbum: () => ({
    data: undefined,
    isPending: true,
    isError: false,
    refetch: vi.fn(),
  }),
  useRemoveAlbumPhoto: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAlbumUploadTickets: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
  useAddAlbumPhotos: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
}));

vi.mock("@/lib/hooks/use-tenant-kind", () => ({
  useTenantKind: () => "chapter",
}));

const { PhotosPage } = await import("./photos-page");

const album = (
  id: string,
  title: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  title,
  photo_count: 12,
  cover: {
    url: `https://storage.test/${id}.jpg`,
    preview_url: null,
    width: 100,
    height: 100,
    thumbhash: null,
  },
  created_by: "someone",
  can_edit: false,
  created_at: "2026-11-29T12:00:00Z",
  updated_at: "2026-11-29T12:00:00Z",
  ...extra,
});

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PhotosPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.albums = {
    data: [album("a", "Spring formal"), album("b", "Big little reveal")],
    isPending: false,
    isError: false,
    error: null,
  };
  state.deleteAlbum.mockReset();
  setAddress("/photos");
});

describe("the Photos page", () => {
  it("lays the albums out as covers with their title and count, newest first as read", () => {
    renderPage();
    const tiles = screen.getAllByRole("listitem");
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "Spring formal12 photos",
      "Big little reveal12 photos",
    ]);
    expect(
      screen.getByRole("button", { name: "New album" }),
    ).toBeInTheDocument();
  });

  it("draws the grid's shape while the albums load", () => {
    state.albums = { ...state.albums, data: undefined, isPending: true };
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Loading albums");
    expect(screen.queryByText("No albums yet")).toBeNull();
  });

  it("keeps the grid when the chapter has none, with New album where the first cover goes", () => {
    state.albums = { ...state.albums, data: [] };
    renderPage();
    expect(screen.getByText("No albums yet")).toBeInTheDocument();
    const [first] = screen.getAllByRole("listitem");
    expect(
      within(first!).getByRole("button", { name: "New album" }),
    ).toBeInTheDocument();
  });

  it("says what failed in plain words and offers a retry", async () => {
    state.albums = {
      ...state.albums,
      data: undefined,
      isError: true,
      error: new TypeError("Failed to fetch"),
    };
    renderPage();
    expect(screen.getByText("Couldn't load Photos")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("gives a cover a menu only for its creator or an officer", () => {
    state.albums = {
      ...state.albums,
      data: [
        album("a", "Spring formal", { can_edit: true }),
        album("b", "Big little reveal"),
      ],
    };
    renderPage();
    expect(
      screen.getByRole("button", { name: "More for Spring formal" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for Big little reveal" }),
    ).toBeNull();
  });

  it("offers Rename, then Delete album last, and confirms the delete", async () => {
    state.albums = {
      ...state.albums,
      data: [album("a", "Spring formal", { can_edit: true })],
    };
    state.deleteAlbum.mockResolvedValue("a");
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    const items = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(items).toEqual(["Rename", "Delete album"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete album" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Delete Spring formal?");
    expect(state.deleteAlbum).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete album" }),
    );
    expect(state.deleteAlbum).toHaveBeenCalledWith("a");
  });

  it("opens an album in the address, so Back closes it", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: /Spring formal/ }),
    );
    expect(window.location.search).toBe("?album=a");
  });

  it("opens Add photos in the album's own docked panel, never a second one over it", () => {
    // The shell's tool column, where docked panels land: two docked panels
    // there each hid the other (#6263).
    const column = document.createElement("div");
    column.setAttribute("data-tool-column", "");
    document.body.append(column);
    try {
      setAddress("/photos?album=a&panel=add");
      renderPage();
      const docked = column.querySelectorAll("[data-docked-panel]");
      expect(docked).toHaveLength(1);
      const panel = docked[0] as HTMLElement;
      expect(panel.style.visibility).toBe("");
      expect(
        within(panel).getByRole("heading", { name: "Add photos" }),
      ).toBeInTheDocument();
      expect(
        within(panel).getByRole("button", { name: "Back to Spring formal" }),
      ).toBeInTheDocument();
    } finally {
      column.remove();
    }
  });

  it("says an album the address names is gone, and drops it from the address", async () => {
    setAddress("/photos?album=gone");
    renderPage();
    expect(
      await screen.findByText("This album was deleted."),
    ).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});
