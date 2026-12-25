import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { openedFrom } from "@/tests/opened-from";
import { setAddress } from "@/tests/address-search-params";

const state = vi.hoisted(() => ({
  albums: {
    data: undefined as unknown,
    isPending: false,
    isError: false,
    error: null as unknown,
  },
  replace: vi.fn(),
  refetch: vi.fn(() => Promise.resolve()),
  deleteAlbum: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  albumRead: {
    data: undefined as unknown,
    isPending: true,
    isError: false,
    error: null as unknown,
  },
  kind: "chapter" as "chapter" | "council",
  push: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePhotoAlbums: (options?: { enabled?: boolean }) =>
    options?.enabled === false
      ? { data: undefined, isPending: true, isError: false, error: null }
      : {
          ...state.albums,
          isFetching: false,
          fetchStatus: "idle",
          refetch: state.refetch,
        },
  useDeletePhotoAlbum: () => ({ mutateAsync: state.deleteAlbum }),
  useCreatePhotoAlbum: () => ({ mutateAsync: state.create, isPending: false }),
  useUpdatePhotoAlbum: () => ({ mutateAsync: state.update, isPending: false }),
  usePhotoAlbum: () => ({
    ...state.albumRead,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useRemoveAlbumPhoto: () => ({ mutateAsync: state.remove }),
  useAlbumUploadTickets: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
  useAddAlbumPhotos: () => ({ mutateAsync: vi.fn() }),
  useAlbumSourceChannels: () => ({ data: [], isError: false }),
  useChannelPhotos: () => ({ isPending: true }),
}));

vi.mock("next/navigation", async () => ({
  usePathname: () => "/photos",
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));

vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: ["*"], enabledModules: {}, kind: state.kind },
  }),
}));

const { PhotosPage } = await import("./photos-page");

const cover = (id: string) => ({
  url: `https://storage.test/${id}.jpg`,
  preview_url: null,
  width: 100,
  height: 100,
  thumbhash: null,
});

const album = (
  id: string,
  title: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  title,
  photo_count: 12,
  cover: cover(id),
  cover_photo_id: `${id}-p1`,
  created_by: "someone",
  can_edit: false,
  created_at: "2026-11-29T12:00:00Z",
  updated_at: "2026-11-29T12:00:00Z",
  ...extra,
});

const photo = (id: string, source = "upload") => ({
  ...cover(id),
  id,
  source,
  added_by: "someone",
  channel_id: null,
  message_id: null,
  created_at: "2026-11-29T12:00:00Z",
});

const fullAlbum = (extra: Record<string, unknown> = {}) => ({
  id: "a",
  title: "Spring formal",
  cover_photo_id: "p1",
  cover_chosen: false,
  created_by: "someone",
  can_edit: false,
  photos: [photo("p1"), photo("p2", "chat"), photo("p3")],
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
  state.create.mockReset();
  state.update.mockReset().mockResolvedValue({});
  state.remove.mockReset().mockResolvedValue({});
  state.refetch.mockClear();
  state.push.mockClear();
  state.kind = "chapter";
  state.albumRead = {
    data: undefined,
    isPending: true,
    isError: false,
    error: null,
  };
  setAddress("/photos");
});

