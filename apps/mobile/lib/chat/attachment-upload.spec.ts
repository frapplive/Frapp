import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { AppState, type AppStateStatus } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NetworkState } from "@repo/chat-core/adapters";
import {
  failingOnline,
  heard,
  network,
} from "@repo/chat-core/test/staged-file";
import { PHOTO_MAX_EDGE, STATUS_ERROR_COPY } from "@repo/validation";
import {
  CHAT_PHOTO_LIMIT,
  PHOTO_JPEG_QUALITY,
  pickChatPhotos,
  pickImage,
  pickImages,
  recoverChatPhotos,
  resolveUploadable,
  takeChatPhoto,
  takeChatPhotoFor,
  takeImage,
  CAMERA_COPY,
  pickUploadAndConfirmImage,
  batchLink,
  chatPhotoOf,
  chatUpload,
  uploadPickedImage,
  uploadChatPhoto,
  uploadChatPick,
  type RequestUploadUrls,
  safeBasename,
  uploadFailureReason,
} from "./attachment-upload";
import { chatUploader, resetChatUploadersForTests } from "./chat-links";
import { chatVideoUpload, PickEndedError } from "./chat-video";
import { describeChatPhoto } from "./photo-preview";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { uploadsInFlight } from "@/lib/uploads-in-flight";
import { jpegExif } from "@repo/validation";

// The size, placeholder and preview copy are `photo-preview.spec.ts`'s; here
// only how the upload carries them. Nothing described unless a test says so.
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));

// A video's own path is `chat-video.spec.ts`'s: here, only that it takes it.
vi.mock("./chat-video", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chatVideoUpload: vi.fn(() => async () => ({ status: "cancelled" })),
}));

vi.mock("./photo-preview", () => ({
  describeChatPhoto: vi.fn(),
}));
const describePhoto = vi.mocked(describeChatPhoto);
const NOT_DESCRIBED = {
  width: null,
  height: null,
  thumbhash: null,
  previewUri: null,
};

/**
 * These pin the two decisions that are easy to get wrong and expensive to get
 * wrong: which picks are re-encoded, and whether a failure is ever silent.
 *
 * `vitest.setup.ts` mocks the picker to "permission denied / cancelled" by
 * default, so each happy-path test opts in explicitly.
 */

/**
 * One photo through the whole chat path, pick then upload: what the composer
 * runs for each photo in the tray, in the order it runs them.
 */
async function pickAndUploadPhoto(
  channelId: string,
  requestUploadUrl: OneLink,
) {
  const result = await pickChatPhotos();
  if (result.status !== "picked") return result;
  return uploadChatPhoto(result.photos[0]!, (body) =>
    requestUploadUrl({ id: channelId, body }),
  );
}

/** One file's link as these tests write it: `{ id, body }` in, a ticket out. */
type OneLink = (args: {
  id: string;
  body: Record<string, unknown>;
}) => Promise<unknown>;

/**
 * The pick's request (`POST /v1/channels/{id}/upload-urls`) answered one
 * file at a time by `single`, which sees each file's body with the pick's
 * `for_thread` folded in, as these tests were written against.
 */
function oneAtATime(single: OneLink): RequestUploadUrls {
  return async ({ id, body: { files, for_thread } }) => ({
    tickets: await Promise.all(
      files.map((file) =>
        single({
          id,
          body: for_thread === undefined ? file : { ...file, for_thread },
        }),
      ),
    ),
  });
}

const picker = vi.mocked(ImagePicker);
const fs = vi.mocked(FileSystem);
const manipulator = vi.mocked(ImageManipulator);

beforeEach(() => {
  describePhoto.mockReset();
  describePhoto.mockResolvedValue(NOT_DESCRIBED);
});

const ONLINE: NetworkState = {
  isOffline: () => false,
  subscribe: () => () => undefined,
};

const TICKET = {
  upload_url: "https://storage.example/put",
  storage_path: "chapters/c/chat/m/photo.jpg",
};

function picked(asset: Record<string, unknown>) {
  picker.launchImageLibraryAsync.mockResolvedValue({
    canceled: false,
    assets: [asset],
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetChatUploadersForTests();
  fs.getInfoAsync.mockResolvedValue({ exists: true, size: 2048 } as never);
  fs.uploadAsync.mockResolvedValue({ status: 200, body: "" } as never);
  // `vitest.setup.ts`'s module factory runs once, so what a test made the
  // camera and the library answer has to be put back after `clearAllMocks`.
  picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true } as never);
  picker.requestCameraPermissionsAsync.mockResolvedValue({
    granted: false,
    canAskAgain: true,
  } as never);
  picker.getCameraPermissionsAsync.mockResolvedValue({
    granted: false,
    canAskAgain: true,
  } as never);
  picker.launchCameraAsync.mockResolvedValue({ canceled: true } as never);
});

function grantedCamera() {
  picker.requestCameraPermissionsAsync.mockResolvedValue({
    granted: true,
    canAskAgain: true,
  } as never);
}

function shot(asset: Record<string, unknown>) {
  picker.launchCameraAsync.mockResolvedValue({
    canceled: false,
    assets: [asset],
  } as never);
}

describe("safeBasename", () => {
  it("strips a directory part, so a URI fallback shows as a file name", () => {
    // With no `fileName` the picker URI is all there is, and the attachment's
    // display name is the file, not where the picker cached it.
    expect(safeBasename("file:///var/tmp/IMG_0001.HEIC", "photo.jpg")).toBe(
      "IMG_0001.HEIC",
    );
  });

  it("strips a query string a provider URI carries", () => {
    expect(
      safeBasename("content://media/external/IMG_0002.jpg?w=640", "photo.jpg"),
    ).toBe("IMG_0002.jpg");
  });

  it("keeps a non-ASCII name as the member named it (#2783)", () => {
    // The API squashes the storage key itself (`safeObjectFilename`), so
    // the client has no reason to show `Caf_.jpg` for `Café.jpg`.
    expect(safeBasename("Café #2.jpg", "photo.jpg")).toBe("Café #2.jpg");
  });

  it("trims surrounding whitespace, including a no-break space", () => {
    expect(safeBasename(" beach.jpg\u00a0", "photo.jpg")).toBe("beach.jpg");
  });

  it("falls back when there is nothing usable left", () => {
    expect(safeBasename("///", "photo.jpg")).toBe("photo.jpg");
    expect(safeBasename("file:///tmp/.", "photo.jpg")).toBe("photo.jpg");
    expect(safeBasename("file:///tmp/\u3000", "photo.jpg")).toBe("photo.jpg");
  });
});

