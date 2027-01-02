import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxRow } from "@repo/chat-core/adapters";
import { MESSAGE_WORDS } from "@repo/validation";
import {
  memoryFiles,
  putMemoryFile,
  resetMemoryFiles,
} from "@/test/memory-files";
import { pickedPhoto } from "@/test/picked-photo";
import { chatUpload, type PickedChatPhoto } from "./attachment-upload";
import { bringBackPhotos, sendingPhotos } from "./sending-photos";
import { releaseStagedPhoto } from "./staged-photos";

vi.mock(
  "expo-file-system",
  async () => (await import("@/test/memory-files")).memoryFileSystem,
);

// What a message's files are kept and let go by, as the store is given them.
vi.mock("@repo/chat-core/sending-files", () => ({
  filesOnTheirWay: (_store: unknown, options: unknown) => options,
}));

vi.mock("./attachment-upload", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chatUpload: vi.fn(() => async () => ({
    status: "attached",
    attachment: { storagePath: "sent" },
  })),
}));

const fs = vi.mocked(FileSystem);
const HOME = "file:///cache/chat-videos";
const PICKED = "file:///cache/photo-library/clip.mov";

const { keep, release } = sendingPhotos as unknown as {
  keep: (photo: PickedChatPhoto) => Record<string, unknown>;
  release: typeof releaseStagedPhoto;
};

const video = (): PickedChatPhoto => ({
  previewUri: `${HOME}/v1.jpg`,
  width: 720,
  height: 1280,
  video: { seconds: 12, name: "v1" },
  asset: {
    uri: PICKED,
    width: 0,
    height: 0,
    type: "video",
    fileName: "clip.mov",
    mimeType: "video/quicktime",
    takenAt: null,
  },
});

/** The message as the outbox hands it back after a restart. */
const kept = (
  photos: PickedChatPhoto[],
  status: OutboxRow["status"] = "waiting",
) =>
  ({
    clientId: "m1",
    channelId: "ch1",
    status,
    files: photos.map((photo) => ({
      attachment: null,
      local: JSON.parse(JSON.stringify(keep(photo))) as unknown,
    })),
  }) as unknown as OutboxRow;

const requestUrls = vi.fn();
const run = (photo: { upload: (...args: never[]) => unknown }) =>
  (photo.upload as (p: undefined, s: AbortSignal) => Promise<unknown>)(
    undefined,
    new AbortController().signal,
  );

beforeEach(() => {
  vi.clearAllMocks();
  resetMemoryFiles();
  fs.getInfoAsync.mockImplementation(
    async (uri: string) => ({ exists: uri !== PICKED }) as never,
  );
});

describe("a message's video after a restart (#9544)", () => {
  it("is kept by its name, its length and the size it was drawn at, under the cache's own address", () => {
    expect(keep(video())).toEqual({
      uri: "cache:/photo-library/clip.mov",
      fileName: "clip.mov",
      mimeType: "video/quicktime",
      width: 0,
      height: 0,
      fileSize: undefined,
      takenAt: null,
      kind: "video",
      video: { seconds: 12, name: "v1" },
      drawn: { width: 720, height: 1280 },
    });
    expect(keep(pickedPhoto())).not.toHaveProperty("kind");
  });

  it("goes on from the copy made ready for it, with its first frame drawn", async () => {
    putMemoryFile(`${HOME}/v1.mp4`);
    putMemoryFile(`${HOME}/v1.jpg`);

    const [back] = await bringBackPhotos(kept([video()]), requestUrls);

    expect(back).toMatchObject({
      previewUri: `${HOME}/v1.jpg`,
      width: 720,
      height: 1280,
      video: { seconds: 12, name: "v1" },
      asset: { uri: PICKED, type: "video", fileName: "clip.mov" },
    });
    expect(back).not.toHaveProperty("ended");
    // Nothing is made ready until its upload's turn comes.
    expect(chatUpload).not.toHaveBeenCalled();

    expect(await run(back!)).toMatchObject({ status: "attached" });
    expect(chatUpload).toHaveBeenCalledWith(
      "ch1",
      expect.objectContaining({ video: { seconds: 12, name: "v1" } }),
      requestUrls,
      expect.objectContaining({
        kept: { fileName: "clip.mov", seconds: 12, width: 720, height: 1280 },
      }),
    );
  });

  it("goes on from the picked file when no copy was made ready, with no picture yet", async () => {
    fs.getInfoAsync.mockResolvedValue({ exists: true } as never);
    const unread = { ...video(), video: { seconds: null, name: "v1" } };

    const [back] = await bringBackPhotos(kept([unread]), requestUrls);

    expect(back).toMatchObject({ previewUri: "" });
    expect(back).not.toHaveProperty("ended");
    await run(back!);
    // Frapp may have closed between its copy and its length being kept.
    expect(vi.mocked(chatUpload).mock.calls[0]![3]).toMatchObject({
      kept: { fileName: "clip.mov", seconds: null },
    });
  });

  it("is refused in its own words when the phone has neither", async () => {
    const [gone, photo] = await bringBackPhotos(
      kept([video(), pickedPhoto(PICKED)]),
      requestUrls,
    );

    expect(gone!.ended).toEqual({
      status: "refused",
      reason: MESSAGE_WORDS.videoGone,
      retryable: false,
    });
    expect(photo!.ended).toEqual({
      status: "refused",
      reason: MESSAGE_WORDS.photoGone,
      retryable: false,
    });
    expect(await run(gone!)).toEqual({ status: "cancelled" });
    expect(chatUpload).not.toHaveBeenCalled();
  });

  it("waits for its member's Retry when the message had failed", async () => {
    putMemoryFile(`${HOME}/v1.mp4`);

    const [back] = await bringBackPhotos(
      kept([video()], "failed"),
      requestUrls,
    );

    expect(back!.ended).toEqual({ status: "cancelled" });
    // The Retry sends it.
    expect(await run(back!)).toMatchObject({ status: "attached" });
  });

  it("brings a photo back as the photo it was kept as before videos", async () => {
    fs.getInfoAsync.mockResolvedValue({ exists: true } as never);

    const [back] = await bringBackPhotos(
      kept([pickedPhoto("file:///cache/ImagePicker/a.jpg")]),
      requestUrls,
    );

    expect(back).toMatchObject({
      previewUri: "file:///cache/ImagePicker/a.jpg",
      width: 3,
      height: 4,
    });
    expect(back).not.toHaveProperty("video");
  });

  it("leaves no file of a video behind once its message lets it go", () => {
    putMemoryFile(PICKED);
    putMemoryFile(`${HOME}/v1.mp4`);
    putMemoryFile(`${HOME}/v1.jpg`);
    putMemoryFile("file:///cache/ImagePicker/a.jpg");
    expect(release).toBe(releaseStagedPhoto);

    release(video());
    release(pickedPhoto("file:///cache/ImagePicker/a.jpg"));

    expect(memoryFiles()).toEqual(["file:///cache/ImagePicker/a.jpg"]);
  });
});
