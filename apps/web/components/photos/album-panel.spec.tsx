import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  album: undefined as unknown,
  error: null as unknown,
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePhotoAlbum: () => ({
    data: state.album,
    isPending: state.album === undefined && state.error === null,
    isError: state.error !== null,
    error: state.error,
    refetch: vi.fn(),
  }),
  useUpdatePhotoAlbum: () => ({ mutateAsync: state.update, isPending: false }),
  useRemoveAlbumPhoto: () => ({ mutateAsync: state.remove, isPending: false }),
  useAlbumUploadTickets: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
  useAddAlbumPhotos: () => ({ mutateAsync: vi.fn() }),
}));

const { AlbumPanel } = await import("./album-panel");
const { swipeStep } = await import("./photo-viewer");

const photo = (id: string, source: "upload" | "chat" = "upload") => ({
  id,
  source,
  url: `https://storage.test/${id}.jpg`,
  preview_url: `https://storage.test/${id}-preview.jpg`,
  width: 1200,
  height: 900,
  thumbhash: null,
  added_by: "u",
  channel_id: source === "chat" ? "c" : null,
  message_id: source === "chat" ? "m" : null,
  created_at: "2026-11-29T12:00:00Z",
});

function albumWith(canEdit: boolean) {
  return {
    id: "a",
    title: "Spring formal",
    cover_photo_id: "p1",
    cover_chosen: false,
    created_by: "u",
    can_edit: canEdit,
    photos: [photo("p1"), photo("p2", "chat"), photo("p3")],
    created_at: "2026-11-29T12:00:00Z",
    updated_at: "2026-11-29T12:00:00Z",
  };
}

const handlers = {
  onClose: vi.fn(),
  onAdd: vi.fn(),
  onCloseAdd: vi.fn(),
  onRename: vi.fn(),
  onDelete: vi.fn(),
  onGone: vi.fn(),
};

function renderPanel() {
  return render(
    <AlbumPanel heading={{ id: "a", title: "Spring formal" }} {...handlers} />,
  );
}

beforeEach(() => {
  state.error = null;
  state.update.mockReset().mockResolvedValue({});
  state.remove.mockReset().mockResolvedValue({});
  for (const fn of Object.values(handlers)) fn.mockReset();
});

describe("an album", () => {
  it("says an album deleted elsewhere is gone, not a load to retry", () => {
    state.album = undefined;
    state.error = { statusCode: 404, message: "Album not found" };
    renderPanel();
    expect(screen.getByText("This album was deleted.")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this album")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /try again|retry/i }),
    ).toBeNull();
    expect(handlers.onGone).toHaveBeenCalledTimes(1);
  });

  it("keeps the error card, with its retry, for any other failure", () => {
    state.album = undefined;
    state.error = new TypeError("Failed to fetch");
    renderPanel();
    expect(screen.queryByText("This album was deleted.")).toBeNull();
    expect(
      screen.getByRole("button", { name: /try again|retry/i }),
    ).toBeInTheDocument();
    expect(handlers.onGone).not.toHaveBeenCalled();
  });

  it("draws the grid's shape while it loads, under its title", () => {
    state.album = undefined;
    renderPanel();
    expect(screen.getByText("Spring formal")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading album");
  });

  it("says an empty album in one line, with the header's Add photos the only one", async () => {
    state.album = { ...albumWith(false), cover_photo_id: null, photos: [] };
    renderPanel();
    expect(screen.getByText("No photos yet")).toBeInTheDocument();
    expect(screen.queryByText("0 photos")).toBeNull();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    const [add, ...rest] = screen.getAllByRole("button", {
      name: "Add photos",
    });
    expect(rest).toHaveLength(0);
    await userEvent.click(add!);
    expect(handlers.onAdd).toHaveBeenCalled();
  });

  it("turns into Add photos in the same panel, and Escape goes back to the album", async () => {
    state.album = albumWith(false);
    render(
      <AlbumPanel
        heading={{ id: "a", title: "Spring formal" }}
        adding
        {...handlers}
      />,
    );
    expect(screen.getByRole("radio", { name: "Upload" })).toBeInTheDocument();
    expect(screen.queryByText("3 photos")).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(handlers.onCloseAdd).toHaveBeenCalled();
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it("gives a member Add photos and nothing else", async () => {
    state.album = albumWith(false);
    renderPanel();
    expect(screen.getByText("3 photos")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add photos" }));
    expect(handlers.onAdd).toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "More for Spring formal" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^More for Photo/ }),
    ).toBeNull();
  });

  it("gives its creator or an officer the album's menu, Delete album last", async () => {
    state.album = albumWith(true);
    renderPanel();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Spring formal" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Rename", "Change cover", "Delete album"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete album" }),
    );
    expect(handlers.onDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: "a" }),
    );
  });

  it("makes a photo the cover from its menu", async () => {
    state.album = albumWith(true);
    renderPanel();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Photo 2 of 3" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Make cover", "Remove from album"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Make cover" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "a",
      cover_photo_id: "p2",
    });
  });

  it("changes the cover by picking a photo", async () => {
    state.album = albumWith(true);
    renderPanel();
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
    expect(screen.queryByText("Pick a photo for the cover.")).toBeNull();
  });

  it("says a chat photo stays in chat before removing it", async () => {
    state.album = albumWith(true);
    renderPanel();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Photo 2 of 3" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Remove from album" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Remove this photo?",
    });
    expect(dialog).toHaveTextContent("It stays in chat.");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove" }),
    );
    expect(state.remove).toHaveBeenCalledWith({ albumId: "a", photoId: "p2" });
  });

  it("opens a photo full size in the viewer, and steps with the arrow keys", async () => {
    state.album = albumWith(false);
    renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Photo 3 of 3" }));
    const viewer = await screen.findByRole("dialog", { name: "Spring formal" });
    const shown = () =>
      within(viewer).getByTestId("photo-swipe").querySelector("img");
    expect(shown()).toHaveAttribute("src", "https://storage.test/p3.jpg");
    await userEvent.keyboard("{ArrowRight}");
    expect(shown()).toHaveAttribute("src", "https://storage.test/p1.jpg");
  });

  it("offers Download beside the close, a link to the photo shown", async () => {
    state.album = albumWith(false);
    renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Photo 3 of 3" }));
    const viewer = await screen.findByRole("dialog", { name: "Spring formal" });
    const download = within(viewer).getByRole("link", { name: "Download" });
    expect(download).toHaveAttribute("href", "https://storage.test/p3.jpg");
    expect(download).toHaveAttribute("download");
    await userEvent.keyboard("{ArrowRight}");
    expect(
      within(viewer).getByRole("link", { name: "Download" }),
    ).toHaveAttribute("href", "https://storage.test/p1.jpg");
  });
});

describe("swipeStep", () => {
  it("steps forward on a leftward swipe and back on a rightward one", () => {
    expect(swipeStep({ x: 300, y: 100 }, { x: 200, y: 110 })).toBe(1);
    expect(swipeStep({ x: 100, y: 100 }, { x: 200, y: 90 })).toBe(-1);
  });

  it("ignores a tap and a mostly vertical drag", () => {
    expect(swipeStep({ x: 100, y: 100 }, { x: 110, y: 100 })).toBeNull();
    expect(swipeStep({ x: 100, y: 100 }, { x: 160, y: 300 })).toBeNull();
  });
});