describe("Photos in the new Frapp (#7694)", () => {
  it("lays the albums out as covers with their title and count, newest first as read", () => {
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "Photos" }),
    ).toBeInTheDocument();
    const tiles = screen.getAllByRole("listitem");
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "Spring formal12 photos",
      "Big little reveal12 photos",
    ]);
    expect(screen.getAllByRole("button", { name: "New album" })).toHaveLength(
      1,
    );
  });

  it("searches the albums by title, and says a miss in one line", async () => {
    renderPage();
    const search = screen.getByPlaceholderText("Search 2 albums");
    await userEvent.type(search, "big");
    expect(
      screen.getAllByRole("listitem").map((tile) => tile.textContent),
    ).toEqual(["Big little reveal12 photos"]);
    await userEvent.clear(search);
    await userEvent.type(search, "banquet");
    expect(screen.getByText('Nothing for "banquet"')).toBeInTheDocument();
  });

  it("draws the grid's shape while the albums load", () => {
    state.albums = { ...state.albums, data: undefined, isPending: true };
    renderPage();
    expect(
      screen.getByRole("status", { name: "Loading albums" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_PLACES.photos.line)).toBeNull();
  });

  it("offers an empty chapter its first album, with one New album on the page", () => {
    state.albums = { ...state.albums, data: [] };
    renderPage();
    expect(screen.getByText(EMPTY_PLACES.photos.line)).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getAllByRole("button", { name: "New album" })).toHaveLength(
      1,
    );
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
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("reads nothing for a council, which has no albums", () => {
    state.kind = "council";
    renderPage();
    // The gate moves a council on; until then nothing is read or drawn.
    expect(screen.queryByText("Spring formal")).toBeNull();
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
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Rename", "Delete album"]);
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

  it("opens an album in the address, in place of the grid", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: /Spring formal/ }),
    );
    expect(window.location.search).toBe("?album=a");
    expect(
      screen.getByRole("button", { name: "Back to Photos" }),
    ).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Search 2 albums")).toBeNull();
  });

  it("goes back to the page that opened the album, and names it (#8669)", async () => {
    openedFrom("album=a", "/chat?channel=c1");
    setAddress("/photos?album=a");
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Back to Chat" }));
    expect(state.replace).toHaveBeenCalledWith("/chat?channel=c1");
  });

  it("says an album the address names is gone, and drops it from the address", async () => {
    setAddress("/photos?album=gone");
    renderPage();
    expect(
      await screen.findByText("This album was deleted."),
    ).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("makes a new album from its title, then opens it on Add photos", async () => {
    state.create.mockImplementation(async (title: string) => {
      const made = album("new", title);
      state.albums = {
        ...state.albums,
        data: [made, ...(state.albums.data as unknown[])],
      };
      return made;
    });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "New album" }));
    const dialog = await screen.findByRole("dialog");
    const create = within(dialog).getByRole("button", { name: "Create album" });
    const field = within(dialog).getByLabelText("Album title");

    // No title, or only spaces, makes nothing.
    expect(create).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(field, "   {Enter}");
    expect(state.create).not.toHaveBeenCalled();

    await userEvent.clear(field);
    await userEvent.type(field, "  Rush week ");
    await userEvent.click(create);
    expect(state.create).toHaveBeenCalledWith("Rush week");
    expect(window.location.search).toBe("?album=new&panel=add");
    expect(
      await screen.findByRole("button", { name: "Back to Rush week" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Upload" })).toBeChecked();
  });

  it("renames only to a new title", async () => {
    state.albums = {
      ...state.albums,
      data: [album("a", "Spring formal", { can_edit: true })],
    };
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Album title");
    expect(field).toHaveValue("Spring formal");
    await userEvent.type(field, "{Enter}");
    expect(state.update).not.toHaveBeenCalled();

    await userEvent.clear(field);
    await userEvent.type(field, "Spring formal 2026");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Rename" }),
    );
    expect(state.update).toHaveBeenCalledWith({
      id: "a",
      title: "Spring formal 2026",
    });
  });
});

