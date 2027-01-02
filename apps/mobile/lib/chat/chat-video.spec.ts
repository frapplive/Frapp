import { readFileSync } from "node:fs";
import path from "node:path";
import * as Sentry from "@sentry/react-native";
import * as FileSystem from "expo-file-system/legacy";
import { AppState, type AppStateStatus } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ResumableUploadError,
  type ResumableSource,
  uploadResumable,
} from "@repo/hooks/resumable-upload";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  COMPOSER_WORDS,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
} from "@repo/validation";
import { uploadsInFlight } from "@/lib/uploads-in-flight";
import * as videos from "@/modules/chat-video";
import {
  memoryFile,
  memoryFiles,
  putMemoryFile,
  resetMemoryFiles,
} from "@/test/memory-files";
import { chatVideoUpload, PickEndedError } from "./chat-video";
import { describeChatPhoto } from "./photo-preview";

vi.mock(
  "expo-file-system",
  async () => (await import("@/test/memory-files")).memoryFileSystem,
);

vi.mock("@/modules/chat-video", () => ({
  canPrepareVideos: vi.fn(),
  readVideo: vi.fn(),
  shrinkVideo: vi.fn(),
  stopShrinking: vi.fn(),
  drawPoster: vi.fn(),
  findText: vi.fn(),
}));

vi.mock("@repo/hooks/resumable-upload", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  uploadResumable: vi.fn(),
}));

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));

vi.mock("./photo-preview", () => ({ describeChatPhoto: vi.fn() }));

const native = vi.mocked(videos);
const resumable = vi.mocked(uploadResumable);
const fs = vi.mocked(FileSystem);

/** A real clip filmed with a place written into it (`@repo/chat-core`). */
const FILMED = readFileSync(
  path.join(
    __dirname,
    "../../../../packages/chat-core/src/video-fixtures/xyz-moov-last.mov",
  ),
);
const PLACE = Buffer.from("40.7306", "latin1");

const HOME = "file:///cache/chat-videos";
const PICKED = "file:///cache/photo-library/clip.MOV";

const TICKET = {
  upload_url: "https://storage.example/put",
  storage_path: "chapters/c/chat/m/clip.mov",
  preview_upload_url: "https://storage.example/put-poster",
  preview_storage_path: "chapters/c/chat/m/clip.jpg",
  resumable: { bucket: "chat", path: "m/clip.mov", token: "t" },
};

const links = () =>
  vi.fn<Parameters<typeof chatVideoUpload>[1]>(async () => TICKET);

const picked = (name = "v1") => ({
  asset: { uri: PICKED, fileName: "clip.MOV", mimeType: "video/quicktime" },
  video: { seconds: null, name },
});

const nativeError = (code: string) => Object.assign(new Error(code), { code });

/** Leaves the app and comes back, as every listener hears it. */
function leaveAndReturn() {
  const moved = vi
    .mocked(AppState.addEventListener)
    .mock.calls.map(([, listener]) => listener) as ((
    next: AppStateStatus,
  ) => void)[];
  for (const listener of moved) listener("background");
  for (const listener of moved) listener("active");
}

const prepared = () =>
  vi
    .mocked(captureUiEvent)
    .mock.calls.filter(([name]) => name === "video-prepared")
    .map(([, properties]) => properties);

const live = () => new AbortController().signal;

beforeEach(() => {
  vi.clearAllMocks();
  resetMemoryFiles();
  putMemoryFile(PICKED, FILMED);
  native.canPrepareVideos.mockReturnValue(true);
  native.readVideo.mockResolvedValue({
    width: 1920,
    height: 1080,
    duration: 12_400,
    fileSize: FILMED.byteLength,
    small: true,
  });
  native.drawPoster.mockImplementation(async (_from, to) => {
    putMemoryFile(to, Uint8Array.of(1));
    return { width: 1280, height: 720 };
  });
  native.findText.mockResolvedValue(null);
  native.shrinkVideo.mockImplementation(async ({ to }, onProgress) => {
    onProgress(0.5);
    putMemoryFile(to, FILMED);
    onProgress(1);
    return {
      width: 1280,
      height: 720,
      duration: 61_000,
      fileSize: FILMED.byteLength,
      small: true,
    };
  });
  vi.mocked(describeChatPhoto).mockResolvedValue({
    width: 1280,
    height: 720,
    thumbhash: "hash",
    previewUri: null,
  });
  resumable.mockImplementation(async (source, _target, options) => {
    options?.onUploadUrl?.("https://storage.example/upload/1");
    options?.onProgress?.(source.size / 2, source.size);
    options?.onProgress?.(source.size, source.size);
  });
  fs.getInfoAsync.mockResolvedValue({ exists: true, size: 1 } as never);
  fs.uploadAsync.mockResolvedValue({ status: 200, body: "" } as never);
});

