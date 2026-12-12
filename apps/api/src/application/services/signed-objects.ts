import type { Logger } from '@nestjs/common';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** One stored object: its bucket and its key. */
export interface StoredObject {
  bucket: string;
  storage_path: string;
}

/** Options controlling how {@link signDownloadUrls} requests and caches URLs. */
export interface SignDownloadUrlsOptions {
  forceDownload: boolean;
}

interface CachedSignedUrl {
  url: string;
  /** Timestamp (ms) until which this URL is reused without calling Storage. */
  reuseUntil: number;
  /**
   * Timestamp (ms) until which this URL may be served as a stale fallback when
   * Storage throws during re-signing (leaves at least a quarter of its TTL).
   */
  staleUntil: number;
}

/** Bound on the per-provider reuse cache; the least recently used entry goes first past it. */
export const MAX_CACHED_URLS = 5000;

/** Minimum fraction of a signed URL's TTL that must remain to serve it stale on Storage error. */
const STALE_MIN_REMAINING_FRACTION = 1 / 4;

/**
 * Per-provider bounded LRU cache of signed download URLs. Keying the WeakMap
 * by `IStorageProvider` shares one cache across services wired to the same
 * storage provider (e.g. `ChatAttachmentService` and `ChatLinkPreviewService`)
 * while isolating mock storage instances across unit tests.
 *
 * Least recently used entry is first; a cache hit moves its entry to the end.
 */
const caches = new WeakMap<IStorageProvider, Map<string, CachedSignedUrl>>();

function cacheFor(storage: IStorageProvider): Map<string, CachedSignedUrl> {
  let cache = caches.get(storage);
  if (!cache) {
    cache = new Map();
    caches.set(storage, cache);
  }
  return cache;
}

function cacheKey(
  bucket: string,
  storagePath: string,
  ttlSeconds: number,
  forceDownload: boolean,
): string {
  return `${bucket}\0${storagePath}\0${ttlSeconds}\0${forceDownload ? '1' : '0'}`;
}

/** Drop the least recently used entries past the bound. */
function trimCache(cache: Map<string, CachedSignedUrl>): void {
  while (cache.size > MAX_CACHED_URLS) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
}

/** A stored object's identity, as the signing map keys it. */
export function objectKey(object: StoredObject): string {
  return `${object.bucket} ${object.storage_path}`;
}

/**
 * Signed download URLs for stored objects, keyed by {@link objectKey}, with a
 * bounded in-memory LRU cache that reuses each URL for half its TTL (matching
 * `ProfilePhotoUrlService`).
 *
 * Batched per bucket (#1231): a signed URL is one provider round trip whether
 * it signs one path or many, and one bucket's failure must not take another's
 * objects down with it. When Storage throws during re-signing, a previously
 * cached entry with more than a quarter of its lifetime left is served as a
 * stale-while-valid fallback and logged; a path Storage omits from a successful
 * response is evicted from cache, logged, and omitted.
 */
export async function signDownloadUrls(
  storage: IStorageProvider,
  objects: readonly StoredObject[],
  ttlSeconds: number,
  logger: Logger,
  context: Record<string, unknown>,
  /** What the objects are, for the logs: "chat attachments" / "chat attachment". */
  label: { many: string; one: string },
  options: SignDownloadUrlsOptions,
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (objects.length === 0) return urls;

  const now = Date.now();
  const cache = cacheFor(storage);
  const { forceDownload } = options;

  const pathsByBucket = new Map<string, Set<string>>();
  for (const { bucket, storage_path } of objects) {
    const paths = pathsByBucket.get(bucket) ?? new Set<string>();
    paths.add(storage_path);
    pathsByBucket.set(bucket, paths);
  }

  let didWriteCache = false;
  await Promise.all(
    [...pathsByBucket].map(async ([bucket, pathSet]) => {
      const toSign: string[] = [];
      for (const storagePath of pathSet) {
        const key = cacheKey(bucket, storagePath, ttlSeconds, forceDownload);
        const cached = cache.get(key);
        if (cached && now < cached.reuseUntil) {
          // Resolved into the per-call map before any trimming can happen.
          urls.set(
            objectKey({ bucket, storage_path: storagePath }),
            cached.url,
          );
          cache.delete(key);
          cache.set(key, cached);
        } else {
          toSign.push(storagePath);
        }
      }

      if (toSign.length === 0) return;

      let signed: Record<string, string> | null = null;
      try {
        signed = forceDownload
          ? await storage.getSignedDownloadUrls(
              bucket,
              toSign,
              ttlSeconds,
              true,
            )
          : await storage.getSignedDownloadUrls(bucket, toSign, ttlSeconds);
      } catch (error) {
        logThrowable(
          logger,
          'warn',
          `Could not sign a batch of ${label.many} ${JSON.stringify({ ...context, bucket })}; omitting them`,
          error,
        );
      }

      const ttlMs = ttlSeconds * 1000;
      const reuseUntil = now + ttlMs / 2;
      const staleUntil = now + ttlMs * (1 - STALE_MIN_REMAINING_FRACTION);
      let staleServedCount = 0;

      for (const storagePath of toSign) {
        const key = cacheKey(bucket, storagePath, ttlSeconds, forceDownload);
        const url = signed?.[storagePath];
        if (url) {
          urls.set(objectKey({ bucket, storage_path: storagePath }), url);
          cache.delete(key);
          cache.set(key, { url, reuseUntil, staleUntil });
          didWriteCache = true;
        } else if (signed === null) {
          // Only serve a stale URL when Storage threw, and only while more than
          // a quarter of its lifetime remains.
          const stale = cache.get(key);
          if (stale && now < stale.staleUntil) {
            urls.set(
              objectKey({ bucket, storage_path: storagePath }),
              stale.url,
            );
            staleServedCount += 1;
          } else if (stale) {
            cache.delete(key);
          }
        } else {
          // Storage answered without this path (e.g. object deleted): never
          // serve a stale cached URL; drop it, log, and omit.
          cache.delete(key);
          logger.warn(`Could not sign a ${label.one}; omitting it`, {
            ...context,
            storagePath,
          });
        }
      }

      if (staleServedCount > 0) {
        logger.warn(
          `Serving stale cached signed URLs for ${label.many} after Storage error`,
          { ...context, bucket, count: staleServedCount },
        );
      }
    }),
  );

  if (didWriteCache) {
    trimCache(cache);
  }

  return urls;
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
export function signForcedDownloads(
  storage: IStorageProvider,
  objects: readonly StoredObject[],
  ttlSeconds: number,
  logger: Logger,
  context: Record<string, unknown>,
  /** What the objects are, for the logs: "chat attachments" / "chat attachment". */
  label: { many: string; one: string },
): Promise<Map<string, string>> {
  return signDownloadUrls(
    storage,
    objects,
    ttlSeconds,
    logger,
    context,
    label,
    {
      forceDownload: true,
    },
  );
}
