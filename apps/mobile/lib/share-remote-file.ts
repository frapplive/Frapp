import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";

/**
 * Downloads a member's file into the cache and hands it to the system share
 * sheet: a chat image from the viewer (#2874, `lib/chat/share-attachment.ts`)
 * and a library document from s12 (#4409, `lib/more/document-file.ts`).
 *
 * The sheet takes a local file, not a URL, so the file is downloaded first.
 * Downloading it never shows it as a page: that writes the bytes to disk
 * whatever `Content-Disposition` the signed URL carries, and what opens
 * the file afterwards is whatever app the member picks, which types it by the
 * extension the caller chose. So every caller names the file with an
 * extension from an upload allowlist: chat's from the declared type, a
 * document's from the type the library files it under, else its stored
 * extension when that is on the `document` list. Never one a member typed and
 * nothing checked (`spec/behavior/chat/README.md` § File and image uploads).
 *
 * **What the sheet offers.** iOS heads the sheet with the file's name and
 * thumbnail and offers Save to Files, Save Image for a photo (to Photos,
 * which the `NSPhotoLibraryAddUsageDescription` purpose string allows since
 * 0.17.0, #2888) and the installed apps that take the type. Android lists the
 * installed apps that accept the type, so what opening or saving means there
 * depends on the device (Drive, a PDF viewer, Files). A photo's own Save,
 * straight to the camera roll on both, is `lib/save-photos.ts`, which
 * downloads through {@link downloadRemoteFile} too.
 */
export interface RemoteFile {
  /**
   * Names the file's cache folder (a chat attachment's id, a document's id),
   * so two files with the same name never overwrite each other while a share
   * sheet is still reading one.
   */
  key: string;
  url: string;
  /** One safe path segment, its extension already following the type. */
  name: string;
  mimeType: string | null;
}

export interface ShareRemoteFileOptions {
  /** The cache folder this caller's files live under. */
  folder: string;
  /** Android's chooser title. */
  dialogTitle: string;
  /**
   * Asked once the download lands: a caller that has moved on since (a
   * viewer that closed, a later tap) must not have a sheet appear over
   * whatever the member is doing now.
   */
  shouldPresent?: () => boolean;
  /** Stops the download once that caller has moved on. */
  signal?: AbortSignal;
}

/**
 * iOS activities that write somewhere the app holds no permission for:
 * Assign to Contact writes a contact photo. (Save to Camera Roll was here
 * too until the app declared the photo-library add purpose string, #2888.)
 */
const EXCLUDED_IOS_ACTIVITIES = ["com.apple.UIKit.activity.AssignToContact"];

/** Longest name stem a caller writes, well under every file system's limit. */
const MAX_STEM_LENGTH = 80;

/**
 * A member-chosen name made safe to be one path segment: its own extension
 * dropped (the caller adds one from the declared type), anything but letters,
 * digits, `-` and `_` collapsed to `_`, and capped at `MAX_STEM_LENGTH`.
 * Empty when nothing usable is left, for the caller to substitute its own.
 */
export function safeFileStem(name: string): string {
  return name
    .replace(/\.[^./\\]*$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_STEM_LENGTH);
}

export interface DownloadOptions {
  /**
   * Stops the download itself when the caller has moved on. Without it, one
   * nobody waits for any more goes on taking the connection from the next.
   */
  signal?: AbortSignal;
  /** Only the file's bytes from `begin` up to `end`, which isn't included. */
  range?: { begin: number; end: number };
  /** Told when the server answered without the file: its link may be too old. */
  refused?: () => void;
}

export interface DownloadedFile {
  uri: string;
  headers: Record<string, string>;
  /** Only the range asked for: a server that takes no ranges sends it all. */
  partial: boolean;
}

/** Numbers each download, so none writes where another is still writing. */
let downloads = 0;

/** Where `key`'s files are kept in the cache; null where there is none. */
function cachePlace(folder: string, key: string): string | null {
  const cache = FileSystem.cacheDirectory;
  return cache ? `${cache}${folder}/${encodeURIComponent(key)}/` : null;
}

