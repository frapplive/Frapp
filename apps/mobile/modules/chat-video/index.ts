import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/**
 * Chat's videos on the phone (#9544): the app's own native module reads a
 * picked video, makes it smaller, draws its first frame and searches its bytes.
 *
 * Nothing else on the phone can do the first two. A video is re-encoded to
 * H.264 and AAC in an MP4 no taller than 720 on its short side, with HDR
 * brought down to SDR, and only its first video and first audio track are
 * written, with none of the source's metadata. Where it was filmed still has
 * to be proved gone from the bytes: the caller runs the shared cleaner's check
 * (`packages/chat-core/src/video-location.ts`) on whatever it sends.
 *
 * The module is optional on purpose: Expo Go, the web preview and a build from
 * before it run this JS too. `canPrepareVideos` answers for them, and every
 * other function rejects with `E_FAILED` there.
 *
 * Every rejection is an `Error` whose `code` is one of `VideoErrorCode`.
 */
export type VideoInfo = {
  /** As shown, after rotation. */
  width: number;
  height: number;
  /** In milliseconds. */
  duration: number;
  fileSize: number;
  /**
   * It can go as it is: MP4/MOV, 8-bit H.264 SDR, AAC or silent, short side
   * <= 720, <= 3.5 Mbit/s. Anything the phone couldn't tell is not small.
   */
  small: boolean;
};

/**
 * `E_STOPPED`: `stopShrinking` was called. `E_INTERRUPTED`: the system cut the
 * work off (the app left the screen), so it can start again when the member
 * is back. `E_UNREADABLE`: the file isn't a video this phone can open.
 * `E_SPACE`: the phone is out of storage. `E_FAILED`: anything else.
 */
export type VideoErrorCode =
  "E_STOPPED" | "E_INTERRUPTED" | "E_UNREADABLE" | "E_SPACE" | "E_FAILED";

type ShrinkProgress = { id: string; done: number };

type ChatVideoModule = {
  readVideo(uri: string): Promise<unknown>;
  shrinkVideo(
    id: string,
    from: string,
    to: string,
    videoBits: number,
    soundBits: number,
  ): Promise<unknown>;
  stopShrinking(id: string): void;
  drawPoster(uri: string, to: string, maxEdge: number): Promise<unknown>;
  findText(uri: string, words: string[]): Promise<unknown>;
  addListener(
    event: "onShrinkProgress",
    listener: (progress: ShrinkProgress) => void,
  ): { remove(): void };
};

const MODULE_FUNCTIONS = [
  "readVideo",
  "shrinkVideo",
  "stopShrinking",
  "drawPoster",
  "findText",
  "addListener",
] as const;

const ERROR_CODES: ReadonlySet<string> = new Set<VideoErrorCode>([
  "E_STOPPED",
  "E_INTERRUPTED",
  "E_UNREADABLE",
  "E_SPACE",
  "E_FAILED",
]);

/**
 * The module, or null where this binary has none. Each function is checked,
 * not the object: a build whose module is older than this JS answers null
 * rather than failing halfway through a video.
 */
function videoModule(): ChatVideoModule | null {
  if (Platform.OS === "web") return null;
  try {
    const native =
      requireOptionalNativeModule<ChatVideoModule>("FrappChatVideo");
    if (!native) return null;
    const has = (name: (typeof MODULE_FUNCTIONS)[number]) =>
      typeof native[name] === "function";
    return MODULE_FUNCTIONS.every(has) ? native : null;
  } catch {
    return null;
  }
}

function videoError(
  code: VideoErrorCode,
  message: string,
  cause?: unknown,
): Error & { code: VideoErrorCode } {
  return Object.assign(new Error(message, { cause }), { code });
}

/** The native failure under one of the five codes, its own words kept. */
function coded(error: unknown): Error & { code: VideoErrorCode } {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return videoError(
    typeof code === "string" && ERROR_CODES.has(code)
      ? (code as VideoErrorCode)
      : "E_FAILED",
    message,
    error,
  );
}

function required(): ChatVideoModule {
  const native = videoModule();
  if (!native) throw videoError("E_FAILED", "This build can't prepare videos");
  return native;
}

function whole(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function infoOf(value: unknown): VideoInfo {
  const read = (value ?? {}) as Record<string, unknown>;
  const width = whole(read.width);
  const height = whole(read.height);
  const duration = whole(read.duration);
  const fileSize = whole(read.fileSize);
  if (!width || !height || duration === null || fileSize === null) {
    throw videoError("E_FAILED", "The video's details came back incomplete");
  }
  return { width, height, duration, fileSize, small: read.small === true };
}

/** Whether this binary can read and shrink a video at all. */
export function canPrepareVideos(): boolean {
  return videoModule() !== null;
}

export async function readVideo(uri: string): Promise<VideoInfo> {
  try {
    return infoOf(await required().readVideo(uri));
  } catch (error) {
    throw coded(error);
  }
}

/**
 * Re-encodes `from` into a new MP4 at `to`, its picture and sound at that many
 * bits a second, and answers what it wrote. `onProgress` hears 0 to 1, about ten times a second at
 * most. A job that fails or is stopped leaves nothing at `to`, and `from` is
 * never changed.
 */
export async function shrinkVideo(
  job: {
    id: string;
    from: string;
    to: string;
    videoBits: number;
    soundBits: number;
  },
  onProgress: (done: number) => void,
): Promise<VideoInfo> {
  let listening: { remove(): void } | null = null;
  try {
    const native = required();
    // One event stream serves every job, so each listener keeps only its own.
    listening = native.addListener("onShrinkProgress", (progress) => {
      if (progress?.id !== job.id) return;
      const done = whole(progress.done);
      if (done !== null) onProgress(Math.min(1, done));
    });
    return infoOf(
      await native.shrinkVideo(
        job.id,
        job.from,
        job.to,
        job.videoBits,
        job.soundBits,
      ),
    );
  } catch (error) {
    throw coded(error);
  } finally {
    listening?.remove();
  }
}

/** Stops that job: its `shrinkVideo` rejects with `E_STOPPED`. */
export function stopShrinking(id: string): void {
  try {
    videoModule()?.stopShrinking(id);
  } catch {
    // Best effort: a job that can't be told to stop still ends on its own.
  }
}

/**
 * Writes an upright JPEG of the frame at 0.1 s, or the middle of a shorter
 * video, no longer than `maxEdge` on its longest edge. Null when no frame
 * could be read.
 */
export async function drawPoster(
  uri: string,
  to: string,
  maxEdge: number,
): Promise<{ width: number; height: number } | null> {
  try {
    const drawn = (await required().drawPoster(uri, to, maxEdge)) as {
      width?: unknown;
      height?: unknown;
    } | null;
    const width = whole(drawn?.width);
    const height = whole(drawn?.height);
    return width && height ? { width, height } : null;
  } catch (error) {
    throw coded(error);
  }
}

/**
 * The first of `words` found anywhere in the file's raw bytes (each word as
 * Latin-1), or null. Read natively, off the main thread, so a 100 MB video
 * doesn't cross into JS to be searched.
 */
export async function findText(
  uri: string,
  words: readonly string[],
): Promise<string | null> {
  try {
    const found = await required().findText(uri, [...words]);
    return typeof found === "string" ? found : null;
  } catch (error) {
    throw coded(error);
  }
}
