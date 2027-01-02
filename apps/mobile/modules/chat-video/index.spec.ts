import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canPrepareVideos,
  drawPoster,
  findText,
  readVideo,
  shrinkVideo,
  stopShrinking,
} from "./index";

/**
 * The phone's video module as JS sees it (#9544). What these pin: a binary
 * without the module (Expo Go, the web preview, a build older than this JS)
 * says so instead of failing halfway through a video; a job hears only its
 * own progress; and every failure carries one of the five codes.
 */

const requireModule = vi.mocked(requireOptionalNativeModule);
const originalOS = Platform.OS;

type Listener = (progress: { id: string; done: number }) => void;

function nativeModule() {
  const listeners = new Set<Listener>();
  return {
    listeners,
    emit: (id: string, done: number) =>
      listeners.forEach((listener) => listener({ id, done })),
    readVideo: vi.fn(),
    shrinkVideo: vi.fn(),
    stopShrinking: vi.fn(),
    drawPoster: vi.fn(),
    findText: vi.fn(),
    addListener: vi.fn((_event: string, listener: Listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    }),
  };
}

function withModule(module: unknown) {
  requireModule.mockImplementation(() => module as never);
}

const INFO = {
  width: 720,
  height: 1280,
  duration: 4200,
  fileSize: 1_000_000,
  small: true,
};

afterEach(() => {
  Platform.OS = originalOS;
  requireModule.mockReset();
  requireModule.mockImplementation(() => ({}) as never);
});

describe("canPrepareVideos", () => {
  it("is true on a phone whose build has the module", () => {
    Platform.OS = "ios";
    withModule(nativeModule());
    expect(canPrepareVideos()).toBe(true);
  });

  it("is false where the module is missing: Expo Go, or a build from before it", () => {
    Platform.OS = "ios";
    withModule(null);
    expect(canPrepareVideos()).toBe(false);
  });

  it("is false for a module that lacks a function this JS calls", () => {
    Platform.OS = "android";
    withModule({});
    expect(canPrepareVideos()).toBe(false);
    withModule({ ...nativeModule(), findText: undefined });
    expect(canPrepareVideos()).toBe(false);
  });

  it("is false on the web, without asking for the module", () => {
    Platform.OS = "web";
    withModule(nativeModule());
    requireModule.mockClear();
    expect(canPrepareVideos()).toBe(false);
    expect(requireModule).not.toHaveBeenCalled();
  });

  it("is false when asking for the module throws", () => {
    Platform.OS = "ios";
    requireModule.mockImplementation(() => {
      throw new Error("no native modules here");
    });
    expect(canPrepareVideos()).toBe(false);
  });
});

describe("readVideo", () => {
  it("answers what the phone read", async () => {
    Platform.OS = "ios";
    const native = nativeModule();
    native.readVideo.mockResolvedValue(INFO);
    withModule(native);
    await expect(readVideo("file:///clip.mov")).resolves.toEqual(INFO);
    expect(native.readVideo).toHaveBeenCalledWith("file:///clip.mov");
  });

  it("is small only when the phone says true", async () => {
    Platform.OS = "ios";
    const native = nativeModule();
    native.readVideo.mockResolvedValue({ ...INFO, small: undefined });
    withModule(native);
    await expect(readVideo("file:///clip.mov")).resolves.toMatchObject({
      small: false,
    });
  });

  it("fails on an answer with no picture size", async () => {
    Platform.OS = "ios";
    const native = nativeModule();
    native.readVideo.mockResolvedValue({ ...INFO, width: 0 });
    withModule(native);
    await expect(readVideo("file:///clip.mov")).rejects.toMatchObject({
      code: "E_FAILED",
    });
  });

  it("keeps the phone's code and words on a failure", async () => {
    Platform.OS = "android";
    const native = nativeModule();
    native.readVideo.mockRejectedValue(
      Object.assign(new Error("No video track"), { code: "E_UNREADABLE" }),
    );
    withModule(native);
    await expect(readVideo("content://picked/1")).rejects.toMatchObject({
      code: "E_UNREADABLE",
      message: "No video track",
    });
  });

  it("files a code it doesn't know under E_FAILED", async () => {
    Platform.OS = "android";
    const native = nativeModule();
    native.readVideo.mockRejectedValue(
      Object.assign(new Error("boom"), { code: "ERR_UNEXPECTED" }),
    );
    withModule(native);
    await expect(readVideo("file:///clip.mp4")).rejects.toMatchObject({
      code: "E_FAILED",
      message: "boom",
    });
  });

  it("rejects with E_FAILED where there is no module", async () => {
    Platform.OS = "ios";
    withModule(null);
    await expect(readVideo("file:///clip.mov")).rejects.toMatchObject({
      code: "E_FAILED",
    });
  });
});

