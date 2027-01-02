import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import type { PhotoAlbum } from "@repo/hooks";
import { GateOpenProvider } from "@repo/hooks/kept-gate";
import {
  KeptShellContextProvider,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { pickedFiles } from "@repo/hooks/picked-files";
import { EMPTY_PLACES, PHOTOS_COPY } from "@repo/validation";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { Link } from "@repo/ui/web/page-move";
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { setAddress } from "@/tests/address-search-params";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { albumPhoto, listedAlbum, openedAlbum } from "@/tests/photo-albums";

const state = vi.hoisted(() => ({
  albums: {
    data: undefined as unknown,
    isPending: false,
    isError: false,
    error: null as unknown,
  },
  refetch: vi.fn(() => Promise.resolve()),
  fetching: false,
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
}));

// Where the album reads live, so the shared Change cover gets these too.
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  usePhotoAlbums: ({ enabled = true }: { enabled?: boolean } = {}) => ({
    ...state.albums,
    ...(enabled ? null : { data: undefined, isPending: true }),
    isFetching: state.fetching,
    fetchStatus: "idle",
    refetch: state.refetch,
  }),
  useListedAlbum: () => undefined,
  useDeletePhotoAlbum: () => ({ mutateAsync: state.deleteAlbum }),
  useCreatePhotoAlbum: () => ({ mutateAsync: state.create, isPending: false }),
  useUpdatePhotoAlbum: () => ({ mutateAsync: state.update, isPending: false }),
  usePhotoAlbum: () => ({
    ...state.albumRead,
    isFetching: false,
    refetch: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    nameFor: () => null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useRemoveAlbumPhoto: () => ({ mutateAsync: state.remove }),
  useAlbumUploadTickets: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
  useAddAlbumPhotos: () => ({ mutateAsync: vi.fn() }),
  useAlbumSourceChannels: () => ({ data: [], isError: false }),
  useChannelPhotos: () => ({ isPending: true }),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: ["*"], enabledModules: {}, kind: state.kind },
  }),
}));

const { PhotosPage } = await import("./photos-page");

const album = listedAlbum;

/** An opened album whose middle photo was pulled from chat. */
const fullAlbum = (extra: Partial<PhotoAlbum> = {}) =>
  openedAlbum({
    photos: [
      albumPhoto("p1"),
      albumPhoto("p2", { source: "chat" }),
      albumPhoto("p3"),
    ],
    ...extra,
  });

/** The page in the shell, at the address set; a chat links to an album. */
function renderPage() {
  return inShell({
    at: window.location.pathname + window.location.search,
    draw: ({ address }) =>
      address.startsWith("/chat") ? (
        <Pane>
          <PaneHeader title="Chat" />
          <Link href="/photos?album=a">See the album</Link>
        </Pane>
      ) : (
        <PhotosPage />
      ),
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>
        {children}
      </QueryClientProvider>
    ),
  });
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
  state.fetching = false;
  state.kind = "chapter";
  state.albumRead = {
    data: undefined,
    isPending: true,
    isError: false,
    error: null,
  };
  setAddress("/photos");
});

