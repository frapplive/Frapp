import { File, FileMode } from "expo-file-system";
import * as Sentry from "@sentry/react-native";
import { codeOf } from "@repo/api-sdk";
import { abortable, throwIfAborted } from "@repo/api-sdk/abort";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { definitiveRefusalMessage } from "@repo/chat-core/chat-client";
import type { StagedUploadResult } from "@repo/chat-core/staged-uploads";
import {
  assertNoLocationText,
  sniffVideoContainer,
  type VideoBytes,
  videoLocationPatches,
  videoPatchWrites,
} from "@repo/chat-core/video-location";
import { canRetryUpload } from "@repo/hooks/error-copy";
import { UPLOAD_LINK_LIFE_MS } from "@repo/hooks/pick-upload-links";
import {
  type ResumableSource,
  ResumableUploadError,
  uploadResumable,
} from "@repo/hooks/resumable-upload";
import { recordUploadFailure } from "@repo/hooks/upload-record";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  COMPOSER_WORDS,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  isAllowedUploadExtension,
  mimeForUploadFile,
  readPreviewUpload,
  readResumableUpload,
  readSignedUpload,
} from "@repo/validation";
import {
  canPrepareVideos,
  drawPoster,
  findText,
  readVideo,
  shrinkVideo,
  stopShrinking,
} from "@/modules/chat-video";
import { againOnReturn } from "@/lib/return-from-background";
import { trackUpload } from "@/lib/uploads-in-flight";
import type { ChatUploader } from "./chat-links";
import { describeChatPhoto } from "./photo-preview";
import { putFile } from "./put-file";
import {
  deleteVideoFile,
  newVideoName,
  readyVideoOf,
  videoPartFile,
  videoPosterFile,
  videoPosterUri,
  videoReadyFile,
} from "./video-files";

/**
 * A video picked on the phone, from its file to the claim a send carries
 * (#3478, #9544). Web's twin is `prepareChatVideo` and `uploadChatVideo`.
 *
 * Made ready first, one video at a time on the whole phone, since each one
 * takes the phone's encoder:
 *
 * - One that can go as it is (`readVideo` says `small`) is copied and cleaned
 *   of where it was filmed, with the rules web cleans by
 *   (`@repo/chat-core/video-location`), written into the copy.
 * - Any other is made smaller by the phone (`shrinkVideo`), and the result is
 *   cleaned the same way.
 * - Then the whole copy is searched for anything that still names a place. A
 *   video that can't be cleaned is never sent, and is reported by reason.
 *
 * Its first frame is drawn as soon as its file is there, so its tile has a
 * picture while the rest goes on. It is sent over Storage's resumable route,
 * which carries on from where it was after a dropped connection.
 *
 * Nothing here holds one of the box's upload slots until its run starts: the
 * making ready starts at the pick.
 */

/** What of a picked video this reads: `PickedChatPhoto` gives it. */
export type PickedVideo = {
  asset: { uri: string; fileName?: string | null; mimeType?: string };
  video?: { seconds: number | null; name?: string };
};

/** What its tile learns as it is made ready. */
type VideoDrawing = {
  previewUri?: string;
  width?: number | null;
  height?: number | null;
  video?: { seconds: number | null; name?: string };
};

/** The edge of the first frame drawn on its tile and sent as its preview. */
const POSTER_MAX_EDGE = 1280;

/**
 * How much of the ring the making ready takes: half when the video is made
 * smaller, which takes about as long as it takes to send, and a sliver when
 * it is only copied and cleaned.
 */
const SHRINK_SHARE = 0.5;
const CLEAN_SHARE = 0.05;

/** The most, and the least worth watching, a second of picture is given, in bits. */
const MOST_VIDEO_BITS = 2_500_000;
const LEAST_VIDEO_BITS = 600_000;
const SOUND_BITS = 128_000;
/** Of the 100 MB limit: the rest is the file's own overhead, and an encoder that runs a little over. */
const BYTES_TO_FILL = 95_000_000;

/**
 * The bits a second of picture is encoded at, or null for a video too long to
 * fit at any worth watching. Never more than the video has already, or making
 * it smaller would make it bigger: one the phone re-encodes for its format
 * alone can be well under the most.
 */
function videoBitsFor(seconds: number, bytes: number): number | null {
  const fits = Math.floor((BYTES_TO_FILL * 8) / seconds - SOUND_BITS);
  const all = bytes > 0 ? (bytes * 8) / seconds : MOST_VIDEO_BITS * 2;
  // How its bits are shared isn't known: half of them at least are picture.
  const has = Math.floor(Math.max(all - SOUND_BITS, all / 2));
  if (fits < Math.min(LEAST_VIDEO_BITS, has)) return null;
  return Math.min(MOST_VIDEO_BITS, fits, has);
}

