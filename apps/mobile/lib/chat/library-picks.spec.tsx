/** @vitest-environment jsdom */
import { Platform } from "react-native";
import { act, renderHook } from "@testing-library/react";
import { File } from "expo-file-system";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { errorToast } from "@repo/ui/phone/toast";
import { COMPOSER_WORDS } from "@repo/validation";
import {
  dropLibraryFile,
  type LibraryFailure,
  type LibraryFile,
  type LibraryPick,
} from "@/modules/photo-picker";
import { pickedPhoto } from "@/test/picked-photo";
import {
  CHAT_PHOTO_LIMIT,
  chatUpload,
  type PickedChatPhoto,
} from "./attachment-upload";
import { resetLibraryPicksForTests, useLibraryPicks } from "./library-picks";
import {
  dropAllStagedPhotos,
  stagedPhotos,
  stagedPhotosIn,
  stagedPhotosScope,
} from "./staged-photos";
import { type NewStagedPhoto, useStagedPhotos } from "./use-staged-photos";

vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
}));

const requestUrls = vi.fn();
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRequestChatUploadUrls: () => ({ mutateAsync: requestUrls }),
}));

vi.mock("@repo/ui/phone/toast", () => ({ errorToast: vi.fn() }));

// The library as the module's index gives it: whoever listens hears of each
// file, whatever screen is up.
const library = vi.hoisted(() => ({
  listeners: new Set<{
    onReady: (file: LibraryFile) => void;
    onFail: (failure: LibraryFailure) => void;
  }>(),
}));
vi.mock("@/modules/photo-picker", () => ({
  listenForLibraryFiles: vi.fn((heard) => {
    library.listeners.add(heard);
    return () => library.listeners.delete(heard);
  }),
  dropLibraryFile: vi.fn(),
}));
const lands = (landed: LibraryFile) =>
  library.listeners.forEach(({ onReady }) => onReady(landed));
const fails = (failure: LibraryFailure) =>
  library.listeners.forEach(({ onFail }) => onFail(failure));

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));

// The upload itself is `attachment-upload.spec.ts`'s and `chat-video.spec.ts`'s:
// here, one that ends as the file it waits for does.
vi.mock("./attachment-upload", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chatUpload: vi.fn(
    (_channelId: string, file: Promise<PickedChatPhoto>) => async () => {
      try {
        const { asset } = await file;
        return {
          status: "attached",
          attachment: { storagePath: `sent/${asset.fileName}` },
        };
      } catch (error) {
        return {
          status: "refused",
          reason: (error as { reason: string }).reason,
          retryable: false,
        };
      }
    },
  ),
}));

const pick = (
  id: string,
  kind: "photo" | "video" = "photo",
  copy = id,
): LibraryPick => ({
  id,
  kind,
  uri: `file:///cache/photo-library/${copy}`,
  fileName: kind === "video" ? `${id}.mov` : `${id}.jpg`,
  mimeType: kind === "video" ? "video/quicktime" : "image/jpeg",
});

const file = (
  id: string,
  kind: "photo" | "video" = "photo",
  copy = id,
): LibraryFile => ({
  ...pick(id, kind, copy),
  width: 3024,
  height: 4032,
  fileSize: 2048,
  duration: kind === "video" ? 7400 : null,
  exif: null,
});

/** A photo that came into the box another way, and never finishes. */
const elsewhere = (): NewStagedPhoto => ({
  ...pickedPhoto(),
  upload: (_onProgress, signal) =>
    new Promise((resolve) =>
      signal.addEventListener("abort", () => resolve({ status: "cancelled" })),
    ),
});

function box({ forThread = false, conversation = "chan-1" } = {}) {
  const deselect = vi.fn(async () => undefined);
  const hook = renderHook(() => {
    const staged = useStagedPhotos(conversation);
    const picks = useLibraryPicks({
      conversation,
      channelId: conversation,
      forThread,
      photos: staged.photos,
      addPhotos: staged.addPhotos,
      removePhoto: staged.removePhoto,
    });
    return { staged, picks };
  });
  hook.result.current.picks.library.current = { deselect };
  return { ...hook, deselect, now: () => hook.result.current };
}

const visits = () =>
  vi
    .mocked(captureUiEvent)
    .mock.calls.filter(([name]) => name === "photos-picked")
    .map(([, properties]) => properties);

