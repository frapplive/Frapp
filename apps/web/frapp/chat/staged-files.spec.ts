import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { CHAT_FILE_LIMIT } from "@repo/chat-core/attachments";
import { failingOnline } from "@repo/chat-core/test/staged-file";
import type { MintChatUpload } from "@/lib/chat/chat-upload";
import {
  COMPOSER_WORDS,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
} from "@repo/validation";
import { ResumableUploadError } from "@repo/hooks/resumable-upload";
import { resetStagedFilesForTests, useStagedFiles } from "./staged-files";
import { VideoRefusedError, type PreparedVideo } from "./video-prepare";

const mocks = vi.hoisted(() => ({
  mint: vi.fn(),
  put: vi.fn(),
  uploadChatFile: vi.fn(),
  uploadChatVideo: vi.fn(),
  prepareChatVideo: vi.fn(),
  toast: vi.fn(),
  dismissToast: vi.fn(() => true),
  captureUiEvent: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: mocks.captureMessage,
}));

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: mocks.captureUiEvent,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useRequestChatUploadUrls: () => ({ mutateAsync: mocks.mint }),
  useUploadSignedUrl: () => ({ mutateAsync: mocks.put }),
}));

vi.mock("@/lib/chat/chat-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/chat-upload")>()),
  uploadChatFile: mocks.uploadChatFile,
  uploadChatVideo: mocks.uploadChatVideo,
}));

vi.mock("./video-prepare", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./video-prepare")>()),
  prepareChatVideo: mocks.prepareChatVideo,
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(mocks.toast),
}));

function makeFile(name: string, type: string, size: number): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function makePrepared(overrides: Partial<PreparedVideo> = {}): PreparedVideo {
  return {
    blob: new Blob(["stripped"], { type: "video/quicktime" }),
    seconds: 42,
    width: 1280,
    height: 720,
    poster: new Blob(["jpg"], { type: "image/jpeg" }),
    thumbhash: "abc",
    ...overrides,
  };
}

function makeAttachment(
  overrides: Partial<OutboxAttachment> = {},
): OutboxAttachment {
  return {
    storagePath: "chapters/ch1/chat/c1/u1/clip.mov",
    filename: "clip.mov",
    contentType: "video/quicktime",
    byteSize: 4_000_000,
    width: 1280,
    height: 720,
    thumbhash: "abc",
    durationSeconds: 42,
    previewStoragePath: "chapters/ch1/chat/c1/u1/preview/preview.jpg",
    ...overrides,
  };
}

beforeEach(() => {
  mocks.mint.mockReset();
  mocks.put.mockReset();
  mocks.uploadChatFile.mockReset();
  mocks.uploadChatVideo.mockReset();
  mocks.prepareChatVideo.mockReset();
  mocks.toast.mockReset();
  mocks.captureMessage.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:poster");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  resetStagedFilesForTests();
});

