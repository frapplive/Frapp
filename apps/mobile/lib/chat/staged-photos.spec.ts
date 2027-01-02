import { beforeEach, describe, expect, it, vi } from "vitest";
import { failingOnline } from "@repo/chat-core/test/staged-file";
import {
  memoryFiles,
  putMemoryFile,
  resetMemoryFiles,
} from "@/test/memory-files";
import { pickedPhoto } from "@/test/picked-photo";
import type { AttachmentPickResult } from "./attachment-upload";
import {
  arePhotosComing,
  beginPhotoPick,
  dropAllStagedPhotos,
  isPickingPhotos,
  putBackPhotos,
  removeStagedPhotos,
  retryStagedPhoto,
  stagedPhotosEra,
  stagedPhotosIn,
  stagedPhotosScope,
  stagePhotos,
  subscribeStagedPhotos,
  takeReadyPhotos,
  type NewStagedPhoto,
} from "./staged-photos";

vi.mock(
  "expo-file-system",
  async () => (await import("@/test/memory-files")).memoryFileSystem,
);

const GENERAL = stagedPhotosScope("member-a", "general");
const EVENTS = stagedPhotosScope("member-a", "events");

const attached = (name: string): AttachmentPickResult => ({
  status: "attached",
  attachment: {
    storagePath: name,
    filename: name,
    contentType: "image/jpeg",
    byteSize: 1,
  },
});