describe("a small video (#9544)", () => {
  it("is copied, cleaned of where it was filmed in place, and sent on a link of its own", async () => {
    const requestUrls = links();
    const draw = vi.fn();
    const ring = vi.fn();
    let sent: Uint8Array | null = null;
    resumable.mockImplementationOnce(async (source: ResumableSource) => {
      expect(uploadsInFlight()).toBe(1);
      sent = (await source.read(0, source.size)) as Uint8Array;
    });

    const upload = chatVideoUpload(picked(), requestUrls, { draw });
    const result = await upload(ring, live());

    expect(result).toEqual({
      status: "attached",
      attachment: {
        storagePath: TICKET.storage_path,
        filename: "clip.MOV",
        contentType: "video/quicktime",
        byteSize: FILMED.byteLength,
        width: 1280,
        height: 720,
        thumbhash: "hash",
        durationSeconds: 12,
        previewStoragePath: TICKET.preview_storage_path,
      },
    });
    expect(FILMED.includes(PLACE)).toBe(true);
    expect(Buffer.from(sent!).includes(PLACE)).toBe(false);
    expect(sent!.byteLength).toBe(FILMED.byteLength);
    expect(native.shrinkVideo).not.toHaveBeenCalled();
    // Searched whole, by the phone, once it was written clean.
    expect(native.findText).toHaveBeenCalledWith(
      `${HOME}/v1.part.mp4`,
      expect.arrayContaining([expect.any(String)]),
    );
    expect(requestUrls).toHaveBeenCalledTimes(1);
    expect(requestUrls.mock.calls[0]![0]).toEqual({
      filename: "clip.MOV",
      content_type: "video/quicktime",
      size_bytes: FILMED.byteLength,
      duration_seconds: 12,
      with_preview: true,
    });
    expect(fs.uploadAsync).toHaveBeenCalledWith(
      TICKET.preview_upload_url,
      `${HOME}/v1.jpg`,
      expect.anything(),
    );
    // Its first frame is on the tile before any of it has gone.
    expect(native.drawPoster).toHaveBeenCalledWith(
      PICKED,
      `${HOME}/v1.jpg`,
      1280,
    );
    expect(draw).toHaveBeenCalledWith({
      previewUri: `${HOME}/v1.jpg`,
      width: 1280,
      height: 720,
      video: { seconds: 12, name: "v1" },
    });
    // The picked copy and the sent copy are gone; its picture is still drawn.
    expect(memoryFiles()).toEqual([`${HOME}/v1.jpg`]);
    expect(uploadsInFlight()).toBe(0);
    expect(prepared()).toEqual([
      expect.objectContaining({
        outcome: "prepared",
        way: "cleaned",
        bytes_before: FILMED.byteLength,
        bytes_after: FILMED.byteLength,
        seconds: 12,
        ms: expect.any(Number),
      }),
    ]);
  });

  it("gives making it ready a twentieth of the ring and sending it the rest", async () => {
    const ring = vi.fn();

    await chatVideoUpload(picked(), links())(ring, live());

    expect(ring.mock.calls.map(([share]) => share)).toEqual([0.05, 0.525, 1]);
  });

  it("sends without a picture when none could be drawn, or its picture wouldn't go up", async () => {
    native.drawPoster.mockResolvedValueOnce(null);
    const bare = await chatVideoUpload(picked(), links())(undefined, live());
    expect(bare).toMatchObject({
      status: "attached",
      attachment: { width: 1920, height: 1080, thumbhash: null },
    });
    expect(bare.status === "attached" && bare.attachment).not.toHaveProperty(
      "previewStoragePath",
    );

    putMemoryFile(PICKED, FILMED);
    fs.uploadAsync.mockResolvedValueOnce({ status: 500, body: "" } as never);
    const unposted = await chatVideoUpload(picked("v2"), links())(
      undefined,
      live(),
    );
    expect(unposted.status).toBe("attached");
    expect(
      unposted.status === "attached" && unposted.attachment,
    ).not.toHaveProperty("previewStoragePath");
  });
});