describe("useStagedFiles video path", () => {
  it("routes a .mov through prepareChatVideo and uploadChatVideo, never uploadChatFile, updating poster, length and progress", async () => {
    let reportProgress: ((sent: number, total: number) => void) | undefined;
    let finishUpload: ((att: OutboxAttachment) => void) | undefined;
    const prepared = makePrepared({ seconds: 42 });
    mocks.prepareChatVideo.mockResolvedValue(prepared);
    mocks.uploadChatVideo.mockImplementation(
      ({ onProgress }: { onProgress?: (s: number, t: number) => void }) => {
        reportProgress = onProgress;
        return new Promise<OutboxAttachment>((resolve) => {
          finishUpload = resolve;
        });
      },
    );

    const { result } = renderHook(() => useStagedFiles("c1"));
    const clip = makeFile("clip.mov", "video/quicktime", 4_000_000);

    act(() => {
      result.current.add([clip]);
    });

    // Staged immediately with no preview yet while preparing.
    expect(result.current.files).toHaveLength(1);
    expect(result.current.files[0]).toMatchObject({
      filename: "clip.mov",
      contentType: "video/quicktime",
      previewUrl: null,
      seconds: null,
      progress: 0,
      attachment: null,
    });
    expect(result.current.uploading).toBe(true);

    await waitFor(() =>
      expect(result.current.files[0]?.previewUrl).toBe("blob:poster"),
    );
    expect(result.current.files[0]?.seconds).toBe(42);
    expect(mocks.prepareChatVideo).toHaveBeenCalledWith(
      clip,
      "video/quicktime",
    );
    expect(mocks.uploadChatFile).not.toHaveBeenCalled();
    expect(mocks.uploadChatVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        file: clip,
        prepared,
        contentType: "video/quicktime",
        channelId: "c1",
        forThread: false,
      }),
    );

    act(() => {
      reportProgress?.(400, 1000);
    });
    expect(result.current.files[0]?.progress).toBeCloseTo(0.4);

    const attachment = makeAttachment();
    await act(async () => {
      finishUpload?.(attachment);
    });
    await waitFor(() => expect(result.current.uploading).toBe(false));
    expect(result.current.files[0]?.progress).toBe(1);
    expect(result.current.ready).toEqual([attachment]);
  });

  it("stages and uploads a ten-minute clip under 100 MB (one limit: 100 MB)", async () => {
    const prepared = makePrepared({ seconds: 600 });
    const attachment = makeAttachment({
      filename: "long.mp4",
      contentType: "video/mp4",
      byteSize: 50 * 1024 * 1024,
      durationSeconds: 600,
    });
    mocks.prepareChatVideo.mockResolvedValue(prepared);
    mocks.uploadChatVideo.mockResolvedValue(attachment);

    const { result } = renderHook(() => useStagedFiles("c1"));
    const clip = makeFile("long.mp4", "video/mp4", 50 * 1024 * 1024);

    act(() => {
      result.current.add([clip]);
    });

    await waitFor(() => expect(result.current.ready).toEqual([attachment]));
    expect(result.current.files[0]?.seconds).toBe(600);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("passes forThread: true to uploadChatVideo when staged in a thread", async () => {
    mocks.prepareChatVideo.mockResolvedValue(makePrepared());
    mocks.uploadChatVideo.mockResolvedValue(makeAttachment());

    const { result } = renderHook(() => useStagedFiles("c1", "root-1"));
    act(() => {
      result.current.add([makeFile("reply.mp4", "video/mp4", 2_000_000)]);
    });

    await waitFor(() => expect(mocks.uploadChatVideo).toHaveBeenCalled());
    expect(mocks.uploadChatVideo).toHaveBeenCalledWith(
      expect.objectContaining({ channelId: "c1", forThread: true }),
    );
  });

  it("stages and uploads a video at exactly MAX_VIDEO_UPLOAD_BYTES", async () => {
    const prepared = makePrepared({ seconds: 120 });
    const attachment = makeAttachment({
      filename: "exact.mp4",
      contentType: "video/mp4",
      byteSize: MAX_VIDEO_UPLOAD_BYTES,
      durationSeconds: 120,
    });
    mocks.prepareChatVideo.mockResolvedValue(prepared);
    mocks.uploadChatVideo.mockResolvedValue(attachment);

    const { result } = renderHook(() => useStagedFiles("c1"));
    const clip = makeFile("exact.mp4", "video/mp4", MAX_VIDEO_UPLOAD_BYTES);

    act(() => {
      result.current.add([clip]);
    });

    expect(result.current.files).toHaveLength(1);
    await waitFor(() => expect(result.current.ready).toEqual([attachment]));
    expect(mocks.prepareChatVideo).toHaveBeenCalledWith(clip, "video/mp4");
    expect(mocks.uploadChatVideo).toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("refuses a 101 MB video before prepareChatVideo or uploadChatVideo is called", () => {
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => {
      result.current.add([
        makeFile("huge.mp4", "video/mp4", MAX_VIDEO_UPLOAD_BYTES + 1),
      ]);
    });

    expect(result.current.files).toHaveLength(0);
    expect(mocks.prepareChatVideo).not.toHaveBeenCalled();
    expect(mocks.uploadChatVideo).not.toHaveBeenCalled();
    expect(mocks.mint).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: COMPOSER_WORDS.videoTooLarge(MAX_VIDEO_UPLOAD_LABEL),
      }),
    );
  });

  it.each([
    ["unplayable", COMPOSER_WORDS.videoUnplayable],
    ["unprepared", COMPOSER_WORDS.videoUnprepared],
  ] as const)(
    "toasts, removes the row, and reports %s refusal to Sentry by reason only",
    async (reason, expectedLine) => {
      mocks.prepareChatVideo.mockRejectedValue(new VideoRefusedError(reason));

      const { result } = renderHook(() => useStagedFiles("c1"));
      act(() => {
        result.current.add([
          makeFile("secret-location-clip.mov", "video/quicktime", 5_000_000),
        ]);
      });

      await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
      expect(result.current.files).toHaveLength(0);
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: `${COMPOSER_WORDS.uploadFailed("secret-location-clip.mov")}. ${expectedLine}`,
          retry: undefined,
        }),
      );
      expect(mocks.captureMessage).toHaveBeenCalledWith("chat video refused", {
        level: "info",
        tags: { reason },
      });
      const sentryPayload = JSON.stringify(mocks.captureMessage.mock.calls);
      expect(sentryPayload).not.toContain("secret-location-clip.mov");
    },
  );

  it("keeps a video that lost its connection, and tries it again without preparing it twice (#8544)", async () => {
    mocks.prepareChatVideo.mockResolvedValue(makePrepared());
    mocks.uploadChatVideo.mockRejectedValueOnce(
      new ResumableUploadError("network"),
    );
    mocks.uploadChatVideo.mockResolvedValueOnce({
      storagePath: "chat/c1/clip.mp4",
      filename: "clip.mp4",
      contentType: "video/mp4",
    });
    const { result } = renderHook(() => useStagedFiles("c1"));
    await act(() =>
      failingOnline(async () =>
        result.current.add([makeFile("clip.mp4", "video/mp4", 3_000_000)]),
      ),
    );
    expect(result.current.failed).toHaveLength(1);
    const [{ line, retry }] = mocks.toast.mock.calls[0]! as [
      { line: string; retry: () => void },
    ];
    expect(line).toBe(COMPOSER_WORDS.filesFailed(1));
    expect(mocks.captureUiEvent).toHaveBeenCalledWith(
      "upload-failed",
      { kind: "network", status: "none", code: "network" },
      expect.any(ResumableUploadError),
    );
    act(() => retry());
    await waitFor(() => expect(result.current.ready).toHaveLength(1));
    expect(mocks.prepareChatVideo).toHaveBeenCalledOnce();
  });

  it("says a failure that lands after the conversation closed, and not again when it is opened (#8544)", async () => {
    let fail: (error: Error) => void = () => undefined;
    mocks.uploadChatFile.mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const { result, unmount } = renderHook(() => useStagedFiles("c1"));
    act(() => {
      result.current.add([makeFile("a.png", "image/png", 1000)]);
    });
    unmount();
    await failingOnline(async () => fail(new TypeError("Failed to fetch")));
    expect(mocks.toast).toHaveBeenCalledOnce();
    const again = renderHook(() => useStagedFiles("c1"));
    expect(again.result.current.failed).toHaveLength(1);
    expect(mocks.toast).toHaveBeenCalledOnce();
  });

  it("aborts the video upload signal on remove and toasts nothing when it rejects", async () => {
    let seenSignal: AbortSignal | undefined;
    let rejectUpload: ((err: unknown) => void) | undefined;
    mocks.prepareChatVideo.mockResolvedValue(makePrepared());
    mocks.uploadChatVideo.mockImplementation(
      ({ signal }: { signal?: AbortSignal }) => {
        seenSignal = signal;
        return new Promise<OutboxAttachment>((_resolve, reject) => {
          rejectUpload = reject;
        });
      },
    );

    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => {
      result.current.add([makeFile("clip.mp4", "video/mp4", 3_000_000)]);
    });

    await waitFor(() => expect(seenSignal).toBeDefined());
    expect(seenSignal?.aborted).toBe(false);

    const key = result.current.files[0]!.key;
    act(() => {
      result.current.remove(key);
    });

    expect(seenSignal?.aborted).toBe(true);
    expect(result.current.files).toHaveLength(0);

    await act(async () => {
      rejectUpload?.(new DOMException("Aborted", "AbortError"));
    });
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("refuses .avi and .mkv with the new wrongType line while PDF and photo still use uploadChatFile", async () => {
    mocks.uploadChatFile.mockResolvedValue(
      makeAttachment({ filename: "notes.pdf", contentType: "application/pdf" }),
    );

    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => {
      result.current.add([
        makeFile("old.avi", "video/x-msvideo", 2_000_000),
        makeFile("rip.mkv", "video/x-matroska", 2_000_000),
      ]);
    });

    expect(result.current.files).toHaveLength(0);
    expect(mocks.prepareChatVideo).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: COMPOSER_WORDS.wrongType }),
    );

    mocks.toast.mockClear();
    act(() => {
      result.current.add([
        makeFile("notes.pdf", "application/pdf", 1024),
        makeFile("pic.png", "image/png", 2048),
      ]);
    });

    await waitFor(() => expect(mocks.uploadChatFile).toHaveBeenCalledTimes(2));
    expect(mocks.uploadChatVideo).not.toHaveBeenCalled();
  });

  it("stages a video and photo picked together, and joins multiple refusal kinds in one pick into one toast", async () => {
    mocks.prepareChatVideo.mockResolvedValue(makePrepared());
    mocks.uploadChatVideo.mockResolvedValue(makeAttachment());
    mocks.uploadChatFile.mockResolvedValue(
      makeAttachment({ filename: "pic.png", contentType: "image/png" }),
    );

    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => {
      result.current.add([
        makeFile("clip.webm", "video/webm", 3_000_000),
        makeFile("pic.png", "image/png", 2048),
      ]);
    });

    expect(result.current.files).toHaveLength(2);
    await waitFor(() => expect(result.current.ready).toHaveLength(2));
    expect(mocks.uploadChatVideo).toHaveBeenCalledTimes(1);
    expect(mocks.uploadChatFile).toHaveBeenCalledTimes(1);

    // Two refusal kinds in one pick join into one toast.
    act(() => {
      result.current.add([
        makeFile("big-photo.png", "image/png", MAX_UPLOAD_BYTES + 1),
        makeFile("huge.mp4", "video/mp4", MAX_VIDEO_UPLOAD_BYTES + 1),
        makeFile("old.avi", "video/x-msvideo", 1024),
      ]);
    });

    expect(mocks.toast).toHaveBeenCalledTimes(1);
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: [
          COMPOSER_WORDS.tooLarge(MAX_UPLOAD_LABEL),
          COMPOSER_WORDS.videoTooLarge(MAX_VIDEO_UPLOAD_LABEL),
          COMPOSER_WORDS.wrongType,
        ].join(". "),
      }),
    );
  });
});

