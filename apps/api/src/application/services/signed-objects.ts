import type { Logger } from '@nestjs/common';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** One stored object: its bucket and its key. */
export interface StoredObject {
  bucket: string;
  storage_path: string;
}

/** A stored object's identity, as the signing map keys it. */
export function objectKey(object: StoredObject): string {
  return `${object.bucket} ${object.storage_path}`;
}

/**
 * Forced-download signed URLs for member-uploaded objects, keyed by
 * {@link objectKey}: the one signing path for chat's attachments and a
 * report's held evidence (`ChatAttachmentService`) and for Photos' album
 * photos, uploaded or pulled from chat (`PhotoAlbumService`, #6263), so the
 * trust-boundary choice below cannot drift between them. An object that could
 * not be signed is left out of the map and logged; the caller omits it.
 *
 * Batched per bucket (#1231): a signed URL is one provider round trip
 * whether it signs one path or many, and one bucket's failure must not take
 * another's objects down with it.
 *
 * `forceDownload: true` on every call: `spec/behavior/chat/README.md`'s
 * "trust boundary" section is explicit that a signed upload URL cannot pin a
 * content type, so a member can store HTML declared as `image/png`; forcing
 * `Content-Disposition: attachment` keeps that from rendering as HTML if a
 * reader opens the URL directly. An image element ignores the disposition.
 * Dropping this is a security regression, not a UX one; see
 * `IStorageProvider.getSignedDownloadUrls`'s doc comment.
 */
export async function signForcedDownloads(
  storage: IStorageProvider,
  objects: readonly StoredObject[],
  ttlSeconds: number,
  logger: Logger,
  context: Record<string, unknown>,
  /** What the objects are, for the logs: "chat attachments" / "chat attachment". */
  label: { many: string; one: string },
): Promise<Map<string, string>> {
  const pathsByBucket = new Map<string, Set<string>>();
  for (const { bucket, storage_path } of objects) {
    const paths = pathsByBucket.get(bucket) ?? new Set<string>();
    paths.add(storage_path);
    pathsByBucket.set(bucket, paths);
  }

  const urls = new Map<string, string>();
  await Promise.all(
    [...pathsByBucket].map(async ([bucket, pathSet]) => {
      const paths = [...pathSet];
      let signed: Record<string, string>;
      try {
        signed = await storage.getSignedDownloadUrls(
          bucket,
          paths,
          ttlSeconds,
          true,
        );
      } catch (error) {
        logThrowable(
          logger,
          'warn',
          `Could not sign a batch of ${label.many} ${JSON.stringify({ ...context, bucket })}; omitting them`,
          error,
        );
        return;
      }
      for (const storagePath of paths) {
        const url = signed[storagePath];
        if (url) {
          urls.set(objectKey({ bucket, storage_path: storagePath }), url);
        } else {
          // Only per object for a path missing from an otherwise signed
          // bucket: a whole-bucket failure already logged once above.
          logger.warn(`Could not sign a ${label.one}; omitting it`, {
            ...context,
            storagePath,
          });
        }
      }
    }),
  );
  return urls;
}