describe("a video the phone makes smaller (#9544)", () => {
  beforeEach(() => {
    native.readVideo.mockResolvedValue({
      width: 3840,
      height: 2160,
      duration: 61_000,
      fileSize: 400_000_000,
      small: false,
    });
  });

  it("is re-encoded into the cache, cleaned, and sent as MP4", async () => {
    const ring = vi.fn();
    let sent: Uint8Array | null = null;
    resumable.mockImplementationOnce(async (source, _target, options) => {
      sent = (await source.read(0, source.size)) as unknown as Uint8Array;
      options?.onProgress?.(source.size / 2, source.size);
      options?.onProgress?.(source.size, source.size);
    });

    const result = await chatVideoUpload(picked(), links())(ring, live());

    expect(native.shrinkVideo).toHaveBeenCalledWith(
      {
        id: "v1",
        from: PICKED,
        to: `${HOME}/v1.part.mp4`,
        videoBits: 2_500_000,
        soundBits: 128_000,
      },
      expect.any(Function),
    );
    // What the encoder wrote is cleaned and searched as a copy is.
    expect(sent!.byteLength).toBe(FILMED.byteLength);
    expect(Buffer.from(sent!).includes(PLACE)).toBe(false);
    expect(native.findText).toHaveBeenCalledWith(
      `${HOME}/v1.part.mp4`,
      expect.arrayContaining([expect.any(String)]),
    );
    expect(result).toMatchObject({
      status: "attached",
      attachment: {
        filename: "clip.mp4",
        contentType: "video/mp4",
        byteSize: FILMED.byteLength,
        durationSeconds: 61,
      },
    });
    // Half the ring is the making ready, and it never goes back.
    expect(ring.mock.calls.map(([share]) => share)).toEqual([
      0.25, 0.5, 0.75, 1,
    ]);
    expect(prepared()).toEqual([
      expect.objectContaining({
        outcome: "prepared",
        way: "shrunk",
        bytes_before: 400_000_000,
        bytes_after: FILMED.byteLength,
      }),
    ]);
  });

  it.each([
    // 95 MB over ten minutes, less the sound.
    ["a long one", { duration: 600_000, fileSize: 900_000_000 }, 1_138_666],
    // 1.2 Mbit/s already: never given more than it has.
    [
      "one the phone wrote small",
      { duration: 60_000, fileSize: 9_000_000 },
      1_072_000,
    ],
    // Hardly more than sound: half of it is picture at least.
    [
      "one that is mostly sound",
      { duration: 60_000, fileSize: 1_200_000 },
      80_000,
    ],
    // Too long for the least worth watching, but it never had that much.
    [
      "a long screen recording",
      { duration: 2_400_000, fileSize: 60_000_000 },
      100_000,
    ],
  ])(
    "gives the picture of %s no more than fits, or than it has",
    async (_which, facts, videoBits) => {
      native.readVideo.mockResolvedValue({
        width: 1920,
        height: 1080,
        small: false,
        ...facts,
      });

      await chatVideoUpload(picked(), links())(undefined, live());

      expect(native.shrinkVideo.mock.calls[0]![0]).toMatchObject({ videoBits });
    },
  );

  it("starts over once the member is back when the phone cut it off", async () => {
    native.shrinkVideo.mockImplementationOnce(async () => {
      leaveAndReturn();
      throw nativeError("E_INTERRUPTED");
    });

    const result = await chatVideoUpload(picked(), links())(undefined, live());

    expect(result.status).toBe("attached");
    expect(native.shrinkVideo).toHaveBeenCalledTimes(2);
  });

  it("is stopped when its tile is taken off, and nothing is said", async () => {
    const removed = new AbortController();
    native.shrinkVideo.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          native.stopShrinking.mockImplementationOnce(() =>
            reject(nativeError("E_STOPPED")),
          );
        }),
    );
    const upload = chatVideoUpload(picked(), links(), {
      removed: removed.signal,
    });
    const run = new AbortController();
    const result = upload(undefined, run.signal);
    await vi.waitFor(() => expect(native.shrinkVideo).toHaveBeenCalled());

    removed.abort();
    run.abort();

    expect(await result).toEqual({ status: "cancelled" });
    expect(native.stopShrinking).toHaveBeenCalledWith("v1");
    expect(memoryFile(`${HOME}/v1.part.mp4`)).toBeNull();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    expect(prepared()).toEqual([
      expect.objectContaining({ outcome: "cancelled" }),
    ]);
  });

  it("is refused when it is too long to fit at any size worth watching", async () => {
    native.readVideo.mockResolvedValue({
      width: 1920,
      height: 1080,
      duration: 20 * 60 * 1000,
      fileSize: 900_000_000,
      small: false,
    });
    const requestUrls = links();

    const result = await chatVideoUpload(picked(), requestUrls)(
      undefined,
      live(),
    );

    expect(result).toEqual({
      status: "refused",
      reason: COMPOSER_WORDS.videoTooLarge(MAX_VIDEO_UPLOAD_LABEL),
      retryable: false,
    });
    expect(native.shrinkVideo).not.toHaveBeenCalled();
    expect(requestUrls).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalledWith("chat video refused", {
      level: "info",
      tags: { reason: "too-large" },
    });
  });

  it("is refused when it is still over the limit once it is made smaller", async () => {
    // The clip, then a box of nothing that takes it past the limit.
    const padding = Buffer.alloc(MAX_VIDEO_UPLOAD_BYTES);
    padding.writeUInt32BE(padding.byteLength, 0);
    padding.write("free", 4, "latin1");
    const large = Buffer.concat([FILMED, padding]);
    native.shrinkVideo.mockImplementationOnce(async ({ to }) => {
      putMemoryFile(to, large);
      return {
        width: 1280,
        height: 720,
        duration: 61_000,
        fileSize: large.byteLength,
        small: true,
      };
    });
    const requestUrls = links();

    const result = await chatVideoUpload(picked(), requestUrls)(
      undefined,
      live(),
    );

    expect(result).toEqual({
      status: "refused",
      reason: COMPOSER_WORDS.videoTooLarge(MAX_VIDEO_UPLOAD_LABEL),
      retryable: false,
    });
    expect(requestUrls).not.toHaveBeenCalled();
    expect(memoryFiles().filter((uri) => uri.endsWith(".mp4"))).toEqual([]);
    expect(prepared()).toEqual([
      expect.objectContaining({
        outcome: "refused",
        reason: "too-large",
        bytes_after: large.byteLength,
      }),
    ]);
  });

  it("says there is no room when the phone has none, and may be tried again", async () => {
    native.shrinkVideo.mockRejectedValue(nativeError("E_SPACE"));

    const result = await chatVideoUpload(picked(), links())(undefined, live());

    expect(result).toEqual({
      status: "refused",
      reason: "This phone has no room to add that video.",
      retryable: true,
    });
    expect(prepared()).toEqual([
      expect.objectContaining({ outcome: "failed", reason: "E_SPACE" }),
    ]);
  });
});