describe("useStagedFiles, what leaves the box (#8742)", () => {
  const photo = (name: string) => makeFile(name, "image/png", 1000);
  const previews = () => {
    let made = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++made}`);
    return vi.mocked(URL.revokeObjectURL);
  };

  it("lets a preview go with its file, and keeps it for one that may come back", async () => {
    const revoked = previews();
    mocks.uploadChatFile.mockResolvedValue(makeAttachment());
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([photo("a.png"), photo("b.png")]));
    await waitFor(() => expect(result.current.ready).toHaveLength(2));
    act(() => result.current.remove(result.current.files[0]!.key));
    expect(revoked.mock.calls).toEqual([["blob:1"]]);

    let taken: ReturnType<typeof result.current.take> = [];
    act(() => {
      taken = result.current.take();
    });
    expect(result.current.files).toEqual([]);
    expect(revoked).toHaveBeenCalledTimes(1);
    act(() => {
      expect(result.current.putBack(taken)).toBe(true);
    });
    expect(result.current.files).toEqual(taken);
    act(() => result.current.clear());
    expect(result.current.files).toEqual([]);
    expect(revoked).toHaveBeenLastCalledWith("blob:2");
  });

  it("keeps what each picture measures, and a square for one the browser can't draw (#9543)", async () => {
    previews();
    mocks.uploadChatFile.mockResolvedValue(makeAttachment());
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        naturalWidth = 900;
        naturalHeight = 1600;
        decode = async () => {
          if (this.src === "blob:2") throw new Error("not a picture");
        };
      },
    );
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([photo("a.png"), photo("b.png")]));
    await waitFor(() => expect(result.current.ready).toHaveLength(2));
    vi.unstubAllGlobals();
    expect(result.current.files[0]).toMatchObject({ width: 900, height: 1600 });
    expect(result.current.files[1]!.width).toBeUndefined();
  });

  it("puts nothing back over files staged since", async () => {
    const revoked = previews();
    mocks.uploadChatFile.mockResolvedValue(makeAttachment());
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([photo("a.png")]));
    await waitFor(() => expect(result.current.ready).toHaveLength(1));
    let taken: ReturnType<typeof result.current.take> = [];
    act(() => {
      taken = result.current.take();
    });
    act(() => result.current.add([photo("newer.png")]));
    act(() => {
      expect(result.current.putBack(taken)).toBe(false);
    });
    expect(result.current.files.map(({ filename }) => filename)).toEqual([
      "newer.png",
    ]);
    expect(revoked.mock.calls).toEqual([["blob:1"]]);
  });

  it("counts what already waits against the limit", () => {
    mocks.uploadChatFile.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useStagedFiles("c1"));
    const pick = (count: number) =>
      Array.from({ length: count }, (_, index) => photo(`${index}.png`));
    act(() => result.current.add(pick(CHAT_FILE_LIMIT - 1)));
    expect(mocks.toast).not.toHaveBeenCalled();
    act(() => result.current.add(pick(2)));
    expect(result.current.files).toHaveLength(CHAT_FILE_LIMIT);
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: COMPOSER_WORDS.tooMany(CHAT_FILE_LIMIT),
      }),
    );
  });

  it("no longer reads as going up once it failed", async () => {
    let fail: (error: Error) => void = () => undefined;
    mocks.uploadChatFile.mockReturnValue(
      new Promise((_, reject) => (fail = reject)),
    );
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([photo("a.png")]));
    expect(result.current.uploading).toBe(true);
    await act(() =>
      failingOnline(async () => fail(new TypeError("Failed to fetch"))),
    );
    expect(result.current.failed).toHaveLength(1);
    expect(result.current.uploading).toBe(false);
  });

  it("keeps a video's poster and length through a Try again, and lets the poster go with it", async () => {
    const revoked = previews();
    mocks.prepareChatVideo.mockResolvedValue(makePrepared());
    mocks.uploadChatVideo.mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );
    const { result } = renderHook(() => useStagedFiles("c1"));
    await act(() =>
      failingOnline(async () =>
        result.current.add([makeFile("a.mp4", "video/mp4", 1000)]),
      ),
    );
    expect(result.current.failed).toHaveLength(1);
    mocks.uploadChatVideo.mockResolvedValue(makeAttachment());
    act(() => result.current.retry(result.current.files[0]!.key));
    await waitFor(() => expect(result.current.ready).toHaveLength(1));
    expect(result.current.files[0]).toMatchObject({
      previewUrl: "blob:1",
      seconds: 42,
    });
    expect(revoked).not.toHaveBeenCalled();
    act(() => result.current.remove(result.current.files[0]!.key));
    expect(revoked.mock.calls).toEqual([["blob:1"]]);
  });

  it("shows no preview for a video that gave no poster", async () => {
    previews();
    mocks.prepareChatVideo.mockResolvedValue(makePrepared({ poster: null }));
    mocks.uploadChatVideo.mockResolvedValue(makeAttachment());
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([makeFile("a.mp4", "video/mp4", 1000)]));
    await waitFor(() => expect(result.current.ready).toHaveLength(1));
    expect(result.current.files[0]).toMatchObject({
      previewUrl: null,
      seconds: 42,
    });
  });

  it("uploads nothing for a video removed while it was being prepared, and records no failure", async () => {
    let made: (video: PreparedVideo) => void = () => undefined;
    mocks.prepareChatVideo.mockReturnValue(
      new Promise<PreparedVideo>((resolve) => (made = resolve)),
    );
    mocks.captureUiEvent.mockClear();
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([makeFile("a.mp4", "video/mp4", 1000)]));
    act(() => result.current.remove(result.current.files[0]!.key));
    await act(async () => made(makePrepared()));
    expect(mocks.uploadChatVideo).not.toHaveBeenCalled();
    expect(mocks.captureUiEvent).not.toHaveBeenCalled();
  });

  it("records no failure for a file removed before its upload gave up", async () => {
    let fail: (error: Error) => void = () => undefined;
    mocks.uploadChatFile.mockReturnValue(
      new Promise((_, reject) => (fail = reject)),
    );
    mocks.captureUiEvent.mockClear();
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([photo("a.png")]));
    act(() => result.current.remove(result.current.files[0]!.key));
    await act(async () => fail(new TypeError("Failed to fetch")));
    expect(mocks.captureUiEvent).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("asks for the rest of a pick's links when one file fails before asking (#8530)", async () => {
    mocks.mint.mockResolvedValue({ tickets: [{}] });
    mocks.uploadChatFile.mockImplementation(
      async ({ file, mint }: { file: File; mint: MintChatUpload }) => {
        if (file.name === "bad.png") throw new TypeError("Failed to fetch");
        await mint({ id: "c1", body: { filename: file.name } as never });
        return makeAttachment();
      },
    );
    const { result } = renderHook(() => useStagedFiles("c1"));
    act(() => result.current.add([photo("bad.png"), photo("good.png")]));
    await waitFor(() => expect(result.current.ready).toHaveLength(1));
    expect(mocks.mint).toHaveBeenCalledOnce();
  });
});