describe("shrinkVideo", () => {
  const job = {
    id: "a",
    from: "file:///clip.mov",
    to: "file:///out.mp4",
    videoBits: 2_000_000,
    soundBits: 128_000,
  };

  it("hears its own progress and not another job's, and stops listening when done", async () => {
    Platform.OS = "ios";
    const native = nativeModule();
    let finish: (info: unknown) => void = () => {};
    native.shrinkVideo.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    withModule(native);

    const heard: number[] = [];
    const shrinking = shrinkVideo(job, (done) => heard.push(done));
    native.emit("a", 0.25);
    native.emit("b", 0.9);
    native.emit("a", 1.4);
    finish(INFO);

    await expect(shrinking).resolves.toEqual(INFO);
    expect(native.shrinkVideo).toHaveBeenCalledWith(
      "a",
      "file:///clip.mov",
      "file:///out.mp4",
      2_000_000,
      128_000,
    );
    expect(heard).toEqual([0.25, 1]);
    expect(native.listeners.size).toBe(0);
  });

  it.each(["E_STOPPED", "E_INTERRUPTED", "E_SPACE"] as const)(
    "rejects with %s and stops listening",
    async (code) => {
      Platform.OS = "ios";
      const native = nativeModule();
      native.shrinkVideo.mockRejectedValue(
        Object.assign(new Error("ended"), { code }),
      );
      withModule(native);
      await expect(shrinkVideo(job, () => {})).rejects.toMatchObject({ code });
      expect(native.listeners.size).toBe(0);
    },
  );
});

describe("stopShrinking", () => {
  it("tells the phone which job", () => {
    Platform.OS = "android";
    const native = nativeModule();
    withModule(native);
    stopShrinking("a");
    expect(native.stopShrinking).toHaveBeenCalledWith("a");
  });

  it("does nothing where there is no module, or the phone throws", () => {
    Platform.OS = "ios";
    withModule(null);
    expect(() => stopShrinking("a")).not.toThrow();
    const native = nativeModule();
    native.stopShrinking.mockImplementation(() => {
      throw new Error("gone");
    });
    withModule(native);
    expect(() => stopShrinking("a")).not.toThrow();
  });
});

describe("drawPoster", () => {
  it("answers the picture's size", async () => {
    Platform.OS = "ios";
    const native = nativeModule();
    native.drawPoster.mockResolvedValue({ width: 720, height: 1280 });
    withModule(native);
    await expect(
      drawPoster("file:///out.mp4", "file:///out.jpg", 1280),
    ).resolves.toEqual({ width: 720, height: 1280 });
    expect(native.drawPoster).toHaveBeenCalledWith(
      "file:///out.mp4",
      "file:///out.jpg",
      1280,
    );
  });

  it("answers null when no frame could be read", async () => {
    Platform.OS = "android";
    const native = nativeModule();
    native.drawPoster.mockResolvedValue(null);
    withModule(native);
    await expect(
      drawPoster("file:///out.mp4", "file:///out.jpg", 1280),
    ).resolves.toBeNull();
  });
});

describe("findText", () => {
  it("answers the word the phone found, or null", async () => {
    Platform.OS = "ios";
    const native = nativeModule();
    native.findText.mockResolvedValueOnce("©xyz").mockResolvedValueOnce(null);
    withModule(native);
    const words = ["©xyz", "loci"] as const;
    await expect(findText("file:///out.mp4", words)).resolves.toBe("©xyz");
    await expect(findText("file:///out.mp4", words)).resolves.toBeNull();
    expect(native.findText).toHaveBeenCalledWith("file:///out.mp4", [
      "©xyz",
      "loci",
    ]);
  });
});

describe("the native sources", () => {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const read = (file: string) => readFileSync(path.join(here, file), "utf8");
  const media3Of = (gradle: string) =>
    /def \w*[mM]edia3Version = ["']([\d.]+)["']/.exec(gradle)?.[1];

  // media3's modules can't be mixed, and Gradle would lift Expo's to a newer
  // one named here.
  it("pins the media3 that expo-audio and expo-video link", () => {
    const require = createRequire(import.meta.url);
    const ours = media3Of(read("android/build.gradle"));
    expect(ours).toMatch(/^\d+\.\d+\.\d+$/);
    for (const library of ["expo-audio", "expo-video"]) {
      const gradle = readFileSync(
        path.join(
          path.dirname(require.resolve(`${library}/package.json`)),
          "android/build.gradle",
        ),
        "utf8",
      );
      expect(media3Of(gradle), library).toBe(ours);
    }
  });

  // The bits come from `lib/chat/chat-video.ts`; each encoder holds the shape.
  it("makes a video the same shape on both phones", () => {
    const swift = read("ios/VideoShrink.swift");
    const kotlin = read(
      "android/src/main/java/live/frapp/chatvideo/VideoShrinker.kt",
    );
    for (const source of [swift, kotlin]) {
      expect(source).toMatch(/(shortSide|SHORT_SIDE) = 720\.0/);
      expect(source).toMatch(/(frameRate: Float|FRAME_RATE) = 30/);
    }
  });
});