describe("resolveUploadable", () => {
  it("does NOT re-encode an animated GIF", async () => {
    // The whole point of the conditional transcode. A GIF sent as a file
    // already works through the `document` kind, and flattening it to JPEG
    // would silently drop the animation — a worse bug than the HEIC one this
    // transcode exists to fix.
    const result = await resolveUploadable({
      uri: "file:///reaction.gif",
      fileName: "reaction.gif",
      mimeType: "image/gif",
    });

    expect(result.contentType).toBe("image/gif");
    expect(result.uri).toBe("file:///reaction.gif");
    expect(manipulator.manipulate).not.toHaveBeenCalled();
  });

  it("does NOT re-encode a PNG, so transparency survives", async () => {
    const result = await resolveUploadable({
      uri: "file:///logo.png",
      fileName: "logo.png",
      mimeType: "image/png",
    });

    expect(result.contentType).toBe("image/png");
    expect(manipulator.manipulate).not.toHaveBeenCalled();
  });

  it("re-encodes HEIC to JPEG, and renames to match", async () => {
    // iOS hands HEIC back from the library. `image/heic` is on neither the
    // `document` allowlist nor the chat bucket, so without this the mint 400s.
    const result = await resolveUploadable({
      uri: "file:///IMG_0001.HEIC",
      fileName: "IMG_0001.HEIC",
      mimeType: "image/heic",
    });

    expect(manipulator.manipulate).toHaveBeenCalledWith(
      "file:///IMG_0001.HEIC",
    );
    expect(result.contentType).toBe("image/jpeg");
    expect(result.filename).toBe("IMG_0001.jpg");
    expect(result.uri).toBe("file:///out.jpg");
  });

  it("keeps a non-ASCII name through the HEIC transcode", async () => {
    const result = await resolveUploadable({
      uri: "file:///IMG.HEIC",
      fileName: "Été à Paris.HEIC",
      mimeType: "image/heic",
    });

    expect(result.filename).toBe("Été à Paris.jpg");
  });

  it("drops whitespace after the extension, which the avatar key would keep", async () => {
    // `normalizeExtension` trims, so `jpg` + U+00A0 passes the allowlist here and
    // at the API. `UserService` then builds the avatar key from the untrimmed
    // extension, `<uuid>.jpg` + U+00A0, and storage-api refuses it. The old
    // squash hid this by turning the name into `beach.jpg_`.
    const result = await resolveUploadable(
      {
        uri: "file:///var/tmp/ABC-123.jpg",
        fileName: "beach.jpg\u00a0",
        mimeType: "image/jpeg",
      },
      "image",
    );

    expect(result.filename).toBe("beach.jpg");
  });

  it("falls back to the extension when the picker reports no usable type", async () => {
    // Android sometimes reports application/octet-stream. A PNG, because it
    // is the type that goes up as picked: this pins that the extension alone
    // is enough to skip a transcode.
    const result = await resolveUploadable({
      uri: "file:///screen.png",
      fileName: "screen.png",
      mimeType: "application/octet-stream",
    });

    expect(result.contentType).toBe("image/png");
    expect(manipulator.manipulate).not.toHaveBeenCalled();
  });

  it("re-encodes a JPEG whose extension is off the allowlist, instead of refusing it", async () => {
    // A `.jfif` saved by Chrome reports image/jpeg. Accepting on the MIME
    // alone would skip the transcode and then be refused by
    // `inspectUploadFile`, which also requires an allowlisted extension —
    // telling the member "Chat accepts common images" about an actual JPEG.
    const result = await resolveUploadable({
      uri: "file:///photo.jfif",
      fileName: "photo.jfif",
      mimeType: "image/jpeg",
    });

    expect(manipulator.manipulate).toHaveBeenCalled();
    expect(result.filename).toBe("photo.jpg");
    expect(result.contentType).toBe("image/jpeg");
  });

  it("re-encodes when the picker supplies no filename at all", async () => {
    // iOS returns a null fileName for a limited-permission library pick.
    const result = await resolveUploadable({
      uri: "file:///var/tmp/ABC-123",
      fileName: null,
    });

    expect(result.contentType).toBe("image/jpeg");
    expect(result.filename.endsWith(".jpg")).toBe(true);
  });
});

describe("pickImages — jpeg (Ask's photos, #8327)", () => {
  it("re-encodes a tall PNG screenshot as a shrunk JPEG", async () => {
    picked({
      uri: "file:///shot.png",
      fileName: "shot.png",
      mimeType: "image/png",
      width: 1080,
      height: 9000,
    });

    const result = await pickImages(
      {
        kind: "image",
        jpeg: true,
        copy: { type: "t", size: "z" },
      },
      4,
    );

    expect(result.status).toBe("picked");
    if (result.status !== "picked") return;
    expect(result.images[0]).toEqual(
      expect.objectContaining({
        filename: "shot.jpg",
        contentType: "image/jpeg",
      }),
    );
    const context = manipulator.manipulate.mock.results.at(-1)?.value as {
      resize: ReturnType<typeof vi.fn>;
    };
    expect(context.resize).toHaveBeenCalledWith({ height: PHOTO_MAX_EDGE });
  });
});

describe("resolveUploadable — camera photos are shrunk", () => {
  function lastContext() {
    return manipulator.manipulate.mock.results.at(-1)?.value as {
      resize: ReturnType<typeof vi.fn>;
      renderAsync: ReturnType<typeof vi.fn>;
    };
  }

  it("shrinks a full-size camera JPEG to the long-edge cap", async () => {
    const result = await resolveUploadable({
      uri: "file:///IMG_0002.jpg",
      fileName: "IMG_0002.jpg",
      mimeType: "image/jpeg",
      width: 4032,
      height: 3024,
      fileSize: 4.1 * 1024 * 1024,
    });

    expect(manipulator.manipulate).toHaveBeenCalledWith("file:///IMG_0002.jpg");
    expect(lastContext().resize).toHaveBeenCalledWith({
      width: PHOTO_MAX_EDGE,
    });
    const rendered = await lastContext().renderAsync.mock.results[0]?.value;
    expect(rendered.saveAsync).toHaveBeenCalledWith({
      format: "jpeg",
      compress: PHOTO_JPEG_QUALITY,
    });
    expect(result).toEqual({
      uri: "file:///out.jpg",
      filename: "IMG_0002.jpg",
      contentType: "image/jpeg",
    });
  });

  it("caps the height of a portrait photo", async () => {
    await resolveUploadable({
      uri: "file:///IMG_0003.HEIC",
      fileName: "IMG_0003.HEIC",
      mimeType: "image/heic",
      width: 3024,
      height: 4032,
    });

    expect(lastContext().resize).toHaveBeenCalledWith({
      height: PHOTO_MAX_EDGE,
    });
  });

  it("re-encodes a JPEG of unknown size without resizing it", async () => {
    await resolveUploadable({
      uri: "file:///big.jpg",
      fileName: "big.jpg",
      mimeType: "image/jpeg",
      fileSize: 3 * 1024 * 1024,
    });
    expect(manipulator.manipulate).toHaveBeenCalledTimes(1);
    expect(lastContext().resize).not.toHaveBeenCalled();
  });

  it("re-encodes a small JPEG too, so its EXIF location never leaves the phone (#6470)", async () => {
    // A library photo within the size cap used to go up as picked, with the
    // GPS position the camera stored in it. The re-encode writes no EXIF.
    const small = await resolveUploadable({
      uri: "file:///small.jpg",
      fileName: "small.jpg",
      mimeType: "image/jpeg",
      width: 1200,
      height: 900,
      fileSize: 300 * 1024,
    });

    expect(manipulator.manipulate).toHaveBeenCalledWith("file:///small.jpg");
    expect(lastContext().resize).not.toHaveBeenCalled();
    const rendered = await lastContext().renderAsync.mock.results[0]?.value;
    expect(rendered.saveAsync).toHaveBeenCalledWith({
      format: "jpeg",
      compress: PHOTO_JPEG_QUALITY,
    });
    expect(small).toEqual({
      uri: "file:///out.jpg",
      filename: "small.jpg",
      contentType: "image/jpeg",
    });
  });

  it("never shrinks a PNG, whatever its size", async () => {
    const result = await resolveUploadable({
      uri: "file:///scan.png",
      fileName: "scan.png",
      mimeType: "image/png",
      width: 5000,
      height: 7000,
      fileSize: 20 * 1024 * 1024,
    });

    expect(manipulator.manipulate).not.toHaveBeenCalled();
    expect(result.uri).toBe("file:///scan.png");
  });
});

describe("pickAndUploadPhoto — size accounting", () => {
  it("measures the TRANSCODED file, not the picked one", async () => {
    // The decisive case: a quality-1.0 JPEG re-encode of a large HEIC is
    // routinely bigger than the HEIC. Trusting `asset.fileSize` here would
    // gate on the wrong number, declare the wrong `size_bytes`, and record the
    // wrong byteSize on every iOS photo.
    picked({
      uri: "file:///IMG_0001.HEIC",
      fileName: "IMG_0001.HEIC",
      mimeType: "image/heic",
      fileSize: 18 * 1024 * 1024,
    });
    // `file:///out.jpg` is what the mocked manipulator writes.
    fs.getInfoAsync.mockResolvedValue({
      exists: true,
      size: 35 * 1024 * 1024,
    } as never);
    const requestUploadUrl = vi.fn();

    const result = await pickAndUploadPhoto("channel-1", requestUploadUrl);

    expect(fs.getInfoAsync).toHaveBeenCalledWith("file:///out.jpg");
    expect(result).toEqual({
      status: "refused",
      reason: "Photos can be up to 25 MB.",
      retryable: false,
    });
    expect(requestUploadUrl).not.toHaveBeenCalled();
  });

  it("still trusts the picker's size when nothing was transcoded", async () => {
    picked({
      uri: "file:///screen.png",
      fileName: "screen.png",
      mimeType: "image/png",
      fileSize: 4096,
    });

    await pickAndUploadPhoto("channel-1", vi.fn().mockResolvedValue(TICKET));

    expect(fs.getInfoAsync).not.toHaveBeenCalled();
  });

  it("refuses instead of throwing when the picked asset cannot be stat'd", async () => {
    // A limited-permission iOS asset or an Android provider URI can make
    // getInfoAsync reject. Escaping here would become an unhandled rejection:
    // no chip, no hint, a spinner that just stops.
    picked({
      uri: "file:///gone.jpg",
      fileName: "gone.jpg",
      mimeType: "image/jpeg",
    });
    fs.getInfoAsync.mockRejectedValue(new Error("ENOENT") as never);

    const result = await pickAndUploadPhoto("channel-1", vi.fn());

    expect(result.status).toBe("refused");
  });

  it("refuses instead of throwing when the picker itself rejects", async () => {
    // Android rejects a second launchImageLibraryAsync while one is open.
    picker.launchImageLibraryAsync.mockRejectedValue(
      new Error("already active") as never,
    );

    const result = await pickAndUploadPhoto("channel-1", vi.fn());

    expect(result.status).toBe("refused");
  });
});

