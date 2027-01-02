import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[]);
const state = vi.hoisted(() => ({
  tickets: vi.fn(),
  upload: vi.fn(),
  add: vi.fn(),
  describe: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAlbumUploadTickets: () => ({ mutateAsync: state.tickets }),
  useUploadSignedUrl: () => ({ mutateAsync: state.upload }),
  useAddAlbumPhotos: () => ({ mutateAsync: state.add }),
}));

vi.mock("@/lib/chat/photo-preview", () => ({
  describeChatPhoto: state.describe,
  thumbhashPlaceholderUrl: () => null,
}));

const { useAddToAlbum } = await import("./use-add-to-album");

const jpeg = (name: string) => ({
  file: new File(["x"], name, { type: "image/jpeg" }),
  contentType: "image/jpeg",
});

async function run(input: {
  uploads?: ReturnType<typeof jpeg>[];
  chatAttachmentIds?: string[];
  limitedToChannelId?: string | null;
  stopped?: () => boolean;
}) {
  const { result } = renderHook(() => useAddToAlbum());
  let outcome: Promise<unknown> = Promise.resolve();
  await act(async () => {
    outcome = result.current(
      {
        albumId: "a",
        uploads: input.uploads ?? [],
        chatAttachmentIds: input.chatAttachmentIds ?? [],
        limitedToChannelId: input.limitedToChannelId ?? null,
      },
      input.stopped ?? (() => false),
    );
    await outcome.catch(() => undefined);
  });
  return { outcome };
}

beforeEach(() => {
  calls.length = 0;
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
});

describe("useAddToAlbum (#6263, moved into the new tree by #7694)", () => {
  it("describes, asks for every URL at once, uploads, then adds in one call", async () => {
    await run({
      uploads: [jpeg("big.jpg"), jpeg("small.jpg")],
      chatAttachmentIds: ["att-1"],
    });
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
      chat_attachment_ids: ["att-1"],
      limited_to_channel_id: null,
    });
  });

  it("sends only channel picks without asking for upload URLs", async () => {
    await run({ chatAttachmentIds: ["att-1"] });
    expect(state.tickets).not.toHaveBeenCalled();
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      chat_attachment_ids: ["att-1"],
      limited_to_channel_id: null,
    });
  });

  it("sends the locked channel the member was told the album becomes", async () => {
    await run({ chatAttachmentIds: ["att-1"], limitedToChannelId: "c9" });
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      chat_attachment_ids: ["att-1"],
      limited_to_channel_id: "c9",
    });
  });

  it("adds a photo without its copy when only the copy fails", async () => {
    state.upload.mockImplementation(async ({ signedUrl }) => {
      if (signedUrl.endsWith("/preview")) throw new Error("copy refused");
    });
    await run({ uploads: [jpeg("big.jpg")] });
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      uploads: [
        expect.objectContaining({
          storage_path: "photos/u0/file.jpg",
          preview_storage_path: null,
        }),
      ],
      limited_to_channel_id: null,
    });
  });

  it("adds nothing when an original fails, and says it failed", async () => {
    state.upload.mockRejectedValue(new TypeError("Failed to fetch"));
    const { outcome } = await run({ uploads: [jpeg("small.jpg")] });
    await expect(outcome).rejects.toThrow("Failed to fetch");
    expect(state.add).not.toHaveBeenCalled();
  });

  it("adds nothing once the chapter it began in was left", async () => {
    let left = false;
    state.upload.mockImplementation(async () => {
      left = true;
    });
    await run({ uploads: [jpeg("small.jpg")], stopped: () => left });
    expect(state.upload).toHaveBeenCalled();
    expect(state.add).not.toHaveBeenCalled();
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
    await run({
      uploads: Array.from({ length: 10 }, (_, i) => jpeg(`p${i}.jpg`)),
    });
    expect(state.describe).toHaveBeenCalledTimes(10);
    expect(state.upload).toHaveBeenCalledTimes(10);
    expect(mostDescribing).toBe(4);
    expect(mostUploading).toBe(4);
  });
});
