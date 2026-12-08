import { formatBytes } from "@repo/formatting";
import {
  MEETING_RECORDING_UPLOAD_COPY,
  MIN_MEETING_RECORDING_SECONDS,
  meetingRecordingMimeType,
} from "@repo/validation";

/**
 * A recording picked on the web, checked the moment it is picked
 * (`spec/behavior/meetings.md` § Uploading a recording): shared by today's
 * notes box and the new tree's start card (#7281), which moved it here out
 * of today's `recording-upload.tsx` and `lib/audio-duration.ts` so neither
 * crosses the cutover's fence for it. Browser only: it reads the file's
 * length with an `<audio>` element.
 */

/**
 * How long an audio file is, in seconds, as this browser reads it, or null
 * when it can't (a format the browser doesn't play). Nothing is uploaded or
 * played: only the file's header is read.
 */
export function readAudioDuration(
  file: Blob,
  timeoutMs = 15_000,
): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    let done = false;
    const finish = (seconds: number | null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      audio.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const read = () => {
      const { duration } = audio;
      if (Number.isFinite(duration) && duration > 0) finish(duration);
      else if (duration === Infinity) {
        // A recording with no length in its header: seeking past the end
        // makes the browser work it out, and `durationchange` fires again.
        audio.currentTime = 1e9;
      }
    };
    audio.preload = "metadata";
    audio.addEventListener("loadedmetadata", read);
    audio.addEventListener("durationchange", read);
    audio.addEventListener("error", () => finish(null));
    audio.src = url;
  });
}

/** A picked recording and its length. */
export type ChosenRecording = { file: File; seconds: number };

/** What is wrong with a file, or what it is. */
export async function inspectMeetingRecordingFile(
  file: File,
  limits: { maxBytes: number; maxSeconds: number },
  readDuration: (file: Blob) => Promise<number | null> = readAudioDuration,
): Promise<{ chosen: ChosenRecording } | { problem: string }> {
  const copy = MEETING_RECORDING_UPLOAD_COPY;
  if (!meetingRecordingMimeType(file.name, file.type)) {
    return { problem: copy.notRecording };
  }
  if (file.size === 0) return { problem: copy.empty };
  if (file.size > limits.maxBytes) {
    return {
      problem: copy.tooBig(formatBytes(file.size), formatBytes(limits.maxBytes)),
    };
  }
  const seconds = await readDuration(file);
  if (seconds === null) return { problem: copy.noLength };
  if (seconds < MIN_MEETING_RECORDING_SECONDS) return { problem: copy.tooShort };
  if (seconds > limits.maxSeconds) {
    return { problem: copy.tooLong(seconds, limits.maxSeconds) };
  }
  return { chosen: { file, seconds } };
}
