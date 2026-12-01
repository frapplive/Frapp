import { Logger } from '@nestjs/common';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import {
  STRIPPABLE_IMAGE_CONTENT_TYPE,
  stripImageMetadata,
} from '#domain/utils/image-metadata';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * The server's half of #6470: no photo a member uploads keeps the GPS
 * location or device identifiers its EXIF carried, whichever client sent it.
 *
 * Every member upload goes straight from the client to Storage through a
 * signed URL, so the API never sees the bytes on the way in. It sees the path
 * when the client claims it on a write (a chat send, an album photo, a task
 * proof, a profile photo, a document), and that write is where this runs: it
 * reads the stored object back, removes the metadata losslessly
 * (`stripImageMetadata`), and stores the result over the original before the
 * write persists the path. Nothing hands a reader a link to an object until
 * its write has persisted it, so no reader ever receives the original.
 *
 * The phone strips on its own too (it re-encodes every JPEG it uploads, which
 * writes no metadata), so for a current build this finds nothing to remove
 * and costs one read. It is here for the clients that don't: older phone
 * builds, which sent a small JPEG as picked, the web app, which does the same,
 * and anything else that can hold a signed URL.
 *
 * Only paths whose extension names a format the stripper can rewrite are
 * read. Every key a mint hands out ends in the member's own filename made
 * safe, extension kept, so a PDF or a video is never downloaded just to learn
 * it is not a photo. A client that labels a JPEG `.pdf` is only failing to
 * protect its own member.
 *
 * Never throws. The claim it runs inside is a member's message or upload, and
 * a Storage hiccup here must not lose it, so a failure is reported (level
 * `error`, so it reaches Sentry) and the write goes ahead with the object as
 * stored.
 */
export async function stripUploadedPhotoMetadata(
  storage: IStorageProvider,
  bucket: string,
  path: string,
): Promise<void> {
  if (!PHOTO_EXTENSION.test(path)) return;
  try {
    const stored = await storage.downloadFile(bucket, path);
    if (!stored) return;
    const stripped = stripImageMetadata(stored);
    if (!stripped?.changed) return;
    await storage.uploadFile(
      bucket,
      path,
      stripped.bytes,
      STRIPPABLE_IMAGE_CONTENT_TYPE[stripped.format],
    );
  } catch (error) {
    reportCaughtFailure(logger, {
      level: 'error',
      site: 'upload-photo-metadata-strip',
      message: `Could not strip photo metadata from ${bucket}/${path}; it stays as uploaded`,
      error,
    });
  }
}

/** Many at once, for a claim that carries several (a chat message's photos). */
export async function stripUploadedPhotosMetadata(
  storage: IStorageProvider,
  bucket: string,
  paths: readonly string[],
): Promise<void> {
  await Promise.all(
    paths.map((path) => stripUploadedPhotoMetadata(storage, bucket, path)),
  );
}

/** The extensions `stripImageMetadata` has a format for, as upload keys spell them. */
const PHOTO_EXTENSION = /\.(jpe?g|png|webp)$/i;

const logger = new Logger('UploadedPhotoMetadata');