/** A photo whose upload the test settles by hand. */
function photo(name: string) {
  let settle!: (result: AttachmentPickResult) => void;
  let signal: AbortSignal | undefined;
  const cancel = vi.fn();
  const upload = vi.fn<NewStagedPhoto["upload"]>((_onProgress, given) => {
    signal = given;
    return new Promise<AttachmentPickResult>((resolve) => (settle = resolve));
  });
  return {
    picked: { ...pickedPhoto(name), upload, cancel },
    upload,
    cancel,
    aborted: () => signal?.aborted,
    end: (result: AttachmentPickResult) => settle(result),
    settle: async (result: AttachmentPickResult) => {
      settle(result);
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

const stage = (scope: string, ...photos: ReturnType<typeof photo>[]) =>
  stagePhotos(
    scope,
    photos.map(({ picked }) => picked),
    stagedPhotosEra(),
  );

beforeEach(() => dropAllStagedPhotos());

describe("photos waiting to send, outside the screen (#8182)", () => {
  it("runs three uploads at once in each conversation, so a stalled one holds up no other", async () => {
    const stalled = ["1", "2", "3", "4"].map(photo);
    const open = photo("5");
    stage(GENERAL, ...stalled);
    stage(EVENTS, open);
    expect(stalled[2]!.upload).toHaveBeenCalled();
    expect(stalled[3]!.upload).not.toHaveBeenCalled();
    expect(open.upload).toHaveBeenCalled();
  });

  it("gives a removed photo's slot to the next one, though its upload never answers", () => {
    const four = ["1", "2", "3", "4"].map(photo);
    stage(GENERAL, ...four);
    removeStagedPhotos([stagedPhotosIn(GENERAL)[0]!.key]);
    expect(four[0]!.aborted()).toBe(true);
    expect(four[3]!.upload).toHaveBeenCalled();
  });

  it("never shows one member's photos to another in the same conversation", async () => {
    const one = photo("a");
    stage(GENERAL, one);
    expect(stagedPhotosIn(stagedPhotosScope("member-b", "general"))).toEqual(
      [],
    );
    await one.settle(attached("a"));
  });

  it("drops everything at once: uploads stopped, and one that still lands goes nowhere", async () => {
    const [one, two, three, queued] = ["1", "2", "3", "4"].map(photo);
    stage(GENERAL, one!, two!, three!, queued!);
    dropAllStagedPhotos();

    expect(one!.aborted()).toBe(true);
    expect(queued!.cancel).toHaveBeenCalledTimes(1);
    for (const each of [one!, two!, three!]) await each.settle(attached("x"));
    expect(queued!.upload).not.toHaveBeenCalled();
    expect(stagedPhotosIn(GENERAL)).toEqual([]);
  });

  it("lets go of a pick or a put-back that lands after everything was dropped", async () => {
    const before = stagedPhotosEra();
    const sent = photo("sent");
    stage(GENERAL, sent);
    await sent.settle(attached("sent"));
    const taken = takeReadyPhotos(GENERAL);
    expect(taken).toHaveLength(1);
    dropAllStagedPhotos();

    const late = photo("late");
    stagePhotos(GENERAL, [late.picked], before);
    putBackPhotos(GENERAL, taken, before);
    expect(late.upload).not.toHaveBeenCalled();
    expect(late.cancel).toHaveBeenCalledTimes(1);
    expect(stagedPhotosIn(GENERAL)).toEqual([]);
  });

  it("tries a failed photo again once, however often it is asked", async () => {
    const one = photo("1");
    stage(GENERAL, one);
    await failingOnline(async () =>
      one.end({ status: "refused", reason: "No.", retryable: true }),
    );
    const { key } = stagedPhotosIn(GENERAL)[0]!;
    retryStagedPhoto(key);
    retryStagedPhoto(key);
    expect(one.upload).toHaveBeenCalledTimes(2);
    await one.settle(attached("1"));
    expect(stagedPhotosIn(GENERAL)).toMatchObject([
      { status: "ready", progress: 1, reason: null },
    ]);
  });

  it("takes only the photos already in for a send, and leaves the rest going up", async () => {
    const [done, going] = ["done", "going"].map(photo);
    stage(GENERAL, done!, going!);
    await done!.settle(attached("done"));
    const taken = takeReadyPhotos(GENERAL);
    expect(taken.map(({ previewUri }) => previewUri)).toEqual(["done"]);
    expect(stagedPhotosIn(GENERAL)).toMatchObject([
      { previewUri: "going", status: "uploading" },
    ]);
    expect(going!.aborted()).toBe(false);
  });

  it("holds a place for the newest pick only, and says so", () => {
    const heard = vi.fn();
    const stop = subscribeStagedPhotos(heard);
    const first = beginPhotoPick(GENERAL);
    expect(heard).toHaveBeenCalledWith(GENERAL);
    const second = beginPhotoPick(GENERAL);
    first.coming();
    first.done();
    expect(isPickingPhotos(GENERAL)).toBe(true);
    expect(arePhotosComing(GENERAL)).toBe(false);
    heard.mockClear();
    second.coming();
    expect(heard).toHaveBeenCalledWith(GENERAL);
    expect(arePhotosComing(GENERAL)).toBe(true);
    heard.mockClear();
    second.done();
    expect(heard).toHaveBeenCalledWith(GENERAL);
    expect(isPickingPhotos(GENERAL)).toBe(false);
    expect(arePhotosComing(GENERAL)).toBe(false);
    stop();
  });
});

describe("a video's files on the phone (#9544)", () => {
  const HOME = "file:///cache/chat-videos";
  const PICKED = "file:///cache/photo-library/clip.mov";
  const clip = () => {
    const staged = photo(PICKED);
    return {
      ...staged,
      picked: {
        ...staged.picked,
        previewUri: `${HOME}/v1.jpg`,
        video: { seconds: 5, name: "v1" },
      },
    };
  };

  beforeEach(() => {
    resetMemoryFiles();
    for (const uri of [PICKED, `${HOME}/v1.mp4`, `${HOME}/v1.jpg`]) {
      putMemoryFile(uri);
    }
    putMemoryFile("file:///a.jpg");
  });

  it("go with its tile when it is taken off, and a photo's stay for the cache", () => {
    const [video, still] = stage(GENERAL, clip(), photo("file:///a.jpg"));

    removeStagedPhotos([video!, still!]);

    expect(memoryFiles()).toEqual(["file:///a.jpg"]);
  });

  it("stay when everything is dropped at sign-out: its message may go up again", () => {
    stage(GENERAL, clip());

    dropAllStagedPhotos();

    expect(memoryFiles()).toHaveLength(4);
  });
});