describe("an album (#7694)", () => {
  it("draws its title, count and photos, with Add photos for every member and no album menu for a reader", () => {
    state.albumRead = {
      data: fullAlbum(),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    expect(screen.getByText("3 photos")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /^Photo \d of 3$/ }),
    ).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: "Add photos" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for Spring formal" }),
    ).toBeNull();
  });

  it("gives every member Copy Image and Download on a photo (#8634)", async () => {
    vi.stubGlobal("ClipboardItem", class {});
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { write: vi.fn() },
    });
    try {
      state.albumRead = {
        data: fullAlbum(),
        isPending: false,
        isError: false,
        error: null,
      };
      setAddress("/photos?album=a");
      renderPage();
      fireEvent.contextMenu(
        screen.getByRole("button", { name: "Photo 2 of 3" }),
      );
      expect(
        screen.getAllByRole("menuitem").map((item) => item.textContent),
      ).toEqual(["Copy Image", "Download"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says an empty album in one line", () => {
    state.albumRead = {
      data: fullAlbum({ photos: [] }),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    expect(screen.getByText(EMPTY_PLACES.album.line)).toBeInTheDocument();
    expect(screen.queryByText("0 photos")).toBeNull();
  });

  it("gives its creator Rename, Change cover and Delete album, and a photo Make cover and Remove", async () => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true }),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Rename", "Change cover", "Delete album"]);
    await userEvent.keyboard("{Escape}");

    await userEvent.click(
      screen.getByRole("button", { name: "More for Photo 2 of 3" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Download", "Make cover", "Remove from album"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Remove from album" }),
    );
    const dialog = await screen.findByRole("dialog");
    // A photo pulled from chat stays in chat.
    expect(dialog).toHaveTextContent("It stays in chat.");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove" }),
    );
    expect(state.remove).toHaveBeenCalledWith({ albumId: "a", photoId: "p2" });
  });

  it("changes the cover by a pick: the next photo pressed is the cover", async () => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true }),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change cover" }),
    );
    expect(screen.getByText("Pick a photo for the cover.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Photo 3 of 3" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "a",
      cover_photo_id: "p3",
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a photo large, steps with the arrow keys and wraps, and offers Download", async () => {
    state.albumRead = {
      data: fullAlbum(),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Photo 3 of 3" }));
    const viewer = await screen.findByRole("dialog", { name: "Spring formal" });
    expect(within(viewer).getByText("3 of 3")).toBeInTheDocument();
    expect(
      within(viewer).getByRole("link", { name: "Download" }),
    ).toHaveAttribute("href", "https://storage.test/p3.jpg");
    await userEvent.keyboard("{ArrowRight}");
    expect(within(viewer).getByText("1 of 3")).toBeInTheDocument();
    await userEvent.keyboard("{ArrowLeft}");
    expect(within(viewer).getByText("3 of 3")).toBeInTheDocument();
  });

  it("says an album deleted elsewhere is gone when its own read 404s, and closes it", async () => {
    state.albumRead = {
      data: undefined,
      isPending: false,
      isError: true,
      error: { statusCode: 404, message: "Album not found" },
    };
    setAddress("/photos?album=a");
    renderPage();
    expect(
      await screen.findByText("This album was deleted."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this album")).toBeNull();
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("closes the album its own menu deleted, back to Photos", async () => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true }),
      isPending: false,
      isError: false,
      error: null,
    };
    state.deleteAlbum.mockResolvedValue("a");
    setAddress("/photos");
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: /Spring formal/ }),
    );
    expect(window.location.search).toBe("?album=a");
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete album" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete album" }),
    );
    expect(state.deleteAlbum).toHaveBeenCalledWith("a");
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.queryByText("This album was deleted.")).toBeNull();
  });

  it("hides each photo's menu while a cover is being picked", async () => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true }),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    expect(
      screen.getByRole("button", { name: "More for Photo 2 of 3" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change cover" }),
    );
    expect(
      screen.queryByRole("button", { name: "More for Photo 2 of 3" }),
    ).toBeNull();
  });

  it("holds Change cover while there is only one photo to pick", async () => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true, photos: [photo("p1")] }),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Change cover" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("steps by a sideways swipe on the open photo", async () => {
    state.albumRead = {
      data: fullAlbum(),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Photo 1 of 3" }));
    const viewer = await screen.findByRole("dialog", { name: "Spring formal" });
    const surface = within(viewer).getByTestId("media-viewer-stage");
    fireEvent.pointerDown(surface, { clientX: 300, clientY: 100 });
    fireEvent.pointerUp(surface, { clientX: 150, clientY: 110 });
    expect(within(viewer).getByText("2 of 3")).toBeInTheDocument();
  });
});
