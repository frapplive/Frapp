import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[]);
const state = vi.hoisted(() => ({
  tickets: vi.fn(),
  upload: vi.fn(),
  add: vi.fn(),
  describe: vi.fn(),
  channelPhotos: [] as unknown[],
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAlbumUploadTickets: () => ({ mutateAsync: state.tickets }),
  useUploadSignedUrl: () => ({ mutateAsync: state.upload }),
  useAddAlbumPhotos: () => ({ mutateAsync: state.add }),
  useAlbumSourceChannels: () => ({
    data: [{ id: "c1", name: "general" }],
    isPending: false,
    isError: false,
  }),
  useChannelPhotos: () => ({
    data: { pages: [{ photos: state.channelPhotos, next_before: null }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
}));

vi.mock("@/lib/chat/photo-preview", () => ({
  describeChatPhoto: state.describe,
  thumbhashPlaceholderUrl: () => null,
}));

const { AddPhotosView } = await import("./add-photos-panel");
const { Panel, PanelContent } = await import("@/components/shared/panel");

const onClose = vi.fn();

function renderPanel() {
  return render(
    <Panel open onOpenChange={() => undefined}>
      <PanelContent aria-describedby={undefined}>
        <AddPhotosView albumId="a" onDone={onClose} />
      </PanelContent>
    </Panel>,
  );
}

function pick(...files: File[]) {
  fireEvent.change(screen.getByTestId("album-upload-input"), {
    target: { files },
  });
}

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

beforeEach(() => {
  calls.length = 0;
  onClose.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:local");
  URL.revokeObjectURL = vi.fn();
  state.describe.mockReset().mockImplementation(async (file: File) => {
    calls.push(`describe ${file.name}`);
    return file.name === "big.jpg"
      ? {
          width: 4000,
          height: 3000,
          thumbhash: "HASH",
          preview: new Blob(["p"]),
        }
      : { width: 800, height: 600, thumbhash: "HASH2", preview: null };
  });
  state.tickets.mockReset().mockImplementation(async (files: unknown[]) => {
    calls.push("tickets");
    return files.map((_, i) => ({
      upload_url: `https://put.test/${i}`,
      storage_path: `photos/u${i}/file.jpg`,
      preview_upload_url: i === 0 ? `https://put.test/${i}/preview` : null,
      preview_storage_path: i === 0 ? `photos/u${i}/preview/preview.jpg` : null,
    }));
  });
  state.upload.mockReset().mockImplementation(async ({ signedUrl }) => {
    calls.push(`put ${signedUrl}`);
  });
  state.add.mockReset().mockImplementation(async () => {
    calls.push("add");
    return {};
  });
  state.channelPhotos = [
    {
      attachment_id: "att-1",
      message_id: "m1",
      url: "https://storage.test/1.jpg",
      preview_url: null,
      width: null,
      height: null,
      thumbhash: null,
      created_at: "2026-11-29T12:00:00Z",
    },
  ];
});

describe("Add photos", () => {
  it("waits for a pick, then names how many it adds", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "Add photos" })).toBeDisabled();
    pick(jpeg("big.jpg"), jpeg("small.jpg"));
    expect(screen.getByRole("button", { name: "Add 2 photos" })).toBeEnabled();
  });

  it("describes, asks for every URL at once, uploads, then adds in one call", async () => {
    renderPanel();
    pick(jpeg("big.jpg"), jpeg("small.jpg"));
    await userEvent.click(screen.getByRole("button", { name: "Add 2 photos" }));

    expect(state.tickets).toHaveBeenCalledTimes(1);
    expect(state.tickets).toHaveBeenCalledWith([
      {
        filename: "big.jpg",
        content_type: "image/jpeg",
        size_bytes: 1,
        with_preview: true,
      },
      {
        filename: "small.jpg",
        content_type: "image/jpeg",
        size_bytes: 1,
        with_preview: false,
      },
    ]);
    // Every original, and the one copy, before the add.
    expect(calls.indexOf("tickets")).toBeGreaterThan(
      calls.indexOf("describe small.jpg"),
    );
    expect(calls.slice(-1)).toEqual(["add"]);
    expect(calls).toEqual(
      expect.arrayContaining([
        "put https://put.test/0",
        "put https://put.test/0/preview",
        "put https://put.test/1",
      ]),
    );
    // The copy goes up as chat's does: a JPEG File through the same PUT.
    const copy = state.upload.mock.calls
      .map(([input]) => input as { signedUrl: string; file: File })
      .find((input) => input.signedUrl.endsWith("/preview"));
    expect(copy?.file.name).toBe("preview.jpg");
    expect(copy?.file.type).toBe("image/jpeg");
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      uploads: [
        {
          storage_path: "photos/u0/file.jpg",
          preview_storage_path: "photos/u0/preview/preview.jpg",
          width: 4000,
          height: 3000,
          thumbhash: "HASH",
        },
        {
          storage_path: "photos/u1/file.jpg",
          preview_storage_path: null,
          width: 800,
          height: 600,
          thumbhash: "HASH2",
        },
      ],
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("adds a photo without its copy when only the copy fails", async () => {
    state.upload.mockImplementation(async ({ signedUrl }) => {
      if (signedUrl.endsWith("/preview")) throw new Error("copy refused");
    });
    renderPanel();
    pick(jpeg("big.jpg"));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 photo" }));
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      uploads: [
        expect.objectContaining({
          storage_path: "photos/u0/file.jpg",
          preview_storage_path: null,
        }),
      ],
    });
  });

  it("adds nothing when an original fails, says so, and keeps the picks", async () => {
    state.upload.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPanel();
    pick(jpeg("small.jpg"));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 photo" }));
    expect(state.add).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't add the photos.",
    );
    expect(screen.getByRole("button", { name: "Add 1 photo" })).toBeEnabled();
  });

  it("turns away a file that isn't a photo", () => {
    renderPanel();
    pick(new File(["x"], "notes.pdf", { type: "application/pdf" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Some photos weren't added.",
    );
    expect(screen.getByRole("button", { name: "Add photos" })).toBeDisabled();
  });

  it("picks photos from a channel and sends them with the uploads", async () => {
    renderPanel();
    pick(jpeg("small.jpg"));
    await userEvent.click(
      screen.getByRole("radio", { name: "From a channel" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Pick a channel" }),
    );
    await userEvent.click(await screen.findByText("#general"));
    const photo = screen.getByRole("button", { name: "Photo 1" });
    await userEvent.click(photo);
    expect(photo).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Add 2 photos" }));
    expect(state.add).toHaveBeenCalledWith(
      expect.objectContaining({
        albumId: "a",
        chat_attachment_ids: ["att-1"],
      }),
    );
  });

  it("sends only channel picks without asking for upload URLs", async () => {
    renderPanel();
    await userEvent.click(
      screen.getByRole("radio", { name: "From a channel" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Pick a channel" }),
    );
    await userEvent.click(await screen.findByText("#general"));
    await userEvent.click(screen.getByRole("button", { name: "Photo 1" }));
    const header = screen.getByRole("button", { name: "Add 1 photo" });
    await userEvent.click(header);
    expect(state.tickets).not.toHaveBeenCalled();
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      chat_attachment_ids: ["att-1"],
    });
    expect(within(document.body).queryByRole("alert")).toBeNull();
  });

  it("holds the Remove buttons while sending, since the add already took the picks", async () => {
    let release = () => undefined as void;
    state.describe.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ width: 1, height: 1, thumbhash: null, preview: null });
        }),
    );
    renderPanel();
    pick(jpeg("small.jpg"));
    const remove = screen.getByRole("button", { name: "Remove small.jpg" });
    expect(remove).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Add 1 photo" }));
    expect(remove).toBeDisabled();
    // Neither a click nor the keyboard takes it out mid-send.
    fireEvent.click(remove);
    fireEvent.keyDown(remove, { key: "Enter" });
    expect(
      screen.getByRole("button", { name: "Remove small.jpg" }),
    ).toBeInTheDocument();
    await act(async () => release());
    await waitFor(() => expect(state.add).toHaveBeenCalled());
  });

  it("never describes or uploads more than four photos at once", async () => {
    let describing = 0;
    let uploading = 0;
    let mostDescribing = 0;
    let mostUploading = 0;
    const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
    state.describe.mockImplementation(async () => {
      describing += 1;
      mostDescribing = Math.max(mostDescribing, describing);
      await tick();
      describing -= 1;
      return { width: 1, height: 1, thumbhash: null, preview: null };
    });
    state.upload.mockImplementation(async () => {
      uploading += 1;
      mostUploading = Math.max(mostUploading, uploading);
      await tick();
      uploading -= 1;
    });
    renderPanel();
    pick(...Array.from({ length: 10 }, (_, i) => jpeg(`p${i}.jpg`)));
    await userEvent.click(
      screen.getByRole("button", { name: "Add 10 photos" }),
    );
    await waitFor(() => expect(state.add).toHaveBeenCalled());
    expect(state.describe).toHaveBeenCalledTimes(10);
    expect(state.upload).toHaveBeenCalledTimes(10);
    expect(mostDescribing).toBe(4);
    expect(mostUploading).toBe(4);
  });
});