/**
 * Downloads `file` into `<cache>/<folder>/<key>/<name>`, or `null` when it
 * couldn't be: no cache directory, a network failure, a download the caller
 * stopped, or any status but 200 (or 206, for a range). A download resolves
 * on any HTTP status and writes the error body to the file, so without the
 * status check an expired URL would hand on an XML error page. `headers` are
 * the response's, for a caller that names the file by the type the server
 * sent.
 *
 * It arrives beside its place and takes it only once it is all here. Another
 * app may still be reading the copy it was handed last time, and Android
 * would otherwise empty that one to write this one into it.
 */
export async function downloadRemoteFile(
  file: Pick<RemoteFile, "key" | "url" | "name">,
  folder: string,
  { signal, range, refused }: DownloadOptions = {},
): Promise<DownloadedFile | null> {
  let arriving: string | null = null;
  try {
    const directory = cachePlace(folder, file.key);
    if (!directory) return null;
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    downloads += 1;
    arriving = `${directory}${downloads}.part`;
    const download = await fetchToFile(
      file.url,
      arriving,
      {
        // iOS's default is a background session, which with no signal never
        // fails: it waits, so a save, a share or a copy would hang with
        // nothing said. A member is watching this one, and can press again.
        sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
        // A range is of the bytes as sent, so they must be sent as they are.
        ...(range
          ? {
              headers: {
                Range: `bytes=${range.begin}-${range.end - 1}`,
                "Accept-Encoding": "identity",
              },
            }
          : {}),
      },
      signal,
    );
    if (!download) return null;
    const partial = range !== undefined && download.status === 206;
    if (download.status !== 200 && !partial) {
      refused?.();
      return null;
    }
    const uri = `${directory}${file.name}`;
    await FileSystem.moveAsync({ from: arriving, to: uri });
    arriving = null;
    return { uri, headers: download.headers ?? {}, partial };
  } catch {
    return null;
  } finally {
    if (arriving) {
      void FileSystem.deleteAsync(arriving, { idempotent: true }).catch(
        () => undefined,
      );
    }
  }
}

/**
 * The download itself; null when `signal` stopped it. As a task whether or
 * not there is a `signal`: only that kind can be stopped, and on Android the
 * other (`downloadAsync`) never settles when the connection drops partway.
 */
async function fetchToFile(
  url: string,
  uri: string,
  options: FileSystem.DownloadOptions,
  signal: AbortSignal | undefined,
): Promise<FileSystem.FileSystemDownloadResult | null> {
  if (signal?.aborted) return null;
  const task = FileSystem.createDownloadResumable(url, uri, options);
  const stop = () => void task.cancelAsync().catch(() => undefined);
  signal?.addEventListener("abort", stop);
  try {
    const download = await task.downloadAsync();
    return signal?.aborted ? null : (download ?? null);
  } finally {
    signal?.removeEventListener("abort", stop);
    // A finished one keeps listening for progress until it is cancelled.
    stop();
  }
}

/** Drops what `downloadRemoteFile` keeps in the cache for `key`. */
export async function forgetRemoteFiles(
  folder: string,
  key: string,
): Promise<void> {
  const directory = cachePlace(folder, key);
  if (!directory) return;
  await FileSystem.deleteAsync(directory, { idempotent: true }).catch(
    () => undefined,
  );
}

/** A response header by name, whatever case the platform kept it in. */
export function headerValue(
  headers: Record<string, string>,
  name: string,
): string | null {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) return value;
  }
  return null;
}

/**
 * False when the file couldn't be downloaded or shared, for the caller to say
 * so. True once the sheet was presented, or when `shouldPresent` declined it.
 * A member who dismisses the sheet is not a failure.
 */
export async function shareRemoteFile(
  file: RemoteFile,
  {
    folder,
    dialogTitle,
    shouldPresent = () => true,
    signal,
  }: ShareRemoteFileOptions,
): Promise<boolean> {
  try {
    const onIos = Platform.OS === "ios";
    if (!onIos && !(await Sharing.isAvailableAsync())) return false;

    const download = await downloadRemoteFile(file, folder, { signal });
    if (!download) return false;
    if (!shouldPresent()) return true;

    if (onIos) {
      // React Native's own share sheet, because it can exclude activities and
      // expo-sharing can't.
      await Share.share(
        { url: download.uri },
        { excludedActivityTypes: EXCLUDED_IOS_ACTIVITIES },
      );
    } else {
      await Sharing.shareAsync(download.uri, {
        dialogTitle,
        ...(file.mimeType ? { mimeType: file.mimeType } : {}),
      });
    }
    return true;
  } catch {
    return false;
  }
}
