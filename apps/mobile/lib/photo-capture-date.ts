import * as FileSystem from "expo-file-system/legacy";
import {
  captureDateFromExifRecord,
  captureDateOf,
  jpegExif,
  jpegWithExif,
  type CaptureDate,
} from "@repo/validation";

/**
 * When a photo was taken, written into the JPEG the phone uploads or saves
 * (#7567, `@repo/validation`'s `photo-exif.ts`).
 *
 * The phone re-encodes a camera photo before it uploads it, which drops all
 * of its EXIF and so its GPS position (#6470). The time it was taken is the
 * one thing worth putting back: Apple Photos, Google Photos and Windows file
 * a saved photo under it. So the picker's `exif` is read once, the capture
 * time is taken from it, and the rest, location and all, is dropped there and
 * never kept ({@link capturedAssets}).
 */

/** The picked asset with its capture time and without the rest of its EXIF. */
export type DatedAsset<T extends { exif?: Record<string, unknown> | null }> =
  Omit<T, "exif"> & { exif?: null; takenAt: CaptureDate | null };

/**
 * Each picked asset with its capture time read from its `exif` and the
 * dictionary itself dropped, so nothing that places the member is held past
 * the pick.
 */
export function capturedAssets<
  T extends { exif?: Record<string, unknown> | null },
>(assets: readonly T[]): DatedAsset<T>[] {
  return assets.map((asset) => ({
    ...asset,
    exif: null,
    takenAt: captureDateFromExifRecord(asset.exif ?? null),
  }));
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  // In slices: one String.fromCharCode per byte of a 1-2 MB photo is slow.
  let binary = "";
  // 8 KB per call keeps well inside every engine's argument limit.
  const step = 0x2000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

type JpegFiles = Pick<
  typeof FileSystem,
  "readAsStringAsync" | "writeAsStringAsync"
>;

/**
 * Reads the JPEG at `uri`, rewrites it with what `change` returns, and says
 * whether it wrote. `change` returns `null` to leave the file as it is. A
 * file that can't be read or parsed is left alone, and nothing throws: a
 * photo without its date still sends or saves.
 */
async function rewriteJpeg(
  uri: string,
  files: JpegFiles,
  change: (bytes: Uint8Array) => Uint8Array | null,
): Promise<boolean> {
  try {
    const bytes = base64ToBytes(
      await files.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      }),
    );
    const changed = change(bytes);
    if (!changed) return false;
    await files.writeAsStringAsync(uri, bytesToBase64(changed), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes `taken` into the JPEG at `uri` as a minimal EXIF block: the
 * orientation it already records (upright after a re-encode, which draws the
 * pixels upright) and the capture time. Returns whether it did.
 */
export function writeCaptureDate(
  uri: string,
  taken: CaptureDate,
  files: JpegFiles = FileSystem,
): Promise<boolean> {
  return rewriteJpeg(uri, files, (bytes) =>
    jpegWithExif(bytes, jpegExif(bytes)?.orientation ?? 1, taken),
  );
}

/**
 * Before a photo is saved to the camera roll: when the JPEG at `uri` records
 * no capture time (one sent before #7567, or from a browser that never had
 * one), writes `fallback`, the message's sent time, so the library files it
 * near the day it was shared instead of today. A JPEG that has its date is
 * left alone. Returns whether it wrote.
 */
export function ensureCaptureDate(
  uri: string,
  fallback: Date,
  files: JpegFiles = FileSystem,
): Promise<boolean> {
  return rewriteJpeg(uri, files, (bytes) => {
    const exif = jpegExif(bytes);
    if (exif?.taken) return null;
    return jpegWithExif(bytes, exif?.orientation ?? 1, captureDateOf(fallback));
  });
}