describe("a video that can't be sent (#9544)", () => {
  it.each([
    [
      "the phone still finds a place in it",
      () => native.findText.mockResolvedValue("ISO6709"),
    ],
    [
      "it isn't an MP4 or QuickTime file",
      () => putMemoryFile(PICKED, Buffer.from("not a video at all, at all")),
    ],
    [
      "the search itself fails",
      () => native.findText.mockRejectedValue(nativeError("E_FAILED")),
    ],
  ])("is refused and reported when %s", async (_why, arrange) => {
    arrange();
    const requestUrls = links();

    const result = await chatVideoUpload(picked(), requestUrls)(
      undefined,
      live(),
    );

    expect(result).toEqual({
      status: "refused",
      reason: COMPOSER_WORDS.videoUnprepared,
      retryable: false,
    });
    expect(requestUrls).not.toHaveBeenCalled();
    expect(resumable).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalledWith("chat video refused", {
      level: "info",
      tags: { reason: "unprepared" },
    });
    // Nothing half-made is left behind.
    expect(memoryFiles().filter((uri) => uri.endsWith(".mp4"))).toEqual([]);
    expect(prepared()).toEqual([
      expect.objectContaining({ outcome: "refused", reason: "unprepared" }),
    ]);
  });

  it("is refused in plain words when the phone can't read it", async () => {
    native.readVideo.mockRejectedValue(nativeError("E_UNREADABLE"));

    expect(await chatVideoUpload(picked(), links())(undefined, live())).toEqual(
      {
        status: "refused",
        reason: "This phone can't read that video.",
        retryable: false,
      },
    );
    expect(Sentry.captureMessage).toHaveBeenCalledWith("chat video refused", {
      level: "info",
      tags: { reason: "unreadable" },
    });
  });

  it("is refused in plain words on a build without the video module", async () => {
    native.canPrepareVideos.mockReturnValue(false);

    expect(await chatVideoUpload(picked(), links())(undefined, live())).toEqual(
      {
        status: "refused",
        reason: "Update Frapp to send a video.",
        retryable: false,
      },
    );
    expect(native.readVideo).not.toHaveBeenCalled();
  });

  it("fails with the library's sentence when its file never came", async () => {
    const never = Promise.reject(
      new PickEndedError("That video is no longer in your library."),
    );

    expect(await chatVideoUpload(never, links())(undefined, live())).toEqual({
      status: "refused",
      reason: "That video is no longer in your library.",
      retryable: false,
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe("sending a video again (#9544)", () => {
  it("goes on from where Storage got to, on the link it had", async () => {
    const requestUrls = links();
    resumable.mockImplementationOnce(async (_source, _target, options) => {
      options?.onUploadUrl?.("https://storage.example/upload/1");
      throw new ResumableUploadError("network");
    });
    const upload = chatVideoUpload(picked(), requestUrls);

    expect(await upload(undefined, live())).toEqual({
      status: "refused",
      reason: "Couldn't upload that video. Try again in a moment.",
      retryable: true,
    });
    // The copy is kept for the Retry.
    expect(memoryFile(`${HOME}/v1.mov`)).not.toBeNull();

    expect((await upload(undefined, live())).status).toBe("attached");
    expect(native.readVideo).toHaveBeenCalledTimes(1);
    expect(requestUrls).toHaveBeenCalledTimes(1);
    expect(resumable.mock.calls[1]![2]).toMatchObject({
      resumeUrl: "https://storage.example/upload/1",
    });
  });

  it("asks for a new link when Storage refused the one it had", async () => {
    const requestUrls = links();
    resumable.mockRejectedValueOnce(new ResumableUploadError("rejected"));
    const upload = chatVideoUpload(picked(), requestUrls);

    await upload(undefined, live());
    // Whatever the first try said, a second may be asked for.
    await upload(undefined, live());

    expect(requestUrls).toHaveBeenCalledTimes(2);
    expect(resumable.mock.calls[1]![2]).toMatchObject({ resumeUrl: null });
  });

  it("goes on from the copy made before a restart, without making it again", async () => {
    resetMemoryFiles();
    putMemoryFile(`${HOME}/v1.mp4`, Uint8Array.of(1, 2, 3));
    putMemoryFile(`${HOME}/v1.jpg`, Uint8Array.of(1));

    const result = await chatVideoUpload(picked(), links(), {
      kept: { fileName: "clip.MOV", seconds: 9, width: 720, height: 1280 },
    })(undefined, live());

    expect(native.readVideo).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: "attached",
      attachment: {
        filename: "clip.mp4",
        contentType: "video/mp4",
        byteSize: 3,
        durationSeconds: 9,
        width: 720,
        height: 1280,
        previewStoragePath: TICKET.preview_storage_path,
      },
    });
  });

  it("reads the length from that copy when Frapp closed before it was kept", async () => {
    resetMemoryFiles();
    putMemoryFile(`${HOME}/v1.mp4`, Uint8Array.of(1, 2, 3));
    const kept = { fileName: "clip.MOV", seconds: null, width: 9, height: 16 };

    const result = await chatVideoUpload(picked(), links(), { kept })(
      undefined,
      live(),
    );

    expect(native.readVideo).toHaveBeenCalledExactlyOnceWith(`${HOME}/v1.mp4`);
    expect(native.shrinkVideo).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: "attached",
      attachment: { byteSize: 3, durationSeconds: 12 },
    });
  });

  it("makes one video ready at a time", async () => {
    let endFirst = () => {};
    native.readVideo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          endFirst = () =>
            resolve({
              width: 1,
              height: 1,
              duration: 1000,
              fileSize: FILMED.byteLength,
              small: true,
            });
        }),
    );
    putMemoryFile("file:///cache/photo-library/two.mov", FILMED);
    const first = chatVideoUpload(picked("v1"), links());
    const second = chatVideoUpload(
      {
        asset: { uri: "file:///cache/photo-library/two.mov" },
        video: { seconds: null, name: "v2" },
      },
      links(),
    );
    await vi.waitFor(() => expect(native.readVideo).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(native.readVideo).toHaveBeenCalledTimes(1);

    endFirst();

    expect((await first(undefined, live())).status).toBe("attached");
    expect((await second(undefined, live())).status).toBe("attached");
    expect(native.readVideo).toHaveBeenCalledTimes(2);
  });
});
