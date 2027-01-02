import { previewOf, thumbhashOf } from "@/lib/chat/photo-preview";
import {
  assertNoLocationText,
  sniffVideoContainer,
  videoLocationPatches,
  videoPatchWrites,
  type VideoBytes,
} from "@repo/chat-core/video-location";

/**
 * Everything the web sends with a chat video (#3478), made in the browser
 * from the picked file before any byte is uploaded:
 *
 * - the file itself, with its location and device data stripped
 *   (`videoLocationPatches`, shared with the phone: MP4 and QuickTime, told
 *   apart by their bytes, never by the name). A WebM is sent as picked, after a scan of its bytes for a
 *   location tag refuses one converted from a phone's video; a browser's own
 *   recording carries none,
 * - its length in whole seconds, drawn as the length chip on the tile,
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
export type VideoRefusal = "unplayable" | "unprepared";

export class VideoRefusedError extends Error {
  readonly refusal: VideoRefusal;

  constructor(refusal: VideoRefusal, cause?: unknown) {
    super(`Video refused: ${refusal}`, { cause });
    this.name = "VideoRefusedError";
    this.refusal = refusal;
  }
}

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

/** A Blob's bytes as the shared stripper reads them: a slice at a time. */
function bytesOf(blob: Blob): VideoBytes {
  return {
    size: blob.size,
    read: async (start, end) =>
      new Uint8Array(await blob.slice(start, end).arrayBuffer()),
  };
}

/**
 * A copy of an MP4 or QuickTime file with its location and device data
 * blanked: untouched slices of the file with the patches between them, so the
 * video is never read into memory. Throws when the file can't be cleaned, or
 * when the copy still names a location.
 */
async function stripVideoLocation(file: Blob): Promise<Blob> {
  const { patches } = await videoLocationPatches(bytesOf(file));
  const parts: BlobPart[] = [];
  let at = 0;
  for (const write of videoPatchWrites(patches)) {
    if (write.offset > at) parts.push(file.slice(at, write.offset));
    parts.push(write.bytes as Uint8Array<ArrayBuffer>);
    at = write.offset + write.bytes.byteLength;
  }
  if (at < file.size) parts.push(file.slice(at));
  const blob = new Blob(parts, { type: file.type });
  await assertNoLocationText(bytesOf(blob));
  return blob;
}

/**
 * Prepares a picked video for sending. Rejects with `VideoRefusedError` when
 * this browser can't play it or its location data can't be removed.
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

    const { poster, thumbhash } = await posterOf(
      video,
      width,
      height,
      duration,
    );

    let blob: Blob = file;
    try {
      const bytes = bytesOf(file);
      const container = await sniffVideoContainer(bytes);
      if (container === "isobmff") blob = await stripVideoLocation(file);
      else if (container === "webm") await assertNoLocationText(bytes);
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