const VIDEO_UPLOAD_FAILED =
  "Couldn't upload that video. Try again in a moment.";
const VIDEO_PICK_FAILED = "Couldn't add that video. Try again in a moment.";
const VIDEO_NO_ROOM = "This phone has no room to add that video.";

/** Why a video won't be sent, whatever is tried. */
type VideoRefusal = "unprepared" | "too-large" | "unreadable" | "no-module";

const REFUSAL_WORDS: Record<VideoRefusal, string> = {
  unprepared: COMPOSER_WORDS.videoUnprepared,
  "too-large": COMPOSER_WORDS.videoTooLarge(MAX_VIDEO_UPLOAD_LABEL),
  unreadable: "This phone can't read that video.",
  "no-module": "Update Frapp to send a video.",
};

class VideoRefusedError extends Error {
  constructor(
    readonly refusal: VideoRefusal,
    cause?: unknown,
  ) {
    super(`Video refused: ${refusal}`, { cause });
    this.name = "VideoRefusedError";
  }
}

/** A video made ready: the copy to send, and what readers draw first. */
type ReadyVideo = {
  file: File;
  filename: string;
  contentType: string;
  byteSize: number;
  seconds: number;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  /** Its first frame, or null when none could be drawn. */
  posterUri: string | null;
  /** How much of the ring making it ready took. */
  share: number;
};

/** A video's length as its message says it. */
const wholeSeconds = (milliseconds: number): number =>
  Math.max(1, Math.round(milliseconds / 1000));

let before: Promise<unknown> = Promise.resolve();

/** Runs `work` once every video given before it is ready, or has failed. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = before.then(work);
  before = turn.catch(() => undefined);
  return turn;
}

/** The file's bytes for the cleaner, read a stretch at a time. */
function bytesOf(file: File): VideoBytes {
  return {
    size: file.size,
    read: async (start, end) => {
      const handle = file.open(FileMode.ReadOnly);
      try {
        handle.offset = start;
        return handle.readBytes(end - start);
      } finally {
        handle.close();
      }
    },
  };
}

/**
 * Blanks where `file` was filmed, in place, then searches all of it for what
 * still names a place. Fails closed: anything that goes wrong refuses it.
 */
async function clean(file: File): Promise<void> {
  try {
    const bytes = bytesOf(file);
    if ((await sniffVideoContainer(bytes)) !== "isobmff") {
      throw new Error("Not an MP4 or QuickTime file");
    }
    const { patches } = await videoLocationPatches(bytes);
    const handle = file.open(FileMode.ReadWrite);
    try {
      for (const write of videoPatchWrites(patches)) {
        handle.offset = write.offset;
        handle.writeBytes(write.bytes);
      }
    } finally {
      handle.close();
    }
    await assertNoLocationText({
      ...bytesOf(file),
      find: (words) => findText(file.uri, words),
    });
  } catch (error) {
    throw new VideoRefusedError("unprepared", error);
  }
}

/**
 * Draws the video's first frame and describes it as a photo's preview is
 * (`describeChatPhoto`). Never throws: a video without one still sends, as a
 * plain tile with its length.
 */
async function posterOf(
  from: string,
  name: string,
): Promise<Pick<ReadyVideo, "posterUri" | "width" | "height" | "thumbhash">> {
  try {
    const poster = videoPosterFile(name);
    const drawn = await drawPoster(from, poster.uri, POSTER_MAX_EDGE);
    if (drawn) {
      const described = await describeChatPhoto(poster.uri, "image/jpeg");
      return {
        posterUri: poster.uri,
        width: described.width ?? drawn.width,
        height: described.height ?? drawn.height,
        thumbhash: described.thumbhash,
      };
    }
  } catch {
    // No picture.
  }
  return { posterUri: null, width: null, height: null, thumbhash: null };
}

/** The name and type a video is sent under. */
function sentAs(
  asset: PickedVideo["asset"],
  shrunk: boolean,
): { filename: string; contentType: string; extension: "mp4" | "mov" } {
  const picked = (asset.fileName ?? asset.uri).split("?")[0] ?? "";
  const base = (picked.split("/").pop() ?? "").trim() || "video.mp4";
  const type = shrunk
    ? null
    : mimeForUploadFile("video", { name: base, type: asset.mimeType ?? "" });
  if (type === "video/quicktime" && isAllowedUploadExtension("video", base)) {
    return { filename: base, contentType: type, extension: "mov" };
  }
  // The encoder writes MP4, and a small one that isn't QuickTime is MP4.
  const stem = base.replace(/\.[^.]*$/, "");
  return {
    filename: `${stem.length > 0 ? stem : "video"}.mp4`,
    contentType: "video/mp4",
    extension: "mp4",
  };
}