beforeEach(() => {
  vi.clearAllMocks();
  dropAllStagedPhotos();
  resetLibraryPicksForTests();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useLibraryPicks (#9544)", () => {
  it("puts each tap in the box at once, and gives it its picture when its file lands", async () => {
    const { now } = box();

    act(() => now().picks.onPick([pick("a")]));

    expect(now().staged.photos).toMatchObject([
      { status: "uploading", previewUri: "", width: null, height: null },
    ]);
    expect(chatUpload).toHaveBeenCalledWith(
      "chan-1",
      expect.any(Promise),
      requestUrls,
      expect.objectContaining({ forThread: false, video: false }),
    );

    await act(async () => lands(file("a")));

    expect(now().staged.photos).toMatchObject([
      {
        status: "ready",
        previewUri: "file:///cache/photo-library/a",
        width: 3024,
        height: 4032,
        attachment: { storagePath: "sent/a.jpg" },
      },
    ]);
  });

  it("stages a video under a name of its own, and keeps it when its file lands", async () => {
    const { now } = box({ forThread: true });

    act(() => now().picks.onPick([pick("v", "video")]));

    const name = now().staged.photos[0]!.video?.name;
    expect(name).toEqual(expect.any(String));
    expect(now().staged.photos[0]!.video).toEqual({ seconds: null, name });
    expect(chatUpload).toHaveBeenCalledWith(
      "chan-1",
      expect.any(Promise),
      requestUrls,
      expect.objectContaining({ forThread: true, video: true }),
    );

    await act(async () => lands(file("v", "video")));

    expect(now().staged.photos[0]!.video).toEqual({ seconds: 7, name });
  });

  it("draws what its upload learns on its tile", () => {
    const { now } = box();
    act(() => now().picks.onPick([pick("v", "video")]));
    const { draw } = vi.mocked(chatUpload).mock.calls[0]![3]!;

    act(() => draw!({ previewUri: "file:///cache/chat-videos/v.jpg" }));

    expect(now().staged.photos[0]!.previewUri).toBe(
      "file:///cache/chat-videos/v.jpg",
    );
  });

  it("unpicks what is past a message's ten, and says so", () => {
    const { now, deselect } = box();
    act(() =>
      now().staged.addPhotos(
        Array.from({ length: CHAT_PHOTO_LIMIT - 1 }, elsewhere),
      ),
    );

    act(() => now().picks.onPick([pick("a"), pick("b"), pick("c")]));

    expect(now().staged.photos).toHaveLength(CHAT_PHOTO_LIMIT);
    expect(deselect).toHaveBeenCalledWith(["b", "c"]);
    expect(errorToast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: COMPOSER_WORDS.tooMany(CHAT_PHOTO_LIMIT),
      }),
    );
  });

  it("tells the library how many it may hold, less what came another way", () => {
    const { now } = box();
    expect(now().picks.limit).toBe(CHAT_PHOTO_LIMIT);

    act(() => now().staged.addPhotos([elsewhere(), elsewhere(), elsewhere()]));
    act(() => now().picks.onPick([pick("a"), pick("b")]));
    expect(now().picks.limit).toBe(CHAT_PHOTO_LIMIT - 3);

    act(() =>
      now().staged.addPhotos(
        Array.from({ length: CHAT_PHOTO_LIMIT - 5 }, elsewhere),
      ),
    );
    // Its own two still count as picked in it, and it never reads zero.
    expect(now().picks.limit).toBe(2);
    act(() => now().picks.onUnpick(["a", "b"]));
    act(() => now().staged.addPhotos([elsewhere(), elsewhere()]));
    expect(now().picks.limit).toBe(1);
  });

  it("gives Android's library the whole ten, which it reads only as it opens", () => {
    Platform.OS = "android";
    try {
      const { now } = box();
      act(() => now().staged.addPhotos([elsewhere(), elsewhere()]));
      expect(now().picks.limit).toBe(CHAT_PHOTO_LIMIT);
    } finally {
      Platform.OS = "ios";
    }
  });

  it("takes the number off a photo whose tile left the box", () => {
    const { now, deselect } = box();
    act(() => now().picks.onPick([pick("a"), pick("b")]));

    act(() => now().staged.removePhoto(now().staged.photos[0]!.key));

    expect(deselect).toHaveBeenCalledTimes(1);
    expect(deselect).toHaveBeenCalledWith(["a"]);
    expect(now().staged.photos).toHaveLength(1);
  });

  it("takes the tile off a photo unpicked in the library, and stops its upload", () => {
    const { now, deselect } = box();
    act(() => now().picks.onPick([pick("a"), pick("b")]));
    const { removed } = vi.mocked(chatUpload).mock.calls[0]![3]!;

    act(() => now().picks.onUnpick(["a", "never-picked"]));

    expect(now().staged.photos).toHaveLength(1);
    expect(removed?.aborted).toBe(true);
    // The library unpicked it itself.
    expect(deselect).not.toHaveBeenCalled();
  });

  it.each([
    ["gone", "photo", "That photo is no longer in your library."],
    ["space", "video", "This phone has no room to add that video."],
    ["unreadable", "photo", "This phone can't read that photo."],
  ] as const)(
    "fails a tile whose file never came (%s), in a sentence",
    async (reason, kind, sentence) => {
      const { now } = box();
      act(() => now().picks.onPick([pick("a", kind)]));

      await act(async () =>
        fails({
          id: "a",
          uri: pick("a").uri,
          reason,
          detail: "/private/var/a",
        }),
      );

      expect(now().staged.photos).toMatchObject([
        { status: "failed", reason: sentence },
      ]);
      expect(captureUiEvent).toHaveBeenCalledWith(
        "upload-failed",
        expect.not.objectContaining({ detail: expect.anything() }),
        expect.anything(),
      );
    },
  );

  it("stops a file on its way when its tile is taken off, and deletes one that lands all the same", () => {
    const { now } = box();
    const gone = vi.mocked(File.prototype.delete);
    act(() => now().picks.onPick([pick("a"), pick("b")]));

    act(() => now().staged.removePhoto(now().staged.photos[0]!.key));
    act(() => now().picks.onUnpick(["b"]));

    expect(vi.mocked(dropLibraryFile).mock.calls).toEqual([
      [pick("a").uri],
      [pick("b").uri],
    ]);
    gone.mockClear();
    act(() => lands(file("a")));
    expect(gone).toHaveBeenCalledTimes(1);
    expect(now().staged.photos).toEqual([]);
  });

  it("leaves a landed file alone when its tile is taken off", async () => {
    const { now } = box();
    act(() => now().picks.onPick([pick("a")]));
    await act(async () => lands(file("a")));

    act(() => now().staged.removePhoto(now().staged.photos[0]!.key));

    expect(dropLibraryFile).not.toHaveBeenCalled();
  });

  it("sends a photo whose file lands after its message went and its screen was left", async () => {
    const { now, deselect, unmount } = box();
    const waits = stagedPhotosScope("member-a", "chan-1");
    act(() => now().picks.onPick([pick("a")]));

    // Sent: the message takes its tile, as `sending-files.ts` does.
    act(() => stagedPhotos.move(waits, "sent|m1"));
    expect(deselect).toHaveBeenCalledWith(["a"]);
    unmount();
    expect(dropLibraryFile).not.toHaveBeenCalled();

    await act(async () => lands(file("a")));

    expect(stagedPhotosIn("sent|m1")).toMatchObject([
      {
        status: "ready",
        previewUri: pick("a").uri,
        attachment: { storagePath: "sent/a.jpg" },
      },
    ]);
  });

  it("keeps apart two conversations that picked the same photo", async () => {
    const one = box({ conversation: "chan-1" });
    const other = box({ conversation: "chan-2" });
    act(() => one.now().picks.onPick([pick("a", "photo", "a-1")]));
    act(() => other.now().picks.onPick([pick("a", "photo", "a-2")]));

    await act(async () => lands(file("a", "photo", "a-2")));

    expect(one.now().staged.photos).toMatchObject([{ status: "uploading" }]);
    expect(other.now().staged.photos).toMatchObject([
      { status: "ready", previewUri: pick("a", "photo", "a-2").uri },
    ]);

    act(() => one.now().staged.removePhoto(one.now().staged.photos[0]!.key));
    expect(dropLibraryFile).toHaveBeenCalledWith(pick("a", "photo", "a-1").uri);
    expect(other.now().staged.photos).toHaveLength(1);
  });

  it("records a visit once as the library closes: what was still picked, and how long", () => {
    vi.useFakeTimers();
    const { now } = box({ forThread: true });
    act(() => now().picks.opened());
    act(() =>
      now().picks.onPick([pick("a"), pick("v", "video"), pick("w", "video")]),
    );
    act(() => now().picks.onUnpick(["w"]));
    vi.advanceTimersByTime(4000);

    act(() => now().picks.closed());
    act(() => now().picks.closed());

    expect(visits()).toEqual([
      {
        box: "thread",
        source: "library",
        inline: true,
        outcome: "picked",
        count: 2,
        videos: 1,
        ms: 4000,
      },
    ]);
  });

  it("records a visit that picked nothing as cancelled, also when the screen goes first", () => {
    const { now, unmount } = box();
    act(() => now().picks.opened());

    unmount();

    expect(visits()).toEqual([
      expect.objectContaining({ box: "chat", outcome: "cancelled", count: 0 }),
    ]);
  });
});
