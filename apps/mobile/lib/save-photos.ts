import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { viewableImageExtension } from "@repo/chat-core/attachments";
import { loadMediaLibrary, type MediaLibraryModule } from "./media-library";
import { ensureCaptureDate } from "./photo-capture-date";
import { downloadRemoteFile, safeFileStem } from "./share-remote-file";

/**
 * Saves chapter photos to the phone's camera roll: a chat photo, an album's
 * photo or all of an album, a task's photo (`spec/behavior/photos.md` § What
 * a member sees and does, "Saving to the phone"). A member asked for it in
 * the chapter's Suggestions channel rather than screenshotting every photo; WhatsApp, Instagram and
 * Google Photos all put Save in the photo viewer's top bar and in a photo's
 * long-press menu.
 *
 * It asks for add-only access first, so the OS prompt answers the tap that
 * asked (iOS's "Add Photos Only", the Android 12-and-below storage write;
 * Android 13 and up needs none). Then each photo is downloaded into the cache
 * and copied into the library, one at a time, so a whole album never holds
 * more than one photo on disk twice.
 *
 * The file's extension comes from a viewable image type, never from a name a
 * member typed (`spec/behavior/chat/README.md` § File and image uploads): the
 * declared type when the caller has one (chat), else the type the storage
 * server sent (albums and tasks, whose reads carry none). Anything else is a
 * failure, not a save: the photo library takes only images.
 */
export interface SavablePhoto {
  /** Names the photo's cache folder, so two saves never share a file. */
  id: string;
  /** Its signed URL. */
  url: string;
  /** The sender's name for it, for the saved file's name where there is one. */
  filename?: string | null;
  /** Its declared type, where the read carries one (chat). */
  contentType?: string | null;
  /**
   * When its message was sent (ISO), for a JPEG that records no capture time
   * (#7567): written in before the save, so the library files the photo near
   * the day it was shared rather than today. A JPEG with its own date keeps
   * it.
   */
  sentAt?: string | null;
}

/**
 * - `saved`: every photo is in the library.
 * - `partial`: some are; `saved` says how many.
 * - `failed`: none could be downloaded or saved.
 * - `denied`: the member said no to the prompt just now.
 * - `blocked`: they said no before and the OS won't ask again, so only
 *   Settings can turn it on.
 * - `unavailable`: this build has no media library (a store build before
 *   0.17.0, or web), where no Save control is drawn. Expo Go ships the
 *   module, so Save shows there.
 */
export type SaveOutcome =
  | { kind: "saved"; saved: number }
  | { kind: "partial"; saved: number; total: number }
  | { kind: "failed" }
  | { kind: "denied" }
  | { kind: "blocked" }
  | { kind: "unavailable" };

/** Whether this build can save to the camera roll, for drawing the control. */
export function canSavePhotos(
  library: MediaLibraryModule | null = loadMediaLibrary(),
): boolean {
  return library !== null;
}

/** What the library is called where the member will look for the photo. */
export const CAMERA_ROLL_NAME =
  Platform.OS === "ios" ? "Photos" : "your gallery";

const CACHE_FOLDER = "photo-save";

/**
 * Numbers each photo's download, so two saves of one photo at once (the
 * viewer's Save while a message's or an album's save runs) never share a
 * cache file that the first to finish deletes under the other.
 */
let downloads = 0;

export async function savePhotos(
  photos: readonly SavablePhoto[],
  library: MediaLibraryModule | null = loadMediaLibrary(),
): Promise<SaveOutcome> {
  if (!library) return { kind: "unavailable" };
  if (photos.length === 0) return { kind: "failed" };
  try {
    const permission = await library.requestPermissionsAsync(true);
    if (!permission.granted) {
      return permission.canAskAgain ? { kind: "denied" } : { kind: "blocked" };
    }
  } catch {
    return { kind: "failed" };
  }

  let saved = 0;
  for (const photo of photos) {
    if (await saveOne(photo, library)) saved += 1;
  }
  if (saved === photos.length) return { kind: "saved", saved };
  if (saved === 0) return { kind: "failed" };
  return { kind: "partial", saved, total: photos.length };
}

async function saveOne(
  photo: SavablePhoto,
  library: MediaLibraryModule,
): Promise<boolean> {
  const stem = safeFileStem(photo.filename ?? "") || "photo";
  const declared = photo.contentType
    ? viewableImageExtension(photo.contentType)
    : null;
  // A declared type that isn't a viewable image is never saved.
  if (photo.contentType && !declared) return false;
  const download = await downloadRemoteFile(
    {
      key: `${photo.id}-${(downloads += 1)}`,
      url: photo.url,
      name: declared ? `${stem}.${declared}` : stem,
    },
    CACHE_FOLDER,
  );
  if (!download) return false;
  let uri = download.uri;
  try {
    if (!declared) {
      const served = viewableImageExtension(
        headerValue(download.headers, "content-type"),
      );
      if (!served) return false;
      const named = `${uri}.${served}`;
      await FileSystem.moveAsync({ from: uri, to: named });
      uri = named;
    }
    // iOS Photos and Android's MediaStore date the asset from its EXIF.
    if (photo.sentAt && uri.endsWith(".jpg")) {
      const sent = new Date(photo.sentAt);
      if (!Number.isNaN(sent.getTime())) await ensureCaptureDate(uri, sent);
    }
    await library.saveToLibraryAsync(uri);
    return true;
  } catch {
    return false;
  } finally {
    // The library keeps its own copy; the cached one is done with.
    void FileSystem.deleteAsync(uri, { idempotent: true }).catch(
      () => undefined,
    );
  }
}

/** A response header by name, whatever case the platform kept it in. */
function headerValue(
  headers: Record<string, string>,
  name: string,
): string | null {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) return value;
  }
  return null;
}