/**
 * Makes one video ready. Rejects with a `VideoRefusedError` for one that
 * won't be sent whatever is tried, and with the native call's own error for
 * one another try may get through.
 */
async function makeReady(
  picked: PickedVideo,
  name: string,
  {
    signal,
    onShare,
    draw,
  }: {
    signal: AbortSignal;
    onShare: (share: number) => void;
    draw: (now: VideoDrawing) => void;
  },
): Promise<ReadyVideo> {
  const startedAt = Date.now();
  const facts: {
    way?: "shrunk" | "cleaned";
    bytes_before?: number;
    bytes_after?: number;
    seconds?: number;
  } = {};
  const record = (outcome: string, reason?: string | null) =>
    captureUiEvent("video-prepared", {
      outcome,
      reason,
      ms: Math.max(0, Date.now() - startedAt),
      ...facts,
    });
  const part = canPrepareVideos() ? videoPartFile(name) : null;
  try {
    if (!part) throw new VideoRefusedError("no-module");
    const from = picked.asset.uri;
    const info = await readVideo(from).catch((error: unknown) => {
      throw codeOf(error) === "E_UNREADABLE"
        ? new VideoRefusedError("unreadable", error)
        : error;
    });
    throwIfAborted(signal);
    const seconds = wholeSeconds(info.duration);
    facts.bytes_before = info.fileSize;
    facts.seconds = seconds;

    const poster = await posterOf(from, name);
    throwIfAborted(signal);
    const width = poster.width ?? (info.width > 0 ? info.width : null);
    const height = poster.height ?? (info.height > 0 ? info.height : null);
    draw({
      previewUri: poster.posterUri ?? "",
      width,
      height,
      video: { seconds, name },
    });

    // One that can go as it is but is over the limit is made smaller too.
    const copies = info.small && info.fileSize <= MAX_VIDEO_UPLOAD_BYTES;
    facts.way = copies ? "cleaned" : "shrunk";
    const share = copies ? CLEAN_SHARE : SHRINK_SHARE;
    deleteVideoFile(part);
    if (copies) {
      await new File(from).copy(part);
    } else {
      const videoBits = videoBitsFor(info.duration / 1000, info.fileSize);
      if (videoBits === null) throw new VideoRefusedError("too-large");
      const stop = () => stopShrinking(name);
      signal.addEventListener("abort", stop, { once: true });
      try {
        // Cut off by the phone as the app was left, it starts over once the
        // member is back: what was written can't be carried on from.
        await againOnReturn(
          () =>
            shrinkVideo(
              {
                id: name,
                from,
                to: part.uri,
                videoBits,
                soundBits: SOUND_BITS,
              },
              (done) => onShare(Math.min(1, Math.max(0, done)) * share),
            ),
          {
            worthAnother: (error) => codeOf(error) === "E_INTERRUPTED",
            signal,
          },
        );
      } finally {
        signal.removeEventListener("abort", stop);
      }
    }
    throwIfAborted(signal);
    await clean(part);
    throwIfAborted(signal);
    const byteSize = part.size;
    facts.bytes_after = byteSize;
    if (byteSize > MAX_VIDEO_UPLOAD_BYTES) {
      throw new VideoRefusedError("too-large");
    }
    const as = sentAs(picked.asset, !copies);
    const file = videoReadyFile(name, as.extension);
    deleteVideoFile(file);
    await part.move(file);
    // The picked copy has done its part.
    deleteVideoFile(from);
    onShare(share);
    record("prepared");
    return {
      file,
      filename: as.filename,
      contentType: as.contentType,
      byteSize,
      seconds,
      width,
      height,
      thumbhash: poster.thumbhash,
      posterUri: poster.posterUri,
      share,
    };
  } catch (error) {
    deleteVideoFile(part);
    if (signal.aborted) record("cancelled");
    else if (error instanceof VideoRefusedError) {
      record("refused", error.refusal);
    } else {
      record("failed", codeOf(error) ?? (error as Error | null)?.name ?? null);
    }
    throw error;
  }
}

/**
 * A video made ready before Frapp closed, as its message kept it
 * (`sending-photos.ts`): its copy is clean already, so it only has to go up.
 */
export type KeptReadyVideo = {
  fileName?: string | null;
  /** Null when Frapp closed before its length was read. */
  seconds: number | null;
  width: number | null;
  height: number | null;
};

