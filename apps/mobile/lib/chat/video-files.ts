import { Directory, File, Paths } from "expo-file-system";
import { randomClientId } from "@repo/api-sdk";

/**
 * Where a chat video's files are kept on the phone while it is made ready and
 * sent (#9544), in the cache, which the system may clear:
 *
 * - `<name>.part.mp4`, the copy being made smaller or cleaned,
 * - `<name>.mp4` or `<name>.mov`, that copy once it is clean: the file that
 *   is sent. It gets this name last, so a file by it is always ready to go,
 * - `<name>.jpg`, its first frame, drawn on its tile.
 *
 * The name is picked as the video is, and kept with its message
 * (`sending-photos.ts`), so a restart finds what was made.
 */
const FOLDER = "chat-videos";

/** Where the library puts each file it hands over (`modules/photo-picker`). */
const PICKED_FOLDER = "photo-library";

/** Nothing in either folder is needed for longer than this. */
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

/** A video's ready copy is MP4 when it was made smaller, else as picked. */
const READY_EXTENSIONS = ["mp4", "mov"] as const;

export type VideoExtension = (typeof READY_EXTENSIONS)[number];

const folder = () => new Directory(Paths.cache, FOLDER);

/** A name for a video just picked. */
export function newVideoName(): string {
  return randomClientId();
}

/** Makes the folder, and answers the file a video's copy is written to. */
export function videoPartFile(name: string): File {
  const home = folder();
  if (!home.exists) home.create({ intermediates: true, idempotent: true });
  return new File(home, `${name}.part.mp4`);
}

export function videoReadyFile(name: string, extension: VideoExtension): File {
  return new File(folder(), `${name}.${extension}`);
}

/** The copy that is ready to send, when there is one. */
export function readyVideoOf(name: string): File | null {
  for (const extension of READY_EXTENSIONS) {
    try {
      const file = videoReadyFile(name, extension);
      if (file.exists) return file;
    } catch {
      // Not there.
    }
  }
  return null;
}

export function videoPosterFile(name: string): File {
  return new File(folder(), `${name}.jpg`);
}

/** Its first frame's address, or "" when none was drawn. */
export function videoPosterUri(name: string): string {
  try {
    const poster = videoPosterFile(name);
    return poster.exists ? poster.uri : "";
  } catch {
    return "";
  }
}

let kept = false;

/**
 * Runs `drop` with every file left where it is. Signing out drops what waits
 * and stops its uploads the way a removal does, and a message's video goes
 * up again once its member is back.
 */
export function keepingVideoFiles(drop: () => void): void {
  kept = true;
  try {
    drop();
  } finally {
    kept = false;
  }
}

/** Deletes a file that is needed no more. One that can't be is purged later. */
export function deleteVideoFile(file: File | string | null): void {
  if (!file || kept) return;
  try {
    const gone = typeof file === "string" ? new File(file) : file;
    if (gone.exists) gone.delete();
  } catch {
    // `purgeOldVideoFiles` takes what this leaves.
  }
}

/** Deletes everything a removed or refused video left, its first frame too. */
export function deleteVideoFiles(name: string): void {
  if (kept) return;
  try {
    deleteVideoFile(new File(folder(), `${name}.part.mp4`));
    deleteVideoFile(readyVideoOf(name));
    deleteVideoFile(videoPosterFile(name));
  } catch {
    // As above.
  }
}

let purged = false;

/**
 * Clears what a crash, a closed app or a removed pick left in both folders,
 * once a run: anything older than a week.
 */
export function purgeOldVideoFiles(now: number = Date.now()): void {
  if (purged) return;
  purged = true;
  for (const name of [FOLDER, PICKED_FOLDER]) {
    try {
      const home = new Directory(Paths.cache, name);
      if (!home.exists) continue;
      for (const entry of home.list()) {
        if (!(entry instanceof File)) continue;
        const changed = entry.modificationTime;
        if (typeof changed === "number" && now - changed > KEPT_MS) {
          entry.delete();
        }
      }
    } catch {
      // Nothing to clear, or not ours to list.
    }
  }
}

/** Test seam: the next call purges again. */
export function resetVideoPurgeForTests(): void {
  purged = false;
}