describe("pickAndUploadPhoto", () => {
  it("opens the library without asking to see it (#9544)", async () => {
    await pickAndUploadPhoto("channel-1", vi.fn());

    expect(picker.launchImageLibraryAsync).toHaveBeenCalledOnce();
  });

  it("reports a cancel as a cancel, not a failure", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
    } as never);

    const result = await pickAndUploadPhoto("channel-1", vi.fn());

    expect(result).toEqual({ status: "cancelled" });
  });

  it("refuses an oversized photo before spending a request", async () => {
    // Gate before minting: a 40 MB pick should cost no round trip and read as
    // a sentence, not as the bucket's raw non-JSON 400.
    picked({
      uri: "file:///big.jpg",
      fileName: "big.jpg",
      mimeType: "image/jpeg",
    });
    fs.getInfoAsync.mockResolvedValue({
      exists: true,
      size: 40 * 1024 * 1024,
    } as never);
    const requestUploadUrl = vi.fn();

    const result = await pickAndUploadPhoto("channel-1", requestUploadUrl);

    expect(result).toEqual({
      status: "refused",
      reason: "Photos can be up to 25 MB.",
      retryable: false,
    });
    expect(requestUploadUrl).not.toHaveBeenCalled();
    expect(fs.uploadAsync).not.toHaveBeenCalled();
  });

  it("declares the size so the API's own ceiling check runs", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    const requestUploadUrl = vi.fn().mockResolvedValue(TICKET);

    await pickAndUploadPhoto("channel-1", requestUploadUrl);

    expect(requestUploadUrl).toHaveBeenCalledWith({
      id: "channel-1",
      body: {
        filename: "photo.jpg",
        content_type: "image/jpeg",
        size_bytes: 2048,
      },
    });
  });

  it("mints with, and claims, the real non-ASCII name; only the key is squashed (#2783)", async () => {
    // Web sends `file.name` untouched. Mobile used to squash it client-side,
    // which was load-bearing until the API built keys with
    // `safeObjectFilename` (#2697): every reader then saw `Caf_.jpg`.
    picked({
      uri: "file:///var/tmp/ABC-123.jpg",
      fileName: "Café.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    const requestUploadUrl = vi.fn().mockResolvedValue({
      upload_url: "https://storage.example/put",
      storage_path: "chapters/c/chat/ch/m/Caf_.jpg",
    });

    const result = await pickAndUploadPhoto("channel-1", requestUploadUrl);

    expect(requestUploadUrl).toHaveBeenCalledWith({
      id: "channel-1",
      body: {
        filename: "Café.jpg",
        content_type: "image/jpeg",
        size_bytes: 2048,
      },
    });
    expect(result).toEqual({
      status: "attached",
      attachment: {
        storagePath: "chapters/c/chat/ch/m/Caf_.jpg",
        filename: "Café.jpg",
        contentType: "image/jpeg",
        byteSize: 2048,
        width: null,
        height: null,
        thumbhash: null,
      },
    });
  });

  it("PUTs the bytes and returns the claim the send will carry", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });

    const result = await pickAndUploadPhoto(
      "channel-1",
      vi.fn().mockResolvedValue(TICKET),
    );

    expect(fs.uploadAsync).toHaveBeenCalledWith(
      "https://storage.example/put",
      // The re-encoded copy, never the picked file with its EXIF (#6470).
      "file:///out.jpg",
      expect.objectContaining({
        httpMethod: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        // Not the default background session, which iOS runs slowly.
        sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
      }),
    );
    expect(result).toEqual({
      status: "attached",
      attachment: {
        storagePath: "chapters/c/chat/m/photo.jpg",
        filename: "photo.jpg",
        contentType: "image/jpeg",
        byteSize: 2048,
        width: null,
        height: null,
        thumbhash: null,
      },
    });
  });

  it("uploads the preview copy beside the photo and claims it with the size and placeholder", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    describePhoto.mockResolvedValue({
      width: 2560,
      height: 1920,
      thumbhash: "3OcRJYB4d3h/iIeHeEh3eIhw+j3A",
      previewUri: "file:///preview.jpg",
    });
    const requestUploadUrl = vi.fn().mockResolvedValue({
      ...TICKET,
      preview_upload_url: "https://storage.example/put-preview",
      preview_storage_path: "chapters/c/chat/m/preview/preview.jpg",
    });

    const result = await pickAndUploadPhoto("channel-1", requestUploadUrl);

    expect(requestUploadUrl).toHaveBeenCalledWith({
      id: "channel-1",
      body: expect.objectContaining({ with_preview: true }),
    });
    expect(fs.uploadAsync).toHaveBeenCalledWith(
      "https://storage.example/put-preview",
      "file:///preview.jpg",
      expect.objectContaining({ headers: { "Content-Type": "image/jpeg" } }),
    );
    expect(result).toEqual({
      status: "attached",
      attachment: expect.objectContaining({
        storagePath: "chapters/c/chat/m/photo.jpg",
        previewStoragePath: "chapters/c/chat/m/preview/preview.jpg",
        width: 2560,
        height: 1920,
        thumbhash: "3OcRJYB4d3h/iIeHeEh3eIhw+j3A",
      }),
    });
  });

  it("still sends the photo, without a preview, when only the preview PUT fails", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    describePhoto.mockResolvedValue({
      ...NOT_DESCRIBED,
      previewUri: "file:///preview.jpg",
    });
    fs.uploadAsync.mockImplementation((async (url: string) => ({
      status: url.endsWith("put-preview") ? 500 : 200,
    })) as never);

    const result = await pickAndUploadPhoto(
      "channel-1",
      vi.fn().mockResolvedValue({
        ...TICKET,
        preview_upload_url: "https://storage.example/put-preview",
        preview_storage_path: "chapters/c/chat/m/preview/preview.jpg",
      }),
    );

    expect(result).toMatchObject({ status: "attached" });
    expect(
      result.status === "attached" && result.attachment.previewStoragePath,
    ).toBeUndefined();
  });

  it("still sends the photo when the preview PUT throws (a dropped connection)", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    describePhoto.mockResolvedValue({
      ...NOT_DESCRIBED,
      previewUri: "file:///preview.jpg",
    });
    fs.uploadAsync.mockImplementation((async (url: string) => {
      if (url.endsWith("put-preview")) throw new Error("network lost");
      return { status: 200 };
    }) as never);

    const result = await pickAndUploadPhoto(
      "channel-1",
      vi.fn().mockResolvedValue({
        ...TICKET,
        preview_upload_url: "https://storage.example/put-preview",
        preview_storage_path: "chapters/c/chat/m/preview/preview.jpg",
      }),
    );

    expect(result).toMatchObject({ status: "attached" });
    expect(
      result.status === "attached" && result.attachment.previewStoragePath,
    ).toBeUndefined();
  });

  it("asks for no preview upload when the photo needs none", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    const requestUploadUrl = vi.fn().mockResolvedValue(TICKET);

    await pickAndUploadPhoto("channel-1", requestUploadUrl);

    expect(requestUploadUrl.mock.calls[0]![0].body).not.toHaveProperty(
      "with_preview",
    );
    expect(fs.uploadAsync).toHaveBeenCalledTimes(1);
  });

  it("refuses rather than staging a chip when the PUT fails", async () => {
    // A chip whose bytes never landed is the worst outcome: the send claims a
    // path that 404s on download.
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    fs.uploadAsync.mockResolvedValue({ status: 403, body: "" } as never);

    const result = await pickAndUploadPhoto(
      "channel-1",
      vi.fn().mockResolvedValue(TICKET),
    );

    expect(result.status).toBe("refused");
  });

  it("refuses rather than throwing when the mint returns a camelCase ticket", async () => {
    // `readSignedUpload` throws on the camelCase service shape. Mobile has no
    // toast, so an exception escaping here would be invisible to the member.
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });

    const result = await pickAndUploadPhoto(
      "channel-1",
      vi.fn().mockResolvedValue({
        signedUrl: "https://storage.example/put",
        storagePath: "chapters/c/chat/m/photo.jpg",
      }),
    );

    expect(result.status).toBe("refused");
    expect(fs.uploadAsync).not.toHaveBeenCalled();
  });
});

