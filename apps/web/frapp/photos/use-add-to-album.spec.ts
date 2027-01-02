import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignedUploadError } from "@repo/hooks/put-signed-upload";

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

  it("adds the photos that went up, and hands back the one that didn't with why", async () => {
    const failed = new TypeError("Failed to fetch");
    state.upload.mockImplementation(async ({ signedUrl }) => {
      if (signedUrl === "https://put.test/0") throw failed;
    });
    const [big, small] = [jpeg("big.jpg"), jpeg("small.jpg")];
    const { outcome } = await run({ uploads: [big, small] });
    expect(state.add).toHaveBeenCalledWith({
      albumId: "a",
      uploads: [
        expect.objectContaining({ storage_path: "photos/u1/file.jpg" }),
      ],
      limited_to_channel_id: null,
    });
    await expect(outcome).resolves.toEqual({
      count: 1,
      refused: { photos: [big], why: failed, retryable: true },
    });
  });

  it("offers no other try for a photo Storage will never take", async () => {
    state.upload.mockRejectedValue(new SignedUploadError(413, "Too large"));
    const { outcome } = await run({ uploads: [jpeg("small.jpg")] });
    await expect(outcome).resolves.toMatchObject({
      count: 0,
      refused: { retryable: false },
    });
    expect(state.add).not.toHaveBeenCalled();
  });

  describe("when the connection goes", () => {
    const dropped = new TypeError("Failed to fetch");
    // Picked afresh each time: what is up is remembered by the pick.
    let photos: ReturnType<typeof jpeg>[];
    beforeEach(() => {
      photos = Array.from({ length: 12 }, (_, i) => jpeg(`${i}.jpg`));
    });

    it("stops trying once four in a row are lost, and hands every photo back", async () => {
      state.upload.mockRejectedValue(dropped);
      const { outcome } = await run({ uploads: photos });
      await expect(outcome).resolves.toEqual({
        count: 0,
        refused: { photos, why: dropped, retryable: true },
      });
      expect(state.upload).toHaveBeenCalledTimes(4);
    });

    it("tries them all when it only drops now and then", async () => {
      state.upload.mockImplementation(async ({ signedUrl }) => {
        if (!signedUrl.endsWith("/up")) throw dropped;
      });
      state.tickets.mockImplementation(async (files: unknown[]) =>
        files.map((_, i) => ({
          upload_url: `https://put.test/${i}/${i % 3 ? "lost" : "up"}`,
          storage_path: `photos/u${i}/file.jpg`,
          preview_upload_url: null,
          preview_storage_path: null,
        })),
      );
      const { outcome } = await run({ uploads: photos });
      await expect(outcome).resolves.toMatchObject({ count: 4 });
      expect(state.upload).toHaveBeenCalledTimes(12);
    });

    it("tries them all when it is the photos that are refused", async () => {
      state.upload.mockRejectedValue(new SignedUploadError(413, "Too large"));
      await run({ uploads: photos });
      expect(state.upload).toHaveBeenCalledTimes(12);
    });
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
});