async function readyAgain(
  name: string,
  kept: KeptReadyVideo,
): Promise<ReadyVideo | null> {
  const file = readyVideoOf(name);
  if (!file) return null;
  const seconds =
    kept.seconds ??
    (await readVideo(file.uri).then(
      ({ duration }) => wholeSeconds(duration),
      () => null,
    ));
  if (seconds === null) return null;
  const mov = file.uri.endsWith(".mov");
  const stem = (kept.fileName ?? "").replace(/\.[^.]*$/, "");
  const poster = videoPosterUri(name);
  return {
    file,
    filename: `${stem.length > 0 ? stem : "video"}.${mov ? "mov" : "mp4"}`,
    contentType: mov ? "video/quicktime" : "video/mp4",
    byteSize: file.size,
    seconds,
    width: kept.width,
    height: kept.height,
    // Its blur isn't kept: readers draw its first frame.
    thumbhash: null,
    posterUri: poster.length > 0 ? poster : null,
    share: CLEAN_SHARE,
  };
}

/** The copy's bytes a piece at a time, as the resumable upload asks. */
function sourceOf(ready: ReadyVideo): ResumableSource {
  return {
    size: ready.byteSize,
    read(from, to) {
      const handle = ready.file.open(FileMode.ReadOnly);
      try {
        handle.offset = from;
        return handle.readBytes(to - from) as unknown as BodyInit;
      } finally {
        handle.close();
      }
    },
  };
}

/** The link a video goes up on, kept between tries while it is good. */
type VideoLink = {
  storagePath: string;
  target: { bucket: string; path: string; token: string };
  /** Where its first frame went, when it did. */
  posterPath: string | null;
  /** Storage's address for what it already holds of the video. */
  uploadUrl: string | null;
  lapses: number;
};

/**
 * What a file still on its way out of the library rejects with when it never
 * comes: the sentence its tile fails with, for good.
 */
export class PickEndedError extends Error {
  constructor(readonly reason: string) {
    super("The picked file never came.");
    this.name = "PickEndedError";
  }
}

/**
 * One picked video's upload, for its tile to run: the making ready starts
 * here, and the run sends it. Never rejects.
 *
 * `video` may still be on its way out of the library, and rejects with a
 * `PickEndedError` if its file never comes. `removed` aborts when its tile is
 * taken off, which stops the making ready before a run has started. A second
 * run (a Retry) sends the copy already made, on the link it had while that is
 * good, from where Storage got to.
 */