describe("uploadFailureReason", () => {
  it("words a thrown 4xx body through the shared map, never its field names", () => {
    expect(
      uploadFailureReason({
        statusCode: 400,
        message: 'Content type "image/tiff" is not allowed',
      }),
    ).toBe("That file type isn't supported.");
    // class-validator answers with a list, written for a developer.
    expect(
      uploadFailureReason({
        statusCode: 400,
        message: ["filename must be a string", "content_type is not allowed"],
      }),
    ).not.toMatch(/filename|content_type/);
  });

  it.each([
    [
      "a 500's framework text",
      { statusCode: 500, message: "Internal server error" },
    ],
    ["a body with no status", { message: "something" }],
    [
      "a native Error, which is platform jargon",
      new Error("NSURLErrorDomain -1009"),
    ],
    ["nothing at all", undefined],
  ])("shows the generic sentence for %s", (_label, err) => {
    expect(uploadFailureReason(err)).toBe(
      "Couldn't upload that photo. Try again in a moment.",
    );
  });

  it("tells a member to wait a minute after a 429, whatever its body says", () => {
    expect(
      uploadFailureReason({ statusCode: 429, message: "Too Many Requests" }),
    ).toBe("Too many requests in a short time. Wait a minute, then try again.");
  });

  it("reaches the chat composer too: a refused mint reads as the API's reason", async () => {
    vi.mocked(ImagePicker).launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: "file:///p.png", fileName: "p.png", mimeType: "image/png" },
      ],
    } as never);

    const result = await pickAndUploadPhoto(
      "channel-1",
      vi.fn().mockRejectedValue({
        statusCode: 403,
        message: "You do not have access to this channel",
      }),
    );

    expect(result).toEqual({
      status: "refused",
      reason: "You don't have access to this channel.",
      retryable: false,
    });
  });

  it("never crops a chat attachment: that re-encodes and drops GIF frames", async () => {
    await pickAndUploadPhoto("channel-1", vi.fn());

    const [options] = vi.mocked(ImagePicker).launchImageLibraryAsync.mock
      .calls[0] as [Record<string, unknown>];
    expect(options).not.toHaveProperty("allowsEditing");
    expect(options).not.toHaveProperty("aspect");
  });
});

describe("pickChatPhotos", () => {
  it("opens the library for several photos, in the order tapped", async () => {
    picked({ uri: "file:///a.jpg", width: 3024, height: 4032 });

    await pickChatPhotos();

    const [options] = picker.launchImageLibraryAsync.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(options).toMatchObject({
      allowsMultipleSelection: true,
      selectionLimit: CHAT_PHOTO_LIMIT,
      orderedSelection: true,
    });
  });

  it("says the library is going up before it opens", async () => {
    const opened = vi.fn();
    picker.launchImageLibraryAsync.mockImplementationOnce(async () => {
      expect(opened).toHaveBeenCalledOnce();
      return { canceled: true } as never;
    });
    expect(await pickChatPhotos(3, opened)).toEqual({ status: "cancelled" });
  });

  it("asks only for the room left in the tray", async () => {
    picked({ uri: "file:///a.jpg" });
    await pickChatPhotos(3);
    const [options] = picker.launchImageLibraryAsync.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(options).toMatchObject({ selectionLimit: 3 });
  });

  it("hands back the picker's own file to draw, and uploads nothing yet", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: "file:///a.HEIC", width: 3024, height: 4032 },
        { uri: "file:///b.jpg", width: 0, height: 0 },
      ],
    } as never);

    const result = await pickChatPhotos();

    expect(result.status).toBe("picked");
    if (result.status !== "picked") return;
    expect(
      result.photos.map(({ previewUri, width, height }) => ({
        previewUri,
        width,
        height,
      })),
    ).toEqual([
      { previewUri: "file:///a.HEIC", width: 3024, height: 4032 },
      // A size the picker could not read is unknown, not zero.
      { previewUri: "file:///b.jpg", width: null, height: null },
    ]);
    expect(fs.uploadAsync).not.toHaveBeenCalled();
    expect(manipulator.manipulate).not.toHaveBeenCalled();
  });

  it("reads a picker that throws as a sentence, never a rejection", async () => {
    picker.launchImageLibraryAsync.mockRejectedValue(new Error("busy"));
    const result = await pickChatPhotos();
    expect(result.status).toBe("refused");
  });
});

describe("a pick that threw is recorded, by the platform's own code (#9010)", () => {
  const copy = { type: "t", size: "z" };
  const options = { kind: "image" as const, copy };
  const TRY_AGAIN = "Couldn't add that photo. Try again in a moment.";
  const threw = Object.assign(
    new Error("Failed to write a file 'file:///cache/a.jpeg'"),
    { code: "ERR_FAILED_TO_WRITE_FILE" },
  );
  const record = [
    "upload-failed",
    { kind: "error", status: "none", code: "ERR_FAILED_TO_WRITE_FILE" },
    threw,
  ];
  let warned: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.mocked(captureUiEvent).mockClear();
    warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warned.mockRestore());

  it.each([
    ["the library, for chat", () => pickChatPhotos()],
    ["the library, for one photo", () => pickImage(options)],
    ["the library, for several", () => pickImages(options, 4)],
    ["the camera, for chat", () => takeChatPhoto()],
    ["the camera, for one photo", () => takeImage(options)],
  ])("%s", async (_, pick) => {
    grantedCamera();
    picker.launchImageLibraryAsync.mockRejectedValue(threw);
    picker.launchCameraAsync.mockRejectedValue(threw);

    expect(await pick()).toEqual({ status: "refused", reason: TRY_AGAIN });
    expect(vi.mocked(captureUiEvent).mock.calls).toEqual([record]);
    // The code alone: the message can hold a file's path.
    expect(warned.mock.calls).toEqual([
      ["A picked file couldn't be read: ERR_FAILED_TO_WRITE_FILE"],
    ]);
  });

  it.each([
    // A JPEG is not the wrong type: it can go again.
    ["a.jpg", "image/jpeg", { reason: TRY_AGAIN, retryable: true }],
    [
      "a.heic",
      "image/heic",
      {
        reason:
          "Chat accepts common images — JPEG, PNG, GIF and WebP (no SVG).",
        retryable: false,
      },
    ],
  ])("the re-encode of %s", async (fileName, mimeType, refusal) => {
    picked({ uri: `file:///${fileName}`, fileName, mimeType });
    const result = await pickChatPhotos();
    if (result.status !== "picked") throw new Error(result.status);
    manipulator.manipulate.mockImplementationOnce(() => {
      throw threw;
    });

    const sent = await uploadChatPhoto(result.photos[0]!, vi.fn());
    expect(sent).toEqual({
      status: "refused",
      ...refusal,
    });
    expect(vi.mocked(captureUiEvent).mock.calls).toEqual([record]);
  });
});