describe("Photos from the names this device kept", () => {
  const out = { data: undefined, isPending: true, isError: false, error: null };
  const client = new QueryClient();
  const page = (open = true) => (
    <GateOpenProvider value={open}>
      <KeptShellContextProvider
        value={
          {
            albums: [
              {
                id: "a",
                title: "Spring formal",
                photo_count: 12,
                limited_to: null,
                covered: true,
              },
            ],
          } as unknown as KeptShell
        }
      >
        <QueryClientProvider client={client}>
          <PathnameContext value="/photos">
            <SearchParamsContext
              value={new URLSearchParams(window.location.search)}
            >
              <PhotosPage />
            </SearchParamsContext>
          </PathnameContext>
        </QueryClientProvider>
      </KeptShellContextProvider>
    </GateOpenProvider>
  );
  const draw = (open = true) => render(page(open));

  it("draws the album at its own size with its cover still to come, access check or not", () => {
    for (const open of [true, false]) {
      state.albums = out;
      const { container, unmount } = draw(open);
      const tile = screen.getByRole("listitem");
      expect(tile).toHaveTextContent("Spring formal12 photos");
      expect(tile).toHaveClass("fr:col-span-2");
      expect(container.querySelector("[data-symbol=photo]")).toBeNull();
      unmount();
    }
  });

  it("keeps a tile the same one as the live albums land, so a press on it holds", () => {
    state.albums = out;
    const { rerender } = draw();
    const pressed = screen.getByRole("listitem");
    state.albums = {
      ...out,
      data: [album("a", "Spring formal", { can_edit: true })],
      isPending: false,
    };
    rerender(page());
    expect(screen.getByRole("button", { name: /^More/ })).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toBe(pressed);
  });

  it("opens no album until the access check passes", () => {
    setAddress("/photos?album=a");
    draw(false);
    expect(screen.queryByText("Spring formal")).toBeNull();
  });

  it("keeps the names up when the read fails, and takes them down when it is refused", () => {
    state.albums = {
      ...out,
      isPending: false,
      isError: true,
      error: { statusCode: 503 },
    };
    const { unmount } = draw();
    expect(screen.getByText("Spring formal")).toBeInTheDocument();
    unmount();
    state.albums = { ...state.albums, error: { statusCode: 403 } };
    draw();
    expect(screen.queryByText("Spring formal")).toBeNull();
  });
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

  it("draws the newest album across two, and the next one once a search leaves it out", async () => {
    renderPage();
    const wide = () =>
      screen
        .getAllByRole("listitem")
        .filter((tile) => tile.classList.contains("fr:col-span-2"))
        .map((tile) => tile.textContent);
    expect(wide()).toEqual(["Spring formal12 photos"]);
    await userEvent.type(screen.getByRole("searchbox"), "big");
    expect(wide()).toEqual(["Big little reveal12 photos"]);
  });

  it("keeps the wide place for a cover: an album just made is no bigger than the rest", () => {
    state.albums = {
      ...state.albums,
      data: [
        album("new", "Winter trip", {
          photo_count: 0,
          cover: null,
          cover_photo_id: null,
        }),
        album("a", "Spring formal"),
      ],
    };
    renderPage();
    for (const tile of screen.getAllByRole("listitem"))
      expect(tile).not.toHaveClass("fr:col-span-2");
  });

  it("locks an album only a locked channel's people see, and says whose it is", () => {
    state.albums = {
      ...state.albums,
      data: [
        album("a", "Exec retreat", { limited_to: { id: "c9", name: "exec" } }),
        album("b", "Big little reveal"),
      ],
    };
    renderPage();
    const [locked, open] = screen.getAllByRole("listitem");
    expect(
      within(locked!).getByRole("img", { name: "Only people in exec" }),
    ).toBeInTheDocument();
    expect(within(open!).queryByRole("img")).toBeNull();
  });

  it("holds a cover where its editor put it, and draws the photo symbol for an album with none", () => {
    state.albums = {
      ...state.albums,
      data: [
        album("a", "Spring formal", { cover_focus: { x: 20, y: 80 } }),
        album("b", "Big little reveal"),
        album("c", "Rush week", {
          photo_count: 0,
          cover: null,
          cover_photo_id: null,
        }),
      ],
    };
    renderPage();
    const [moved, middle, empty] = screen.getAllByRole("listitem");
    const heldAt = (tile: HTMLElement | undefined) =>
      tile?.querySelector("img")?.style.objectPosition;
    expect(heldAt(moved)).toBe("20% 80%");
    expect(heldAt(middle)).toBe("50% 50%");
    expect(empty).toHaveTextContent("Rush week0 photos");
    expect(empty?.querySelector("img")).toBeNull();
    expect(empty?.querySelector("svg")).not.toBeNull();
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

  it("says an album the address names is gone, and drops it from the address", async () => {
    setAddress("/photos?album=gone");
    renderPage();
    expect(await screen.findByText(PHOTOS_COPY.albumGone)).toBeInTheDocument();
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
    expect(
      within(dialog).getByRole("button", { name: "Rename" }),
    ).toHaveAttribute("aria-disabled", "true");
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
  it("draws its name, count and photos, with Add photos for every member and no album menu for a reader", () => {
    state.albumRead = {
      data: fullAlbum(),
      isPending: false,
      isError: false,
      error: null,
    };
    setAddress("/photos?album=a");
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "Spring formal" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^3 photos/)).toBeInTheDocument();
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
    expect(screen.queryByText(/^0 photos/)).toBeNull();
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
    expect(await screen.findByText(PHOTOS_COPY.albumGone)).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this album")).toBeNull();
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("says it is gone when a later read of it 404s too, over the photos already there", async () => {
    state.albumRead = {
      data: fullAlbum(),
      isPending: false,
      isError: true,
      error: { statusCode: 404, message: "Album not found" },
    };
    setAddress("/photos?album=a");
    renderPage();
    expect(await screen.findByText(PHOTOS_COPY.albumGone)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Photo \d/ })).toBeNull();
    await waitFor(() => expect(window.location.search).toBe(""));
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
    expect(screen.queryByText(PHOTOS_COPY.albumGone)).toBeNull();
  });

  it("leaves an album opened since where it is once the delete lands", async () => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true }),
      isPending: false,
      isError: false,
      error: null,
    };
    let deleted: (id: string) => void = () => {};
    state.deleteAlbum.mockReturnValue(
      new Promise((resolve) => (deleted = resolve)),
    );
    setAddress("/photos");
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: /Spring formal/ }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete album" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Delete album",
      }),
    );
    await goBack();
    await userEvent.click(
      screen.getByRole("button", { name: /Big little reveal/ }),
    );
    await act(async () => deleted("a"));
    // A close goes Back, which lands a little later.
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(shown().address).toBe("/photos?album=b");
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
    const surface = within(viewer).getByTestId("photo-viewer-stage");
    fireEvent.pointerDown(surface, { clientX: 300, clientY: 100 });
    fireEvent.pointerUp(surface, { clientX: 150, clientY: 110 });
    expect(within(viewer).getByText("2 of 3")).toBeInTheDocument();
  });
});