export function chatVideoUpload(
  video: PickedVideo | Promise<PickedVideo>,
  /** Asks for its link, as its conversation's other files do (`chat-links.ts`). */
  mint: ChatUploader["mint"],
  options: {
    removed?: AbortSignal;
    /** Draws on its tile before a run has started. */
    draw?: (now: VideoDrawing) => void;
    /** Its copy may have been made ready before a restart. */
    kept?: KeptReadyVideo;
  } = {},
): (
  onProgress: ((sent: number) => void) | undefined,
  signal: AbortSignal,
  draw?: (now: VideoDrawing) => void,
) => Promise<StagedUploadResult> {
  const stopped = new AbortController();
  options.removed?.addEventListener("abort", () => stopped.abort(), {
    once: true,
  });
  if (options.removed?.aborted) stopped.abort();

  // The run in front: what the making ready tells goes to its ring and tile.
  let ring: ((share: number) => void) | null = null;
  let share = 0;
  let drawNow = options.draw ?? null;
  let undrawn: VideoDrawing | null = null;
  const onShare = (now: number) => {
    // The ring never goes back.
    if (now <= share) return;
    share = now;
    ring?.(share);
  };
  const draw = (now: VideoDrawing) => {
    if (drawNow) drawNow(now);
    else undrawn = { ...undrawn, ...now };
  };

  let name: string | null = null;
  const make = (): Promise<ReadyVideo> => {
    const made = Promise.resolve(video).then(async (picked) => {
      name ??= picked.video?.name ?? newVideoName();
      const known = name;
      const again = options.kept ? await readyAgain(known, options.kept) : null;
      if (again) return again;
      return inTurn(() => {
        throwIfAborted(stopped.signal);
        return makeReady(picked, known, {
          signal: stopped.signal,
          onShare,
          draw,
        });
      });
    });
    // Heard by the run; one removed first has nobody to tell.
    made.catch(() => undefined);
    return made;
  };
  let making: Promise<ReadyVideo> | null = make();
  let link: VideoLink | null = null;

  const send = async (
    ready: ReadyVideo,
    signal: AbortSignal,
  ): Promise<OutboxAttachment> => {
    if (!link || Date.now() >= link.lapses) {
      const ticket = await mint(
        {
          filename: ready.filename,
          content_type: ready.contentType,
          size_bytes: ready.byteSize,
          duration_seconds: ready.seconds,
          ...(ready.posterUri ? { with_preview: true } : {}),
        },
        signal,
      );
      const { storagePath } = readSignedUpload(ticket);
      const target = readResumableUpload(ticket);
      if (!target) {
        throw new Error("Upload URL response missing a resumable target.");
      }
      const preview = ready.posterUri ? readPreviewUpload(ticket) : null;
      const minted: VideoLink = {
        storagePath,
        target,
        posterPath: null,
        uploadUrl: null,
        lapses: Date.now() + UPLOAD_LINK_LIFE_MS,
      };
      link = minted;
      // Best effort, as a photo's preview is: without it the video is a
      // plain tile with its length.
      if (preview && ready.posterUri) {
        minted.posterPath = await putFile(
          preview.signedUrl,
          ready.posterUri,
          "image/jpeg",
          { signal },
        ).then(
          () => preview.storagePath,
          () => null,
        );
      }
    }
    throwIfAborted(signal);
    const on = link;
    try {
      await uploadResumable(
        sourceOf(ready),
        { ...on.target, contentType: ready.contentType },
        {
          supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
          signal,
          resumeUrl: on.uploadUrl,
          onUploadUrl: (url) => {
            on.uploadUrl = url;
          },
          onProgress: (sent, total) =>
            onShare(
              ready.share + (1 - ready.share) * (total > 0 ? sent / total : 0),
            ),
        },
      );
    } catch (error) {
      // Only a connection that kept failing leaves the link good to go on
      // with. Refused, it may have lapsed: the next try asks for another.
      const cutOff =
        signal.aborted ||
        (error instanceof ResumableUploadError && error.failure === "network");
      if (!cutOff) link = null;
      throw error;
    }
    return {
      storagePath: on.storagePath,
      filename: ready.filename,
      contentType: ready.contentType,
      byteSize: ready.byteSize,
      width: ready.width,
      height: ready.height,
      thumbhash: ready.thumbhash,
      durationSeconds: ready.seconds,
      ...(on.posterPath ? { previewStoragePath: on.posterPath } : {}),
    };
  };

  return (onProgress, signal, drawOnTile) =>
    trackUpload(async () => {
      signal.addEventListener("abort", () => stopped.abort(), { once: true });
      if (signal.aborted) stopped.abort();
      if (drawOnTile && !options.draw) {
        drawNow = drawOnTile;
        if (undrawn) drawOnTile(undrawn);
        undrawn = null;
      }
      // A new run's ring starts empty: it shows again what was reached.
      ring = onProgress ?? null;
      if (share > 0) ring?.(share);
      let ready: ReadyVideo | null = null;
      try {
        making ??= make();
        ready = await abortable(making, signal);
        onShare(ready.share);
        const made = ready;
        const attachment = await againOnReturn(() => send(made, signal), {
          worthAnother: canRetryUpload,
          signal,
        });
        // It is in the bucket: the copy has done its part.
        deleteVideoFile(ready.file);
        return { status: "attached", attachment };
      } catch (error) {
        // Removed while it waited or went: nothing failed.
        if (signal.aborted) return { status: "cancelled" };
        if (!ready) making = null;
        if (error instanceof PickEndedError) {
          return { status: "refused", reason: error.reason, retryable: false };
        }
        if (error instanceof VideoRefusedError) {
          // By reason alone, never with its name or its bytes.
          Sentry.captureMessage("chat video refused", {
            level: "info",
            tags: { reason: error.refusal },
          });
          return {
            status: "refused",
            reason: REFUSAL_WORDS[error.refusal],
            retryable: false,
          };
        }
        recordUploadFailure(error);
        if (!ready && codeOf(error) === "E_SPACE") {
          // Worth another try once the member has made room.
          return { status: "refused", reason: VIDEO_NO_ROOM, retryable: true };
        }
        const retryable = canRetryUpload(error);
        const tooLarge =
          error instanceof ResumableUploadError &&
          error.failure === "too_large";
        if (!retryable && ready) deleteVideoFile(ready.file);
        return {
          status: "refused",
          reason: tooLarge
            ? REFUSAL_WORDS["too-large"]
            : (definitiveRefusalMessage(error) ??
              (ready ? VIDEO_UPLOAD_FAILED : VIDEO_PICK_FAILED)),
          retryable,
        };
      } finally {
        ring = null;
      }
    });
}