describe("takeChatPhoto (#6464)", () => {
  it("opens the camera for one photo, without the crop, reading EXIF for its date", async () => {
    grantedCamera();
    shot({ uri: "file:///cam.jpg", width: 4032, height: 3024 });

    const result = await takeChatPhoto();

    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(picker.launchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: ["images"],
      allowsEditing: false,
      exif: true,
    });
    expect(result).toMatchObject({
      status: "picked",
      photos: [
        {
          previewUri: "file:///cam.jpg",
          width: 4032,
          height: 3024,
        },
      ],
    });
    // Staged only: nothing goes up until the tray uploads it.
    expect(fs.uploadAsync).not.toHaveBeenCalled();
  });

  it("asks again in a sentence while the OS still can", async () => {
    expect(await takeChatPhoto()).toEqual({
      status: "refused",
      reason: CAMERA_COPY.askAccess,
    });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it("says the camera is off in Settings when it was off before the tap", async () => {
    picker.getCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    const opened = vi.fn();
    expect(await takeChatPhoto(opened)).toEqual({
      status: "blocked",
      reason: CAMERA_COPY.settingsAccess,
    });
    // The OS won't show its prompt again, so it isn't asked.
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
  });

  it("reads a first decline on iOS as the hint, not Settings", async () => {
    // iOS reports canAskAgain false the moment the member taps Don't Allow.
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    expect(await takeChatPhoto()).toEqual({
      status: "refused",
      reason: CAMERA_COPY.askAccess,
    });
  });

  it("reads a backed-out camera as cancelled, and a throw as a sentence", async () => {
    grantedCamera();
    const opened = vi.fn();
    expect(await takeChatPhoto(opened)).toEqual({ status: "cancelled" });
    expect(opened).toHaveBeenCalledOnce();
    picker.launchCameraAsync.mockRejectedValue(new Error("busy"));
    expect((await takeChatPhoto()).status).toBe("refused");
  });

  it("re-encodes even a small camera JPEG on upload, so its metadata stays home", async () => {
    grantedCamera();
    shot({
      uri: "file:///cam.jpg",
      fileName: "cam.jpg",
      mimeType: "image/jpeg",
      width: 1200,
      height: 900,
      fileSize: 200 * 1024,
    });
    const taken = await takeChatPhoto();
    if (taken.status !== "picked") throw new Error(taken.status);

    const requestUploadUrl = vi.fn().mockResolvedValue(TICKET);
    const result = await uploadChatPhoto(taken.photos[0]!, requestUploadUrl);

    expect(manipulator.manipulate).toHaveBeenCalledWith("file:///cam.jpg");
    expect(result.status).toBe("attached");
    // The re-encode's bytes are what went up.
    expect(fs.uploadAsync.mock.calls[0]![1]).toBe("file:///out.jpg");
  });
});

describe("the capture time (#7567)", () => {
  it("keeps only the date from the picker's EXIF and writes it into the re-encode", async () => {
    grantedCamera();
    shot({
      uri: "file:///cam.jpg",
      fileName: "cam.jpg",
      mimeType: "image/jpeg",
      width: 1200,
      height: 900,
      exif: {
        "{Exif}": { DateTimeOriginal: "2025:06:01 14:30:05" },
        "{GPS}": { Latitude: 40.44 },
      },
    });
    const taken = await takeChatPhoto();
    if (taken.status !== "picked") throw new Error(taken.status);
    const asset = taken.photos[0]!.asset;
    // The location is gone from what the tray holds.
    expect(asset.exif).toBeNull();
    expect(asset.takenAt).toEqual({ dateTime: "2025:06:01 14:30:05" });

    // A bare JPEG the re-encode "wrote": start, one table, scan, end.
    const bare = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xdb, 0x00, 0x03, 0x00, 0xff, 0xda, 0x00, 0x02, 0x12,
      0xff, 0xd9,
    ]);
    fs.readAsStringAsync.mockResolvedValueOnce(
      btoa(String.fromCharCode(...bare)),
    );
    const result = await uploadChatPhoto(
      taken.photos[0]!,
      vi.fn().mockResolvedValue(TICKET),
    );
    expect(result.status).toBe("attached");
    const [uri, written] = fs.writeAsStringAsync.mock.calls.at(-1)!;
    expect(uri).toBe("file:///out.jpg");
    const bytes = Uint8Array.from(atob(written), (c) => c.charCodeAt(0));
    expect(jpegExif(bytes)?.taken).toEqual({ dateTime: "2025:06:01 14:30:05" });
  });
});

describe("takeImage (#6464)", () => {
  const copy = { type: "t", size: "z" };

  it("gates one shot as a pick, re-encoded, uploading nothing", async () => {
    grantedCamera();
    shot({
      uri: "file:///cam.jpg",
      fileName: "cam.jpg",
      mimeType: "image/jpeg",
      width: 1200,
      height: 900,
    });
    const result = await takeImage({ kind: "image", copy });
    expect(result).toMatchObject({
      status: "picked",
      image: { uri: "file:///out.jpg", contentType: "image/jpeg" },
    });
    expect(fs.uploadAsync).not.toHaveBeenCalled();
  });

  it("says the camera's own refusal, not the library's", async () => {
    expect(await takeImage({ kind: "image", copy })).toEqual({
      status: "refused",
      reason: CAMERA_COPY.askAccess,
    });
  });
});

describe("chat's camera note and recoverChatPhotos (Android, #6464)", () => {
  const picker = vi.mocked(ImagePicker);
  const stranded = {
    canceled: false,
    assets: [{ uri: "file:///stranded.jpg", width: 4032, height: 3024 }],
  };
  function memory(initial: Record<string, string> = {}) {
    const items = new Map(Object.entries(initial));
    return {
      items,
      getItem: vi.fn(async (key: string) => items.get(key) ?? null),
      setItem: vi.fn(async (key: string, value: string) => {
        items.set(key, value);
      }),
      removeItem: vi.fn(async (key: string) => {
        items.delete(key);
      }),
    };
  }
  const note = (channelId: string, at = Date.now()) => ({
    "frapp.mobile.chat-camera-open": JSON.stringify({ channelId, at }),
  });

  beforeEach(() => {
    picker.getPendingResultAsync.mockReset().mockResolvedValue(null);
  });

  it("notes the channel while the camera is up, and clears it after", async () => {
    const storage = memory();
    let seen: string | undefined;
    picker.launchCameraAsync.mockImplementationOnce(async () => {
      seen = storage.items.get("frapp.mobile.chat-camera-open");
      return { canceled: true } as never;
    });
    picker.getCameraPermissionsAsync.mockResolvedValueOnce({
      granted: true,
      canAskAgain: true,
    } as never);
    await takeChatPhotoFor("c1", undefined, storage);
    expect(JSON.parse(seen!)).toMatchObject({ channelId: "c1" });
    expect(storage.items.size).toBe(0);
  });

  it("hands the stranded shot back to its own channel, once", async () => {
    const storage = memory(note("c1"));
    picker.getPendingResultAsync.mockResolvedValue(stranded as never);
    expect(await recoverChatPhotos("c1", storage)).toEqual([
      expect.objectContaining({
        previewUri: "file:///stranded.jpg",
      }),
    ]);
    expect(await recoverChatPhotos("c1", storage)).toBeNull();
  });

  it("never takes a stranded pick when chat's camera wasn't open", async () => {
    // An album, task or profile pick strands in the same app-wide slot.
    picker.getPendingResultAsync.mockResolvedValue(stranded as never);
    expect(await recoverChatPhotos("c1", memory())).toBeNull();
    expect(picker.getPendingResultAsync).not.toHaveBeenCalled();
  });

  it("leaves another channel's shot for that channel", async () => {
    const storage = memory(note("c2"));
    expect(await recoverChatPhotos("c1", storage)).toBeNull();
    expect(storage.items.size).toBe(1);
    expect(picker.getPendingResultAsync).not.toHaveBeenCalled();
  });

  it("drops a stale note without asking", async () => {
    const storage = memory(note("c1", Date.now() - 31 * 60 * 1000));
    expect(await recoverChatPhotos("c1", storage)).toBeNull();
    expect(storage.items.size).toBe(0);
    expect(picker.getPendingResultAsync).not.toHaveBeenCalled();
  });

  it("finds nothing on a cancel, an error result, or a throw", async () => {
    for (const pending of [
      { canceled: true, assets: null },
      { code: "ERR", message: "x" },
    ]) {
      picker.getPendingResultAsync.mockResolvedValueOnce(pending as never);
      expect(await recoverChatPhotos("c1", memory(note("c1")))).toBeNull();
    }
    picker.getPendingResultAsync.mockRejectedValueOnce(new Error("boom"));
    expect(await recoverChatPhotos("c1", memory(note("c1")))).toBeNull();
  });
});

// Restart to update waits while this counts (#7103): the mint, the PUT and,
// for a photo that replaces one thing, its confirm.
describe("counting uploads in flight", () => {
  const IMAGE = {
    uri: "file:///photo.jpg",
    filename: "photo.jpg",
    contentType: "image/jpeg",
    byteSize: 2048,
  };

  it("counts an upload from its mint to the end of its PUT", async () => {
    const seen: number[] = [];
    const mint = vi.fn(async () => {
      seen.push(uploadsInFlight());
      return TICKET;
    });
    fs.uploadAsync.mockImplementation((async () => {
      seen.push(uploadsInFlight());
      return { status: 200, body: "" };
    }) as never);
    const result = await uploadPickedImage(IMAGE, mint);
    expect(result.status).toBe("uploaded");
    expect(seen).toEqual([1, 1]);
    expect(uploadsInFlight()).toBe(0);
  });

  it("keeps a profile photo counted through its confirm", async () => {
    picked({
      uri: "file:///photo.jpg",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    let duringConfirm = -1;
    const result = await pickUploadAndConfirmImage({
      kind: "image",
      requestUploadUrl: vi.fn().mockResolvedValue(TICKET),
      confirm: async () => {
        duringConfirm = uploadsInFlight();
      },
      copy: { type: "t", size: "z" },
    });
    expect(result).toEqual({ status: "updated" });
    expect(duringConfirm).toBeGreaterThan(0);
    expect(uploadsInFlight()).toBe(0);
  });

  it("takes the photo with the camera when asked to, and says a camera that's off as a refusal", async () => {
    grantedCamera();
    shot({
      uri: "file:///shot.jpg",
      fileName: "shot.jpg",
      mimeType: "image/jpeg",
      fileSize: 2048,
    });
    const options = {
      kind: "image" as const,
      requestUploadUrl: vi.fn().mockResolvedValue(TICKET),
      confirm: vi.fn().mockResolvedValue({}),
      copy: { type: "t", size: "z" },
      source: "camera" as const,
      cropSquare: true,
    };
    expect(await pickUploadAndConfirmImage(options)).toEqual({
      status: "updated",
    });
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(picker.launchCameraAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }),
    );
    picker.getCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    const blocked = await pickUploadAndConfirmImage(options);
    expect(blocked.status).toBe("refused");
  });
});