describe("photos picked for an album", () => {
  const client = new QueryClient();
  const page = () => (
    <QueryClientProvider client={client}>
      <PathnameContext value="/photos">
        <SearchParamsContext
          value={new URLSearchParams(window.location.search)}
        >
          <PhotosPage />
        </SearchParamsContext>
      </PathnameContext>
    </QueryClientProvider>
  );

  it("go with it once the albums are read without it", async () => {
    URL.createObjectURL = vi.fn(() => "blob:local");
    URL.revokeObjectURL = vi.fn();
    setAddress("/photos?album=a&panel=add");
    const { rerender } = render(page());
    await userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["x"], "formal.png", { type: "image/png" }),
    );
    expect(pickedFiles()).toBe(1);
    // A read still on its way can be from before an album was made.
    state.albums.data = [album("b", "Big little reveal")];
    state.fetching = true;
    rerender(page());
    expect(pickedFiles()).toBe(1);
    state.fetching = false;
    rerender(page());
    await waitFor(() => expect(pickedFiles()).toBe(0));
    expect(hasUnsavedWork()).toBe(false);
  });
});

describe("where an album stands", () => {
  beforeEach(() => {
    state.albumRead = {
      data: fullAlbum({ can_edit: true }),
      isPending: false,
      isError: false,
      error: null,
    };
  });
  const press = async (name: string | RegExp) =>
    userEvent.click(await screen.findByRole("button", { name }));
  const closing = () => screen.queryByRole("button", { name: /^Close/ });
  const title = (name: string) =>
    screen.findByRole("heading", { level: 1, name });

  it("is a level of Photos: an arrow to the covers, one to the album from Add photos, and no X", async () => {
    renderPage();
    expect(closing()).toBeNull();
    await press(/^Spring formal/);
    await title("Spring formal");
    expect(closing()).toBeNull();
    await press("Add photos");
    await title("Add photos");
    expect(closing()).toBeNull();
    await press("Back to Spring formal");
    await title("Spring formal");
    expect(shown().address).toBe("/photos?album=a");
    await press("Back to Photos");
    await title("Photos");
    expect(shown()).toMatchObject({ address: "/photos", over: null });
  });

  it("takes the middle over a chat, goes back to it, and hides that while its cover is changed", async () => {
    setAddress("/chat?channel=c1");
    renderPage();
    await userEvent.click(screen.getByRole("link", { name: "See the album" }));
    expect(spotOf(await title("Spring formal"))).toBe("middle");
    expect(spotOf(screen.getByText("See the album"))).toBe("side");
    await press("More for Spring formal");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change cover" }),
    );
    expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
    await press("Cancel");
    await press("Back to Chat");
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/chat?channel=c1",
        over: null,
      }),
    );
  });

  it("has no arrow to Photos at the side of a page it was opened over, only its X", async () => {
    setAddress("/chat?channel=c1");
    renderPage();
    await userEvent.click(screen.getByRole("link", { name: "See the album" }));
    await screen.findByRole("button", { name: "Back to Chat" });
    await press("Expand Chat");
    await waitFor(() =>
      expect(
        spotOf(screen.queryByRole("heading", { name: "Spring formal" })),
      ).toBe("side"),
    );
    expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
    await press("Close Spring formal");
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/chat?channel=c1",
        over: null,
      }),
    );
  });

  it("says its name once, large over its photos", async () => {
    setAddress("/chat?channel=c1");
    renderPage();
    await userEvent.click(screen.getByRole("link", { name: "See the album" }));
    // The page's heading is for a screen reader; the one drawn is the cover's.
    expect(await title("Spring formal")).toHaveClass("fr:sr-only");
    expect(screen.getAllByText("Spring formal")).toHaveLength(2);
  });

  it("goes back to the chat once it is deleted there", async () => {
    setAddress("/chat?channel=c1");
    state.deleteAlbum.mockResolvedValue("a");
    renderPage();
    await userEvent.click(screen.getByRole("link", { name: "See the album" }));
    await title("Spring formal");
    await press("More for Spring formal");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete album" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Delete album",
      }),
    );
    await waitFor(() => expect(shown().address).toBe("/chat?channel=c1"));
  });

  it("closes only the photo on Back, however many were stepped through", async () => {
    setAddress("/photos?album=a");
    renderPage();
    await press("Photo 2 of 3");
    await screen.findByRole("dialog", { name: "Spring formal" });
    await userEvent.keyboard("{ArrowRight}");
    await screen.findByText("3 of 3");
    await goBack();
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Spring formal" }),
      ).toBeNull(),
    );
    expect(shown().address).toBe("/photos?album=a");
    await title("Spring formal");
  });
});
