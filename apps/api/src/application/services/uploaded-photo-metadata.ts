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
 * when the client claims it on a write, and that write is where this runs: it
 * reads the stored object back, removes the metadata losslessly
 * (`stripImageMetadata`), and stores the result over the original before the
 * write persists the path. Nothing hands a reader a link to an object until
 * its write has persisted it, so no reader receives the original.
 *
 * ## Where it runs
 *
 * Each write that persists a member's uploaded photo calls it, after its own
 * checks (the path is the caller's to claim, and no other row files it) and
 * before the row: a chat send (scheduled sends included, and the photos'
 * preview copies), an album add (previews too), task photos, a service proof,
 * a document or a new version of one, a minutes file, a Backwork file, a
 * profile photo, a chapter logo and a chat background. A new confirm for a
 * member upload calls it the same way. Photos the API files itself from Google
 * Drive go through `withoutPhotoMetadata` before they are stored instead.
 * Photos stored before #6470 keep what they had; #6494 tracks a backfill.
 *
 * ## What it costs
 *
 * One read of each claimed photo. The phone re-encodes every JPEG it uploads
 * (no identifying metadata survives that), so for a current build's JPEG the
 * read finds nothing and nothing is written. A write back happens for a photo
 * that still identifies something: a JPEG from the web app or an older phone
 * build, which go up as picked, or a PNG or WebP carrying text or EXIF (an
 * iPhone screenshot's XMP is one). Paths whose extension names no format the
 * stripper rewrites are never read: every key a mint hands out ends in the
 * member's own filename made safe, extension kept, so a PDF or a video is
 * never downloaded to learn it is not a photo. A client that labels a JPEG
 * `.pdf` is only failing to protect its own member.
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

/**
 * Many at once, for a claim that carries several (a chat message's photos, an
 * album add of up to fifty). At most {@link CONCURRENT_STRIPS} are in memory
 * at a time: each is held whole, up to the 25 MB upload cap and a copy, and
 * the API runs as one 1 GiB instance.
 */
export async function stripUploadedPhotosMetadata(
  storage: IStorageProvider,
  bucket: string,
  paths: readonly string[],
): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < paths.length) {
      const path = paths[next++];
      await stripUploadedPhotoMetadata(storage, bucket, path);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENT_STRIPS, paths.length) }, worker),
  );
}

/** How many photos one claim strips at once. */
const CONCURRENT_STRIPS = 3;

/** The extensions `stripImageMetadata` has a format for, as upload keys spell them. */
const PHOTO_EXTENSION = /\.(jpe?g|png|webp)$/i;

const logger = new Logger('UploadedPhotoMetadata');