describe("uploadChatPick (one request per pick, #8530)", () => {
  function pickOf(...names: string[]) {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: names.map((name) => ({
        uri: `file:///${name}`,
        fileName: name,
        mimeType: "image/jpeg",
        fileSize: 1024,
        width: 100,
        height: 100,
      })),
    } as never);
    return pickChatPhotos();
  }

  function ticketsFor(files: readonly { filename: string }[]) {
    return {
      tickets: files.map((file) => ({
        upload_url: `https://storage.example/put/${file.filename}`,
        storage_path: `chapters/c/chat/m/${file.filename}`,
      })),
    };
  }

  it("asks once for every photo's link, and each photo PUTs its own", async () => {
    const result = await pickOf("a.jpg", "b.jpg", "c.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    const requestUploadUrls = vi.fn(
      async ({ body }: { body: { files: { filename: string }[] } }) =>
        ticketsFor(body.files),
    );

    const uploads = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net: ONLINE,
      forThread: true,
    });
    const signal = new AbortController().signal;
    // Run as the box's slots would: the last photo's turn first is fine.
    const done = await Promise.all(
      [2, 0, 1].map((index) => uploads[index]!(undefined, signal)),
    );

    expect(requestUploadUrls).toHaveBeenCalledTimes(1);
    expect(requestUploadUrls).toHaveBeenCalledWith({
      id: "ch1",
      signal: expect.any(AbortSignal),
      body: {
        files: [
          expect.objectContaining({ filename: "a.jpg" }),
          expect.objectContaining({ filename: "b.jpg" }),
          expect.objectContaining({ filename: "c.jpg" }),
        ],
        for_thread: true,
      },
    });
    expect(done.map((upload) => upload.status)).toEqual([
      "attached",
      "attached",
      "attached",
    ]);
    expect(
      done.map((upload) =>
        upload.status === "attached" ? upload.attachment.storagePath : null,
      ),
    ).toEqual([
      "chapters/c/chat/m/c.jpg",
      "chapters/c/chat/m/a.jpg",
      "chapters/c/chat/m/b.jpg",
    ]);
  });

  it("asks once even when only one photo may upload at a time", async () => {
    const result = await pickOf("a.jpg", "b.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    const requestUploadUrls = vi.fn(
      async ({ body }: { body: { files: { filename: string }[] } }) =>
        ticketsFor(body.files),
    );
    const uploads = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net: ONLINE,
    });
    const signal = new AbortController().signal;

    const first = await uploads[0]!(undefined, signal);
    const second = await uploads[1]!(undefined, signal);

    expect(first.status).toBe("attached");
    expect(second.status).toBe("attached");
    expect(requestUploadUrls).toHaveBeenCalledTimes(1);
  });

  it("fails every photo of the pick when its request fails, and a retry asks for another link", async () => {
    const result = await pickOf("a.jpg", "b.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    const requestUploadUrls = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockImplementation(
        async ({ body }: { body: { files: { filename: string }[] } }) =>
          ticketsFor(body.files),
      );
    const uploads = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net: ONLINE,
    });
    const signal = new AbortController().signal;
    vi.mocked(captureUiEvent).mockClear();

    const failed = await failingOnline(() =>
      Promise.all(uploads.map((upload) => upload(undefined, signal))),
    );
    expect(failed).toEqual([
      expect.objectContaining({ status: "refused", retryable: true }),
      expect.objectContaining({ status: "refused", retryable: true }),
    ]);
    // One record a photo, though both failed on one request (#8706).
    const record = [
      "upload-failed",
      { kind: "network", status: "none", code: "TypeError" },
      expect.any(TypeError),
    ];
    expect(vi.mocked(captureUiEvent).mock.calls).toEqual([record, record]);

    const retried = await uploads[1]!(undefined, signal);
    expect(retried.status).toBe("attached");
    expect(requestUploadUrls).toHaveBeenCalledTimes(2);
    expect(requestUploadUrls).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: { files: [expect.objectContaining({ filename: "b.jpg" })] },
      }),
    );
  });

  it("offers another try after the upload limit or a failed PUT, never after a refusal (#8544)", async () => {
    const result = await pickOf("a.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    const signal = new AbortController().signal;
    const failing = async (requestUploadUrls: RequestUploadUrls) => {
      // Each asks as if nothing had been asked before it.
      resetChatUploadersForTests();
      const [upload] = uploadChatPick("ch1", result.photos, requestUploadUrls, {
        net: ONLINE,
      });
      const landed = await failingOnline(() => upload!(undefined, signal));
      if (landed.status !== "refused") throw new Error(landed.status);
      return landed.retryable;
    };
    const refusing = (statusCode: number) =>
      vi.fn().mockRejectedValue({ statusCode, message: "No" });

    expect(await failing(refusing(429))).toBe(true);
    expect(await failing(refusing(503))).toBe(true);
    expect(await failing(refusing(403))).toBe(false);
    expect(await failing(refusing(400))).toBe(false);

    fs.uploadAsync.mockRejectedValueOnce(
      new Error("The network connection was lost.") as never,
    );
    expect(
      await failing(
        vi.fn(async ({ body }: { body: { files: { filename: string }[] } }) =>
          ticketsFor(body.files),
        ) as unknown as RequestUploadUrls,
      ),
    ).toBe(true);
  });

  it("reads the real answer out of Storage's 400, and offers no other try for a type it won't take (#8544)", async () => {
    const result = await pickOf("a.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    fs.uploadAsync.mockResolvedValueOnce({
      status: 400,
      body: JSON.stringify({ statusCode: "415", error: "invalid_mime_type" }),
      headers: {},
    } as never);
    const [upload] = uploadChatPick(
      "ch1",
      result.photos,
      vi.fn(async ({ body }: { body: { files: { filename: string }[] } }) =>
        ticketsFor(body.files),
      ) as unknown as RequestUploadUrls,
      { net: ONLINE },
    );

    expect(await upload!(undefined, new AbortController().signal)).toEqual(
      expect.objectContaining({
        status: "refused",
        retryable: false,
        reason: STATUS_ERROR_COPY[415],
      }),
    );
  });

  it("stops a removed photo's wait without PUTting it", async () => {
    const result = await pickOf("a.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    let answer: (value: unknown) => void = () => undefined;
    const requestUploadUrls = vi.fn(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    ) as unknown as RequestUploadUrls;
    const uploads = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net: ONLINE,
    });
    const removed = new AbortController();

    const running = uploads[0]!(undefined, removed.signal);
    await vi.waitFor(() => expect(requestUploadUrls).toHaveBeenCalled());
    removed.abort(new Error("removed"));
    expect(await running).toEqual({ status: "cancelled" });
    answer(ticketsFor([{ filename: "a.jpg" }]));

    expect(fs.uploadAsync).not.toHaveBeenCalled();
  });

  it("stops a removed photo's PUT, and its preview's (#8543)", async () => {
    describePhoto.mockResolvedValue({
      ...NOT_DESCRIBED,
      previewUri: "file:///preview.jpg",
    });
    const result = await pickOf("a.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    // PUTs that never end on their own.
    fs.uploadAsync
      .mockImplementationOnce(() => new Promise(() => undefined))
      .mockImplementationOnce(() => new Promise(() => undefined));
    fs.createUploadTask.mockClear();
    const uploads = uploadChatPick(
      "ch1",
      result.photos,
      vi.fn(async () => ({
        tickets: [
          {
            ...TICKET,
            preview_upload_url: "https://storage.example/put-preview",
            preview_storage_path: "chapters/c/chat/m/preview/preview.jpg",
          },
        ],
      })),
      { net: ONLINE },
    );
    const removed = new AbortController();

    const running = uploads[0]!(undefined, removed.signal);
    await vi.waitFor(() => expect(fs.uploadAsync).toHaveBeenCalledTimes(2));
    const tasks = fs.createUploadTask.mock.results.map(({ value }) => value);
    for (const task of tasks) expect(task.cancelAsync).not.toHaveBeenCalled();
    removed.abort();
    expect(await running).toEqual({ status: "cancelled" });
    for (const task of tasks) expect(task.cancelAsync).toHaveBeenCalledOnce();
  });

  it("asks for links once the phone is back online, and again when the connection goes as it asks (#9543)", async () => {
    const result = await pickOf("a.jpg", "b.jpg");
    if (result.status !== "picked") throw new Error(result.status);
    const { net, go } = network(false);
    const requestUploadUrls = vi
      .fn(async ({ body }: { body: { files: { filename: string }[] } }) =>
        ticketsFor(body.files),
      )
      .mockImplementationOnce(async () => {
        void go(false);
        throw new TypeError("Network request failed");
      });
    const uploads = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net,
    });
    const signal = new AbortController().signal;
    const landing = Promise.all(
      uploads.map((upload) => upload(undefined, signal)),
    );
    await heard();
    expect(requestUploadUrls).not.toHaveBeenCalled();
    await go(true);
    await vi.waitFor(() => expect(requestUploadUrls).toHaveBeenCalledOnce());
    await go(true);
    expect((await landing).map(({ status }) => status)).toEqual([
      "attached",
      "attached",
    ]);
    expect(requestUploadUrls).toHaveBeenCalledTimes(2);
  });
});

