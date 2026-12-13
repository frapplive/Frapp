import { MAX_VIDEO_LENGTH_LABEL, MAX_VIDEO_SECONDS } from "@repo/validation";
import { previewOf, thumbhashOf } from "@/lib/chat/photo-preview";
import {
  assertNoLocationText,
  sniffVideoContainer,
  stripVideoLocation,
} from "./video-location";

/**
 * Everything the web sends with a chat video (#3478), made in the browser
 * from the picked file before any byte is uploaded:
 *
 * - the file itself, with its location and device data stripped
 *   (`stripVideoLocation`, MP4 and QuickTime, told apart by their bytes, never
 *   by the name). A WebM is sent as picked, after a scan of its bytes for a
 *   location tag refuses one converted from a phone's video; a browser's own
 *   recording carries none,
 * - its length in whole seconds, which the API checks against 3 minutes,
 * - a first-frame poster JPEG at most 1280 px on its longest
 *   edge, with the photo pipeline's ThumbHash, width and height, so the
 *   thread draws the video's shape and blur before anything loads.
 *
 * Loading the file into an off-screen `<video>` is also the check that this
 * browser can play it: one that can't is refused here rather than sent as a
 * tile nobody on the same browser could open. `canPlayType` is not trusted
 * for this (Chrome answers "" for `video/quicktime` and plays most `.mov`
 * files anyway).
 */
export interface PreparedVideo {
  /** What to upload: the stripped copy, or the file itself for WebM. */
  blob: Blob;
  seconds: number;
  width: number;
  height: number;
  /** The first-frame JPEG, or null when the canvas couldn't read a frame. */
  poster: Blob | null;
  thumbhash: string | null;
}

/** Why a picked video is refused, worded for the toast. */
export type VideoRefusal = "unplayable" | "too-long" | "unprepared";

export class VideoRefusedError extends Error {
  readonly refusal: VideoRefusal;

  constructor(refusal: VideoRefusal, cause?: unknown) {
    super(`Video refused: ${refusal}`, { cause });
    this.name = "VideoRefusedError";
    this.refusal = refusal;
  }
}

/** The copy for each refusal: a title and one sentence. */
export const VIDEO_REFUSAL_COPY: Record<
  VideoRefusal,
  { title: string; description: string }
> = {
  unplayable: {
    title: "Can't send this video",
    description: "This browser can't play this video, so it can't be sent.",
  },
  "too-long": {
    title: "Video too long",
    description: `Videos can be up to ${MAX_VIDEO_LENGTH_LABEL}.`,
  },
  unprepared: {
    title: "Can't send this video",
    description: "Frapp couldn't remove its location data, so it wasn't sent.",
  },
};

/** How long a file gets to load its header before it's called unplayable. */
const LOAD_TIMEOUT_MS = 15_000;

/** How long the poster frame gets; a slow one only costs the poster. */
const POSTER_TIMEOUT_MS = 5_000;

function once(
  video: HTMLVideoElement,
  ok: keyof HTMLMediaElementEventMap,
  timeoutMs = LOAD_TIMEOUT_MS,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("timeout")), timeoutMs);
    const onOk = () => finish();
    const onError = () => finish(new Error("error"));
    function finish(error?: Error) {
      clearTimeout(timer);
      video.removeEventListener(ok, onOk);
      video.removeEventListener("error", onError);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(ok, onOk);
    video.addEventListener("error", onError);
  });
}

/**
 * A recorder's WebM often says its length is Infinity until the end has been
 * read; seeking far past it makes the browser read and report the real one.
 */
async function realDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration)) return video.duration;
  const settled = once(video, "durationchange");
  video.currentTime = Number.MAX_SAFE_INTEGER;
  await settled.catch(() => undefined);
  const duration = video.duration;
  video.currentTime = 0;
  return duration;
}

async function posterOf(
  video: HTMLVideoElement,
  width: number,
  height: number,
  seconds: number,
): Promise<{ poster: Blob | null; thumbhash: string | null }> {
  try {
    // A hair past 0, so a file whose first frame is black after a fade-in
    // still shows a picture, and never past the middle of a short clip.
    const seeked = once(video, "seeked", POSTER_TIMEOUT_MS);
    video.currentTime = Math.min(0.1, seconds / 2);
    await seeked;
    const [poster, thumbhash] = await Promise.all([
      previewOf(video, width, height),
      Promise.resolve().then(() => thumbhashOf(video, width, height)),
    ]);
    return { poster, thumbhash };
  } catch {
    // A poster is best effort: the video still sends, and draws as a plain
    // tile with its length.
    return { poster: null, thumbhash: null };
  }
}

/**
 * Prepares a picked video for sending. Rejects with `VideoRefusedError` when
 * this browser can't play it, it runs past 3 minutes, or its location data
 * can't be removed.
 */
export async function prepareChatVideo(
  file: File,
  contentType: string,
): Promise<PreparedVideo> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    // `loadedmetadata`, not `loadeddata`: iPhone Safari loads no frame of a
    // video that isn't playing, and the size and length are all this needs.
    const loaded = once(video, "loadedmetadata");
    video.src = url;
    try {
      await loaded;
    } catch (error) {
      throw new VideoRefusedError("unplayable", error);
    }
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new VideoRefusedError("unplayable");
    const duration = await realDuration(video);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new VideoRefusedError("unplayable");
    }
    const seconds = Math.max(1, Math.round(duration));
    if (seconds > MAX_VIDEO_SECONDS) throw new VideoRefusedError("too-long");

    const { poster, thumbhash } = await posterOf(
      video,
      width,
      height,
      duration,
    );

    let blob: Blob = file;
    try {
      const container = await sniffVideoContainer(file);
      if (container === "isobmff") blob = (await stripVideoLocation(file)).blob;
      else if (container === "webm") await assertNoLocationText(file);
      else throw new Error(`unknown container for ${contentType}`);
    } catch (error) {
      // Any failure here fails closed, a `VideoPrepareError` or not.
      throw new VideoRefusedError("unprepared", error);
    }
    return { blob, seconds, width, height, poster, thumbhash };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
