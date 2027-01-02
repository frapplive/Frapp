import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ImagePicker from "expo-image-picker";
import { AppState } from "react-native";
import { ALBUM_ADD_MAX } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  addRoom,
  pickAlbumPhotos,
  sendAlbumPhotos,
  takeAlbumPhoto,
} from "./add-photos";

/**
 * Add photos' send (#6263): describe each picked photo, one ticket request
 * for all of them, a PUT each with its smaller copy, then one add carrying
 * the uploads and the channel photos together.
 */
const picked = (name: string): PickedImage => ({
  uri: `file:///picked/${name}`,
  filename: name,
  contentType: "image/jpeg",
  byteSize: 2048,
});

const ticket = (n: number) => ({
  upload_url: `https://signed/put-${n}`,
  storage_path: `chapters/c/photos/${n}/photo.jpg`,
  preview_upload_url: `https://signed/put-${n}-preview`,
  preview_storage_path: `chapters/c/photos/${n}/preview/preview.jpg`,
});

const describePhoto = vi.fn(async (uri: string) => ({
  width: 4000,
  height: 3000,
  thumbhash: "hash",
  previewUri: uri.endsWith("small.jpg") ? null : `${uri}.preview`,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("sending photos to an album", () => {
  it("mints every ticket at once, uploads each, then adds them all in one call", async () => {
    const calls: string[] = [];
    const requestTickets = vi.fn(async (files: unknown[]) => {
      calls.push("tickets");
      return files.map((_, n) => ticket(n));
    });
    const upload = vi.fn(
      async (
        image: PickedImage,
        mint: (body: never) => Promise<unknown>,
        { previewUri }: { previewUri?: string | null } = {},
      ) => {
        calls.push(`upload ${image.filename}`);
        const t = (await mint({} as never)) as ReturnType<typeof ticket>;
        return {
          status: "uploaded" as const,
          image: {
            storagePath: t.storage_path,
            filename: image.filename,
            contentType: image.contentType,
            byteSize: image.byteSize,
            ...(previewUri
              ? { previewStoragePath: t.preview_storage_path }
              : {}),
          },
        };
      },
    );
    const add = vi.fn(async () => {
      calls.push("add");
    });

    const result = await sendAlbumPhotos(
      {
        albumId: "a-formal",
        images: [picked("one.jpg"), picked("small.jpg")],
        chatAttachmentIds: ["att-9"],
        limitedToChannelId: null,
      },
      { requestTickets, add, upload, describe: describePhoto },
    );

    expect(result).toEqual({ status: "added", count: 3 });
    expect(calls[0]).toBe("tickets");
    expect(calls.at(-1)).toBe("add");
    expect(requestTickets).toHaveBeenCalledTimes(1);
    expect(requestTickets).toHaveBeenCalledWith([
      {
        filename: "one.jpg",
        content_type: "image/jpeg",
        size_bytes: 2048,
        with_preview: true,
      },
      // A photo already small has no copy to ask for.
      { filename: "small.jpg", content_type: "image/jpeg", size_bytes: 2048 },
    ]);
    expect(upload).toHaveBeenCalledWith(
      picked("one.jpg"),
      expect.any(Function),
      {
        previewUri: "file:///picked/one.jpg.preview",
        failedCopy: "Try again in a moment.",
      },
    );
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith({
      albumId: "a-formal",
      uploads: [
        {
          storage_path: "chapters/c/photos/0/photo.jpg",
          preview_storage_path: "chapters/c/photos/0/preview/preview.jpg",
          width: 4000,
          height: 3000,
          thumbhash: "hash",
        },
        {
          storage_path: "chapters/c/photos/1/photo.jpg",
          preview_storage_path: null,
          width: 4000,
          height: 3000,
          thumbhash: "hash",
        },
      ],
      chat_attachment_ids: ["att-9"],
      limited_to_channel_id: null,
    });
  });

  it("asks for one photo's own ticket when its upload starts over", async () => {
    const requestTickets = vi
      .fn()
      .mockResolvedValueOnce([ticket(0), ticket(1)])
      .mockResolvedValueOnce([ticket(7)]);
    const upload = vi.fn(
      async (image: PickedImage, mint: (body: never) => Promise<unknown>) => {
        let t = (await mint({} as never)) as ReturnType<typeof ticket>;
        if (image.filename === "two.jpg") {
          t = (await mint({} as never)) as ReturnType<typeof ticket>;
        }
        return {
          status: "uploaded" as const,
          image: { ...image, storagePath: t.storage_path },
        };
      },
    );
    const add = vi.fn(async () => {});

    await sendAlbumPhotos(
      {
        albumId: "a-formal",
        images: [picked("one.jpg"), picked("two.jpg")],
        chatAttachmentIds: [],
        limitedToChannelId: null,
      },
      { requestTickets, add, upload, describe: describePhoto },
    );

    expect(requestTickets).toHaveBeenCalledTimes(2);
    expect(requestTickets).toHaveBeenLastCalledWith([
      expect.objectContaining({ filename: "two.jpg" }),
    ]);
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        uploads: [
          expect.objectContaining({ storage_path: ticket(0).storage_path }),
          expect.objectContaining({ storage_path: ticket(7).storage_path }),
        ],
      }),
    );
  });

  it("asks for the tickets again when leaving the app cut that request off", async () => {
    const requestTickets = vi
      .fn()
      .mockImplementationOnce(async () => {
        // Left and back before the failure is heard, as iOS can say it.
        const [, moved] = vi.mocked(AppState.addEventListener).mock.lastCall!;
        moved("background");
        moved("active");
        throw new TypeError("Network request failed");
      })
      .mockResolvedValueOnce([ticket(0)]);
    const upload = vi.fn(async (image: PickedImage) => ({
      status: "uploaded" as const,
      image: { ...image, storagePath: ticket(0).storage_path },
    }));

    const result = await sendAlbumPhotos(
      {
        albumId: "a-formal",
        images: [picked("one.jpg")],
        chatAttachmentIds: [],
        limitedToChannelId: null,
      },
      {
        requestTickets,
        add: vi.fn(async () => {}),
        upload,
        describe: describePhoto,
      },
    );

    expect(result).toEqual({ status: "added", count: 1 });
    expect(requestTickets).toHaveBeenCalledTimes(2);
  });

  it("adds channel photos alone without asking for tickets", async () => {
    const requestTickets = vi.fn();
    const add = vi.fn(async () => undefined);
    const result = await sendAlbumPhotos(
      {
        albumId: "a",
        images: [],
        chatAttachmentIds: ["att-1", "att-2"],
        limitedToChannelId: null,
      },
      { requestTickets, add, describe: describePhoto },
    );
    expect(requestTickets).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith({
      albumId: "a",
      chat_attachment_ids: ["att-1", "att-2"],
      limited_to_channel_id: null,
    });
    expect(result).toEqual({ status: "added", count: 2 });
  });

  it("sends the locked channel the album was said to become", async () => {
    const add = vi.fn(async () => undefined);
    await sendAlbumPhotos(
      {
        albumId: "a",
        images: [],
        chatAttachmentIds: ["att-1"],
        limitedToChannelId: "ch-officers",
      },
      { requestTickets: vi.fn(), add, describe: describePhoto },
    );
    expect(add).toHaveBeenCalledWith({
      albumId: "a",
      chat_attachment_ids: ["att-1"],
      limited_to_channel_id: "ch-officers",
    });
  });

  it("adds what went up and hands back what didn't, to try again", async () => {
    const add = vi.fn(async () => undefined);
    const upload = vi.fn(async (image: PickedImage) =>
      image.filename === "bad.jpg"
        ? {
            status: "refused" as const,
            reason: "Try again in a moment.",
            retryable: true,
          }
        : {
            status: "uploaded" as const,
            image: {
              storagePath: `p/${image.filename}`,
              filename: image.filename,
              contentType: image.contentType,
              byteSize: image.byteSize,
            },
          },
    );
    const result = await sendAlbumPhotos(
      {
        albumId: "a",
        images: [picked("good.jpg"), picked("bad.jpg")],
        chatAttachmentIds: [],
        limitedToChannelId: null,
      },
      {
        requestTickets: async (files) => files.map((_, n) => ticket(n)),
        add,
        upload,
        describe: describePhoto,
      },
    );
    expect(add).toHaveBeenCalledWith({
      albumId: "a",
      uploads: [expect.objectContaining({ storage_path: "p/good.jpg" })],
      limited_to_channel_id: null,
    });
    expect(result).toEqual({
      status: "partial",
      count: 1,
      failed: [picked("bad.jpg")],
      reason: "Couldn't add 1 photo. Try again in a moment.",
      retryable: true,
    });
  });

  it("files the same uploads, sending none again, when the add's answer was lost (#9488)", async () => {
    const lost = new TypeError("Network request failed");
    const add = vi.fn(async (): Promise<unknown> => undefined);
    add.mockRejectedValueOnce(lost);
    const upload = vi.fn(async (image: PickedImage) => ({
      status: "uploaded" as const,
      image: { ...image, storagePath: `p/${image.filename}` },
    }));
    // As the sheet does: the same picks, pressed again.
    const images = [picked("one.jpg"), picked("two.jpg")];
    const send = () =>
      sendAlbumPhotos(
        {
          albumId: "a",
          images,
          chatAttachmentIds: [],
          limitedToChannelId: null,
        },
        {
          requestTickets: async (files) => files.map((_, n) => ticket(n)),
          add,
          upload,
          describe: describePhoto,
        },
      );

    await expect(send()).rejects.toBe(lost);
    await expect(send()).resolves.toEqual({ status: "added", count: 2 });

    expect(upload).toHaveBeenCalledTimes(2);
    expect(add.mock.calls[1]).toEqual(add.mock.calls[0]);
  });

  it("sends nothing to the album when no upload went up", async () => {
    const add = vi.fn();
    const result = await sendAlbumPhotos(
      {
        albumId: "a",
        images: [picked("bad.jpg")],
        chatAttachmentIds: [],
        limitedToChannelId: null,
      },
      {
        requestTickets: async () => [ticket(0)],
        add,
        upload: async () => ({
          status: "refused",
          reason: "No.",
          retryable: false,
        }),
        describe: describePhoto,
      },
    );
    expect(add).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: "partial",
      reason: "Couldn't add the photos. No.",
    });
  });

  it("lets a refused ticket request through for the sheet to say", async () => {
    const refusal = { statusCode: 400, message: "Too many photos" };
    await expect(
      sendAlbumPhotos(
        {
          albumId: "a",
          images: [picked("one.jpg")],
          chatAttachmentIds: [],
          limitedToChannelId: null,
        },
        {
          requestTickets: async () => {
            throw refusal;
          },
          add: vi.fn(),
          describe: describePhoto,
        },
      ),
    ).rejects.toBe(refusal);
  });
});

describe("picking photos for an album", () => {
  it("leaves room up to the most one add takes", () => {
    expect(addRoom(0)).toBe(ALBUM_ADD_MAX);
    expect(addRoom(ALBUM_ADD_MAX - 3)).toBe(3);
    expect(addRoom(ALBUM_ADD_MAX + 1)).toBe(0);
  });

  it("asks the library for several at once, up to the room left", async () => {
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: true,
      assets: null,
    } as never);
    await pickAlbumPhotos(7);
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        allowsMultipleSelection: true,
        selectionLimit: 7,
      }),
    );
  });
});

describe("taking a photo for an album (#6464)", () => {
  it("opens the camera, not the library", async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({
      canceled: true,
      assets: null,
    } as never);
    expect(await takeAlbumPhoto()).toEqual({ status: "cancelled" });
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledTimes(1);
  });

  it("hands back a camera that's off for good as blocked, for Settings", async () => {
    vi.mocked(ImagePicker.getCameraPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    expect((await takeAlbumPhoto()).status).toBe("blocked");
  });
});