/**
 * iOS pauses an app within seconds of its being left and cuts its uploads off.
 * On 2027-01-01 that failed a chat photo 2.7 seconds after its member left,
 * and emailed an alert meant for refusals and crashes.
 */
describe("an upload cut off by leaving the app", () => {
  const lost = () =>
    Object.assign(new Error("Unable to upload the file: 'lost'"), {
      code: "ERR_FILESYSTEM_CANNOT_UPLOAD",
    });
  const photo = {
    uri: "file:///cache/a.jpg",
    filename: "a.jpg",
    contentType: "image/jpeg",
    byteSize: 2048,
  };
  const app = vi.mocked(AppState);
  const listeners = new Set<(next: AppStateStatus) => void>();
  const move = (to: AppStateStatus) => {
    app.currentState = to;
    for (const listener of [...listeners]) listener(to);
  };
  /** A PUT cut off `state`s into leaving the app, in the order iOS says it. */
  const cutOffAfter =
    (...states: AppStateStatus[]) =>
    async () => {
      states.forEach(move);
      throw lost();
    };
  const settled = async (upload: Promise<unknown>) => {
    let done = false;
    void upload.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    return done;
  };

  beforeEach(() => {
    app.currentState = "active";
    app.addEventListener.mockImplementation(((
      _: string,
      listener: (next: AppStateStatus) => void,
    ) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    }) as never);
  });
  afterEach(() => {
    // Nothing is left listening, however the upload ended.
    expect(listeners.size).toBe(0);
    app.currentState = "active";
    app.addEventListener.mockImplementation(
      () => ({ remove: vi.fn() }) as never,
    );
  });

  it("starts over on a link of its own once the member is back, and says nothing of a failure", async () => {
    fs.uploadAsync.mockImplementationOnce(
      cutOffAfter("inactive", "background") as never,
    );
    const requestLink = vi
      .fn()
      .mockResolvedValueOnce({ ...TICKET, upload_url: "https://s/first" })
      .mockResolvedValueOnce({ ...TICKET, upload_url: "https://s/second" });
    const onProgress = vi.fn();

    const upload = uploadPickedImage(photo, requestLink, { onProgress });
    expect(await settled(upload)).toBe(false);
    // Still one upload to the rest of the app, so Restart to update waits.
    expect(uploadsInFlight()).toBe(1);
    expect(fs.uploadAsync).toHaveBeenCalledTimes(1);

    move("active");
    expect((await upload).status).toBe("uploaded");
    expect(fs.uploadAsync.mock.calls.map(([url]) => url)).toEqual([
      "https://s/first",
      "https://s/second",
    ]);
    // The ring starts over with it.
    expect(onProgress).toHaveBeenCalledWith(0);
    expect(uploadsInFlight()).toBe(0);
    expect(captureUiEvent).not.toHaveBeenCalled();
  });

  it("starts over one whose turn came with the app already left", async () => {
    move("background");
    fs.uploadAsync.mockImplementationOnce(cutOffAfter() as never);
    const upload = uploadPickedImage(photo, async () => TICKET);
    expect(await settled(upload)).toBe(false);
    move("active");
    expect((await upload).status).toBe("uploaded");
  });

  it("starts over at once when the failure is heard after the member is back", async () => {
    fs.uploadAsync.mockImplementationOnce(
      cutOffAfter("background", "active") as never,
    );
    const landed = await uploadPickedImage(photo, async () => TICKET);
    expect(landed.status).toBe("uploaded");
    expect(fs.uploadAsync).toHaveBeenCalledTimes(2);
  });

  it("starts over each time the app is left, and reports one that fails with the app in front", async () => {
    fs.uploadAsync
      .mockImplementationOnce(cutOffAfter("background", "active") as never)
      .mockImplementationOnce(cutOffAfter("background", "active") as never)
      .mockRejectedValueOnce(lost() as never);
    const landed = await uploadPickedImage(photo, async () => TICKET);
    expect(landed).toMatchObject({ status: "refused", retryable: true });
    expect(fs.uploadAsync).toHaveBeenCalledTimes(3);
  });

  it("doesn't start over for the notification shade, or for a file the bucket refused", async () => {
    fs.uploadAsync.mockImplementationOnce(
      cutOffAfter("inactive", "active") as never,
    );
    expect((await uploadPickedImage(photo, async () => TICKET)).status).toBe(
      "refused",
    );
    expect(fs.uploadAsync).toHaveBeenCalledTimes(1);

    fs.uploadAsync.mockImplementationOnce((async () => {
      move("background");
      move("active");
      return { status: 415, body: "", headers: {} };
    }) as never);
    expect(await uploadPickedImage(photo, async () => TICKET)).toMatchObject({
      status: "refused",
      retryable: false,
    });
    expect(fs.uploadAsync).toHaveBeenCalledTimes(2);
  });

  it("stops waiting when the member removes the photo", async () => {
    fs.uploadAsync.mockImplementationOnce(cutOffAfter("background") as never);
    const removed = new AbortController();
    const upload = uploadPickedImage(photo, async () => TICKET, {
      signal: removed.signal,
    });
    expect(await settled(upload)).toBe(false);
    removed.abort();
    expect((await upload).status).toBe("refused");
    move("active");
    expect(fs.uploadAsync).toHaveBeenCalledTimes(1);
  });

  it("asks for a chat photo's own link the second time, not the pick's again", async () => {
    picked({ uri: "file:///a.png", mimeType: "image/png", fileSize: 2048 });
    const result = await pickChatPhotos();
    if (result.status !== "picked") throw new Error(result.status);
    fs.uploadAsync.mockImplementationOnce(
      cutOffAfter("background", "active") as never,
    );
    const requestUploadUrls = vi.fn(oneAtATime(async () => TICKET));
    const removed = new AbortController();
    const [upload] = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net: ONLINE,
      forThread: true,
      removed: [removed.signal],
    });

    const landed = await upload!(undefined, removed.signal);

    expect(landed.status).toBe("attached");
    expect(requestUploadUrls).toHaveBeenCalledTimes(2);
    // So removing the photo stops that request too.
    const { signal } = requestUploadUrls.mock.calls[1]![0];
    expect(signal!.aborted).toBe(false);
    removed.abort();
    expect(signal!.aborted).toBe(true);
    expect(requestUploadUrls.mock.calls[1]![0].body).toMatchObject({
      files: [expect.objectContaining({ content_type: "image/png" })],
      for_thread: true,
    });
  });

  it("asks again for the whole pick's links when leaving cut that request off", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: ["a.png", "b.png"].map((name) => ({
        uri: `file:///${name}`,
        fileName: name,
        mimeType: "image/png",
        fileSize: 2048,
      })),
    } as never);
    const result = await pickChatPhotos();
    if (result.status !== "picked") throw new Error(result.status);
    const answer = oneAtATime(async () => TICKET);
    const requestUploadUrls = vi.fn(answer).mockImplementationOnce(async () => {
      move("background");
      move("active");
      throw new TypeError("Network request failed");
    });
    const uploads = uploadChatPick("ch1", result.photos, requestUploadUrls, {
      net: ONLINE,
    });
    const signal = new AbortController().signal;

    // One at a time, as a photo waiting for a slot: it starts once the app is back.
    const first = await uploads[0]!(undefined, signal);
    const second = await uploads[1]!(undefined, signal);

    expect([first.status, second.status]).toEqual(["attached", "attached"]);
    expect(
      requestUploadUrls.mock.calls.map(([{ body }]) => body.files.length),
    ).toEqual([2, 2]);
  });

  it("asks for a photo's own link when the pick's lapsed before its turn came", async () => {
    const own = vi.fn(async () => "own");
    const link = batchLink(Promise.resolve("batch"), own);
    const body = { filename: "a.jpg", content_type: "image/jpeg" } as never;
    await Promise.resolve();
    // Two hours on, when Storage no longer takes it.
    const now = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.now() + 2 * 3_600_000);
    expect(await link(body)).toBe("own");
    now.mockRestore();
    const fresh = batchLink(Promise.resolve("batch"), own);
    expect([await fresh(body), await fresh(body)]).toEqual(["batch", "own"]);
  });

  it("records a lost connection as one, and a file that has gone or a crash of our own as an error", async () => {
    const recorded = async (error: Error) => {
      vi.mocked(captureUiEvent).mockClear();
      fs.uploadAsync.mockRejectedValueOnce(error as never);
      await uploadPickedImage(photo, async () => TICKET);
      return vi.mocked(captureUiEvent).mock.calls.map(([, facts]) => facts);
    };
    expect(await recorded(lost())).toEqual([
      { kind: "network", status: "none", code: "ERR_FILESYSTEM_CANNOT_UPLOAD" },
    ]);
    expect(
      await recorded(new TypeError("uploadAsync is not a function")),
    ).toEqual([{ kind: "error", status: "none", code: "TypeError" }]);

    // Or the phone drops it and says nothing.
    vi.mocked(captureUiEvent).mockClear();
    fs.uploadAsync.mockResolvedValueOnce(null as never);
    await uploadPickedImage(photo, async () => TICKET);
    expect(vi.mocked(captureUiEvent).mock.calls[0]![1]).toMatchObject({
      kind: "network",
    });

    fs.getInfoAsync.mockResolvedValue({ exists: false } as never);
    expect(await recorded(lost())).toEqual([
      { kind: "error", status: "none", code: "UploadFileGoneError" },
    ]);
  });
});

