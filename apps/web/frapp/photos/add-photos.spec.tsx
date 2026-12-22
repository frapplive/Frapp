import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  run: vi.fn(),
  pending: false,
  channelPhotos: [] as unknown[],
  hasNextPage: false,
  fetchNextPage: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("./use-add-to-album", () => ({
  useAddToAlbum: () => ({ run: state.run, pending: state.pending }),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAlbumSourceChannels: () => ({
    data: [
      { id: "c2", name: "pictures" },
      { id: "c1", name: "general" },
    ],
    isError: false,
  }),
  useChannelPhotos: () => ({
    isPending: false,
    isError: false,
    data: { pages: [{ photos: state.channelPhotos }] },
    hasNextPage: state.hasNextPage,
    isFetchingNextPage: false,
    fetchNextPage: state.fetchNextPage,
  }),
}));

const { AddPhotosPane } = await import("./add-photos");

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const channelPhoto = (id: string) => ({
  attachment_id: id,
  message_id: `m-${id}`,
  url: `https://storage.test/${id}.jpg`,
  preview_url: null,
  width: 10,
  height: 10,
  thumbhash: null,
  created_at: "2026-11-29T12:00:00Z",
});

const onDone = vi.fn();
const onBack = vi.fn();

function draw() {
  return render(
    <AddPhotosPane
      albumId="a"
      albumTitle="Spring formal"
      onBack={onBack}
      onDone={onDone}
    />,
  );
}

beforeEach(() => {
  state.run.mockReset().mockResolvedValue({});
  state.pending = false;
  state.channelPhotos = [channelPhoto("x1"), channelPhoto("x2")];
  state.hasNextPage = false;
  state.fetchNextPage.mockReset();
  onDone.mockReset();
  onBack.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:local");
  URL.revokeObjectURL = vi.fn();
});

async function pickChannelPhoto(name: string) {
  await userEvent.click(screen.getByRole("radio", { name: "From a channel" }));
  await userEvent.click(screen.getByRole("button", { name: /Pick a channel/ }));
  await userEvent.click(
    await screen.findByRole("option", { name: "#pictures" }),
  );
  await userEvent.click(screen.getByRole("button", { name }));
}

describe("Add photos (#7694)", () => {
  it("goes back to the album by its crumb, and waits for a pick before adding", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Spring formal" }),
    );
    expect(onBack).toHaveBeenCalled();
    const add = screen.getByRole("button", { name: "Add photos" });
    expect(add).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(add);
    expect(state.run).not.toHaveBeenCalled();
  });

  it("keeps picks from both sources and adds them all in one press", async () => {
    draw();
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
      jpeg("two.jpg"),
    ]);
    await pickChannelPhoto("Photo 2 of 2");
    // Back on Upload, its picks are still there.
    await userEvent.click(screen.getByRole("radio", { name: "Upload" }));
    expect(
      screen.getByRole("button", { name: "Remove one.jpg" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add 3 photos" }));
    expect(state.run).toHaveBeenCalledWith(
      expect.objectContaining({
        albumId: "a",
        chatAttachmentIds: ["x2"],
        uploads: [
          expect.objectContaining({ contentType: "image/jpeg" }),
          expect.objectContaining({ contentType: "image/jpeg" }),
        ],
      }),
    );
    expect(onDone).toHaveBeenCalled();
  });

  it("lists the channels by name", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("radio", { name: "From a channel" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Pick a channel/ }),
    );
    expect(
      (await screen.findAllByRole("option")).map((row) => row.textContent),
    ).toEqual(["#general", "#pictures"]);
  });

  it("takes no more than 50 at a time, and says so", async () => {
    draw();
    await userEvent.upload(
      screen.getByTestId("album-upload-input"),
      Array.from({ length: 51 }, (_, i) => jpeg(`p${i}.jpg`)),
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Up to 50 photos at a time."),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Add 50 photos" }),
    ).toBeInTheDocument();
  });

  it("skips a file that isn't a photo and says which kinds are", async () => {
    draw();
    await userEvent.upload(
      screen.getByTestId("album-upload-input"),
      [jpeg("one.jpg"), new File(["x"], "notes.txt", { type: "text/plain" })],
      { applyAccept: false },
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Some photos weren't added."),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Add 1 photo" }),
    ).toBeInTheDocument();
  });

  it("keeps the picks and says what failed when the add is refused", async () => {
    state.run.mockRejectedValue(new TypeError("Failed to fetch"));
    draw();
    await userEvent.upload(screen.getByTestId("album-upload-input"), [
      jpeg("one.jpg"),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Add 1 photo" }));
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Couldn't add the photos."),
        }),
      ),
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Remove one.jpg" }),
    ).toBeInTheDocument();
  });

  it("takes no channel pick past 50, and says so", async () => {
    draw();
    await userEvent.upload(
      screen.getByTestId("album-upload-input"),
      Array.from({ length: 50 }, (_, i) => jpeg(`p${i}.jpg`)),
    );
    await pickChannelPhoto("Photo 1 of 2");
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Up to 50 photos at a time."),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Photo 1 of 2" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("takes photos dropped on the pane, on Upload", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("radio", { name: "From a channel" }),
    );
    const pane = screen
      .getByRole("radio", { name: "Upload" })
      .closest("[aria-busy], div.fr\\:overflow-y-auto") as HTMLElement;
    fireEvent.drop(pane, {
      dataTransfer: { files: [jpeg("dropped.jpg")], types: ["Files"] },
    });
    expect(screen.getByRole("radio", { name: "Upload" })).toBeChecked();
    expect(
      screen.getByRole("button", { name: "Remove dropped.jpg" }),
    ).toBeInTheDocument();
  });

  it("reads a channel's next page as its foot comes near", async () => {
    let reach: (() => void) | undefined;
    const Observer = vi.fn(function (
      this: unknown,
      callback: (entries: { isIntersecting: boolean }[]) => void,
    ) {
      reach = () => callback([{ isIntersecting: true }]);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    vi.stubGlobal("IntersectionObserver", Observer);
    try {
      state.hasNextPage = true;
      draw();
      await pickChannelPhoto("Photo 1 of 2");
      expect(reach).toBeDefined();
      reach!();
      expect(state.fetchNextPage).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
