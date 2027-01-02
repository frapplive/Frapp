import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  memoryFiles,
  putMemoryFile,
  resetMemoryFiles,
} from "@/test/memory-files";
import {
  deleteVideoFile,
  deleteVideoFiles,
  keepingVideoFiles,
  purgeOldVideoFiles,
  readyVideoOf,
  resetVideoPurgeForTests,
  videoPartFile,
  videoPosterUri,
  videoReadyFile,
} from "./video-files";

vi.mock(
  "expo-file-system",
  async () => (await import("@/test/memory-files")).memoryFileSystem,
);

const HOME = "file:///cache/chat-videos";
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  resetMemoryFiles();
  resetVideoPurgeForTests();
});

describe("a chat video's files on the phone (#9544)", () => {
  it("names the copy being made, the copy that is ready and its first frame after the video", () => {
    expect(videoPartFile("v1").uri).toBe(`${HOME}/v1.part.mp4`);
    expect(videoReadyFile("v1", "mov").uri).toBe(`${HOME}/v1.mov`);
    expect(videoPosterUri("v1")).toBe("");

    putMemoryFile(`${HOME}/v1.jpg`);
    expect(videoPosterUri("v1")).toBe(`${HOME}/v1.jpg`);
  });

  it("finds the ready copy whichever type it was kept as", () => {
    expect(readyVideoOf("v1")).toBeNull();

    putMemoryFile(`${HOME}/v1.part.mp4`);
    expect(readyVideoOf("v1")).toBeNull();

    putMemoryFile(`${HOME}/v1.mov`);
    expect(readyVideoOf("v1")?.uri).toBe(`${HOME}/v1.mov`);
  });

  it("deletes everything a video left, and shrugs at what isn't there", () => {
    putMemoryFile(`${HOME}/v1.part.mp4`);
    putMemoryFile(`${HOME}/v1.mp4`);
    putMemoryFile(`${HOME}/v1.jpg`);
    putMemoryFile(`${HOME}/v2.mp4`);

    deleteVideoFiles("v1");
    deleteVideoFiles("v1");
    deleteVideoFile("file:///cache/photo-library/never.mov");
    deleteVideoFile(null);

    expect(memoryFiles()).toEqual([`${HOME}/v2.mp4`]);
  });

  it("leaves every file where it is while what waits is dropped at sign-out", () => {
    putMemoryFile(`${HOME}/v1.mp4`);

    keepingVideoFiles(() => deleteVideoFiles("v1"));
    expect(memoryFiles()).toEqual([`${HOME}/v1.mp4`]);

    deleteVideoFiles("v1");
    expect(memoryFiles()).toEqual([]);
  });

  it("clears what is over a week old from both folders, once a run", () => {
    const now = 100 * DAY;
    putMemoryFile(`${HOME}/old.mp4`, undefined, now - 8 * DAY);
    putMemoryFile(`${HOME}/new.mp4`, undefined, now - 6 * DAY);
    putMemoryFile("file:///cache/photo-library/old.mov", undefined, 0);
    putMemoryFile("file:///cache/photo-library/new.jpg", undefined, now);
    putMemoryFile("file:///cache/elsewhere/old.jpg", undefined, 0);

    purgeOldVideoFiles(now);

    expect(memoryFiles()).toEqual([
      `${HOME}/new.mp4`,
      "file:///cache/elsewhere/old.jpg",
      "file:///cache/photo-library/new.jpg",
    ]);

    putMemoryFile(`${HOME}/older.mp4`, undefined, 0);
    purgeOldVideoFiles(now);
    expect(memoryFiles()).toContain(`${HOME}/older.mp4`);
  });
});