describe("a chapter's logo", () => {
  const pickLogo = async (mimeType: string) => {
    picked({
      uri: "file:///crest.webp",
      fileName: "crest.webp",
      mimeType,
      width: 200,
      height: 200,
      fileSize: 900,
    });
    const result = await pickImage({
      kind: "image",
      avatar: "logo",
      copy: { type: "", size: "" },
    });
    return result.status === "picked" ? result.image : null;
  };

  it("goes as a PNG when it is a WebP, however small: a printed page takes none", async () => {
    expect(await pickLogo("image/webp")).toMatchObject({
      filename: "crest.png",
      contentType: "image/png",
    });
  });
});

describe("chatUpload (each photo staged as it is tapped, #9544)", () => {
  const asset = (name: string) => ({
    uri: `file:///${name}`,
    fileName: name,
    mimeType: "image/jpeg",
    fileSize: 1024,
    width: 100,
    height: 100,
    type: "image" as const,
    takenAt: null,
  });
  const links = () =>
    vi.fn(async ({ body }: { body: { files: { filename: string }[] } }) => ({
      tickets: body.files.map((file) => ({
        upload_url: `https://storage.example/put/${file.filename}`,
        storage_path: `chapters/c/chat/m/${file.filename}`,
      })),
    }));
  const live = () => new AbortController().signal;

  it("asks once for photos tapped one after another, each staged on its own", async () => {
    const requestUploadUrls = links();
    const options = { net: ONLINE };

    const first = chatUpload(
      "tapped",
      chatPhotoOf(asset("a.jpg")),
      requestUploadUrls,
      options,
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    const second = chatUpload(
      "tapped",
      chatPhotoOf(asset("b.jpg")),
      requestUploadUrls,
      options,
    );

    const done = await Promise.all([
      first(undefined, live()),
      second(undefined, live()),
    ]);

    expect(done.map(({ status }) => status)).toEqual(["attached", "attached"]);
    expect(requestUploadUrls).toHaveBeenCalledTimes(1);
    expect(
      requestUploadUrls.mock.calls[0]![0].body.files.map(
        ({ filename }) => filename,
      ),
    ).toEqual(["a.jpg", "b.jpg"]);
  });

  it("waits for a photo still on its way out of the library, then sends it", async () => {
    const requestUploadUrls = links();
    let land!: (photo: ReturnType<typeof chatPhotoOf>) => void;
    const file = new Promise<ReturnType<typeof chatPhotoOf>>(
      (resolve) => (land = resolve),
    );
    const upload = chatUpload("landing", file, requestUploadUrls, {
      net: ONLINE,
    });
    const result = upload(undefined, live());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(manipulator.manipulate).not.toHaveBeenCalled();

    land(chatPhotoOf(asset("a.jpg")));

    expect(await result).toMatchObject({
      status: "attached",
      attachment: { storagePath: "chapters/c/chat/m/a.jpg" },
    });
  });

  it("fails with the library's sentence when the file never came, asking for nothing", async () => {
    const requestUploadUrls = links();
    const upload = chatUpload(
      "never",
      Promise.reject(
        new PickEndedError("That photo is no longer in your library."),
      ),
      requestUploadUrls,
      { net: ONLINE },
    );

    expect(await upload(undefined, live())).toEqual({
      status: "refused",
      reason: "That photo is no longer in your library.",
      retryable: false,
    });
    expect(requestUploadUrls).not.toHaveBeenCalled();
  });

  it("leaves a photo taken off while it waited out of the request", async () => {
    const requestUploadUrls = links();
    const removed = new AbortController();
    const gone = chatUpload(
      "removed",
      chatPhotoOf(asset("a.jpg")),
      requestUploadUrls,
      { net: ONLINE, removed: removed.signal },
    );
    const stays = chatUpload(
      "removed",
      chatPhotoOf(asset("b.jpg")),
      requestUploadUrls,
      { net: ONLINE },
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    removed.abort();
    const run = new AbortController();
    run.abort();

    expect(await gone(undefined, run.signal)).toEqual({ status: "cancelled" });
    expect((await stays(undefined, live())).status).toBe("attached");
    expect(
      requestUploadUrls.mock.calls[0]![0].body.files.map(
        ({ filename }) => filename,
      ),
    ).toEqual(["b.jpg"]);
  });

  it("hands a video to its own path, asking for its link as the conversation's photos do", () => {
    const requestUploadUrls = links();
    const removed = new AbortController().signal;
    const draw = vi.fn();
    const video = chatPhotoOf({
      ...asset("clip.mov"),
      type: "video",
      duration: 7400,
    });
    expect(video).toMatchObject({
      previewUri: "",
      video: { seconds: 7, name: expect.any(String) },
    });

    chatUpload("ch1", video, requestUploadUrls, {
      net: ONLINE,
      forThread: true,
      removed,
      draw,
    });
    // One still on its way says what it will be.
    const landing = new Promise<never>(() => {});
    chatUpload("ch1", landing, requestUploadUrls, { net: ONLINE, video: true });

    const mintOf = (forThread: boolean) =>
      chatUploader("ch1", forThread, requestUploadUrls, ONLINE).mint;
    expect(mintOf(true)).not.toBe(mintOf(false));
    expect(vi.mocked(chatVideoUpload).mock.calls).toEqual([
      [video, mintOf(true), { removed, draw, kept: undefined }],
      [
        landing,
        mintOf(false),
        { removed: undefined, draw: undefined, kept: undefined },
      ],
    ]);
  });
});

describe("the full-screen picker in chat (#9544)", () => {
  it("offers videos beside photos, and every other picker photos only", async () => {
    await pickChatPhotos();
    await pickImage({ kind: "image", copy: { type: "t", size: "z" } });

    expect(
      picker.launchImageLibraryAsync.mock.calls.map(
        ([options]) => options?.mediaTypes,
      ),
    ).toEqual([["images", "videos"], ["images"]]);
  });

  it("brings a picked video back as a video, with no picture until its first frame is drawn", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: "file:///clip.mov",
          type: "video",
          duration: 61_200,
          width: 1920,
          height: 1080,
        },
      ],
    } as never);

    const result = await pickChatPhotos();

    expect(result).toMatchObject({
      status: "picked",
      photos: [
        {
          previewUri: "",
          width: 1920,
          height: 1080,
          video: { seconds: 61, name: expect.any(String) },
        },
      ],
    });
  });
});
