import type { Logger } from '@nestjs/common';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import {
  MAX_CACHED_URLS,
  objectKey,
  signDownloadUrls,
  signForcedDownloads,
  type StoredObject,
} from './signed-objects';

describe('signed-objects LRU cache', () => {
  let storage: jest.Mocked<Pick<IStorageProvider, 'getSignedDownloadUrls'>>;
  let logger: jest.Mocked<Pick<Logger, 'warn'>>;
  let callCounter = 0;

  const obj = (storage_path: string, bucket = 'chat'): StoredObject => ({
    bucket,
    storage_path,
  });

  const label = { many: 'chat attachments', one: 'chat attachment' };

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-11T12:00:00Z') });
    callCounter = 0;
    storage = {
      getSignedDownloadUrls: jest.fn(
        async (
          bucket: string,
          paths: string[],
          ttlSeconds?: number,
          forceDownload?: boolean,
        ) => {
          callCounter += 1;
          const seq = callCounter;
          return Object.fromEntries(
            paths.map((path) => [
              path,
              `signed:${bucket}/${path}?ttl=${ttlSeconds ?? ''}&dl=${forceDownload ? '1' : '0'}&seq=${seq}`,
            ]),
          );
        },
      ),
    };
    logger = {
      warn: jest.fn(),
    };
  });

  afterEach(() => jest.useRealTimers());

  it('reuses signed URLs for half their TTL, then re-signs after 30 minutes', async () => {
    const target = obj('chapters/ch-1/chat/c1/m1/photo.png');

    const first = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );

    jest.advanceTimersByTime(29 * 60_000 + 59_000);
    const second = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );

    expect(second.get(objectKey(target))).toBe(first.get(objectKey(target)));
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);

    // At exactly 30 minutes (reuseUntil), the entry is no longer reused.
    jest.advanceTimersByTime(1_000);
    const third = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );

    expect(third.get(objectKey(target))).not.toBe(first.get(objectKey(target)));
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(2);
  });

  it('serves a stale URL when re-signing throws while at least 60s remain, then stops past the cutoff', async () => {
    const target = obj('chapters/ch-1/chat/c1/m1/photo.png');

    const first = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    const originalUrl = first.get(objectKey(target));
    expect(originalUrl).toBeDefined();

    storage.getSignedDownloadUrls.mockRejectedValue(new Error('storage down'));

    // 58m59s elapsed -> 61s left -> still served from stale fallback.
    jest.advanceTimersByTime(58 * 60_000 + 59_000);
    const stillValid = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    expect(stillValid.get(objectKey(target))).toBe(originalUrl);

    // 59m00s elapsed -> 60s left -> cutoff reached (`now < expiresAt - 60_000` is false).
    jest.advanceTimersByTime(1_000);
    const pastCutoff = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    expect(pastCutoff.has(objectKey(target))).toBe(false);
  });

  it('serves a stale URL when Storage omits a path during re-signing, and logs once past cutoff', async () => {
    const target = obj('chapters/ch-1/chat/c1/m1/photo.png');

    const first = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    const originalUrl = first.get(objectKey(target));

    storage.getSignedDownloadUrls.mockResolvedValue({});

    // 40m elapsed -> 20m left -> stale URL served without per-object warn.
    jest.advanceTimersByTime(40 * 60_000);
    const fallback = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    expect(fallback.get(objectKey(target))).toBe(originalUrl);
    expect(logger.warn).not.toHaveBeenCalled();

    // 60m elapsed -> expired -> omitted and logged.
    jest.advanceTimersByTime(20 * 60_000);
    const expired = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    expect(expired.has(objectKey(target))).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      'Could not sign a chat attachment; omitting it',
      expect.objectContaining({
        channelId: 'c1',
        storagePath: target.storage_path,
      }),
    );
  });

  it('evicts the least recently used entry past MAX_CACHED_URLS while refreshing hits', async () => {
    const objects = Array.from({ length: MAX_CACHED_URLS }, (_, i) =>
      obj(`chapters/ch-1/chat/c1/m-${i}/file.png`),
    );

    await signForcedDownloads(
      storage as unknown as IStorageProvider,
      objects,
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    storage.getSignedDownloadUrls.mockClear();

    // Touch entry 0 (making entry 1 the least recently used) and add a new entry
    // that pushes the cache past MAX_CACHED_URLS.
    const newest = obj('chapters/ch-1/chat/c1/m-new/file.png');
    const mixed = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [objects[0], newest],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );

    expect(mixed.get(objectKey(objects[0]))).toBeDefined();
    expect(mixed.get(objectKey(newest))).toBeDefined();
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledWith(
      'chat',
      [newest.storage_path],
      3600,
      true,
    );

    // Entry 0 survived eviction because it was refreshed.
    storage.getSignedDownloadUrls.mockClear();
    const hitZero = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [objects[0]],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    expect(hitZero.get(objectKey(objects[0]))).toBe(
      mixed.get(objectKey(objects[0])),
    );
    expect(storage.getSignedDownloadUrls).not.toHaveBeenCalled();

    // Entry 1 was the oldest and was evicted, so it must be re-signed.
    await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [objects[1]],
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledWith(
      'chat',
      [objects[1].storage_path],
      3600,
      true,
    );
  });

  it('returns every signed URL for a single batch larger than MAX_CACHED_URLS', async () => {
    const objects = Array.from({ length: MAX_CACHED_URLS + 5 }, (_, i) =>
      obj(`chapters/ch-1/chat/c1/batch-${i}/file.png`),
    );

    const urls = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      objects,
      3600,
      logger as unknown as Logger,
      { channelId: 'c1' },
      label,
    );

    expect(urls.size).toBe(MAX_CACHED_URLS + 5);
    for (const item of objects) {
      expect(urls.get(objectKey(item))).toMatch(/^signed:/);
    }
  });

  it('separates cache entries by forceDownload, ttlSeconds, bucket, and downloadAs', async () => {
    const path = 'chapters/ch-1/chat-archive/imports/imp-1/media/item.png';
    const archiveObj = obj(path, 'chat-archive');

    const forced = await signDownloadUrls(
      storage as unknown as IStorageProvider,
      [archiveObj],
      3600,
      logger as unknown as Logger,
      {},
      label,
      { forceDownload: true },
    );
    const inline = await signDownloadUrls(
      storage as unknown as IStorageProvider,
      [archiveObj],
      3600,
      logger as unknown as Logger,
      {},
      label,
      { forceDownload: false },
    );
    const shortTtl = await signDownloadUrls(
      storage as unknown as IStorageProvider,
      [archiveObj],
      600,
      logger as unknown as Logger,
      {},
      label,
      { forceDownload: true },
    );
    const customName = await signDownloadUrls(
      storage as unknown as IStorageProvider,
      [archiveObj],
      3600,
      logger as unknown as Logger,
      {},
      label,
      { forceDownload: true, downloadAs: 'custom.png' },
    );
    const otherBucket = await signDownloadUrls(
      storage as unknown as IStorageProvider,
      [obj(path, 'chat')],
      3600,
      logger as unknown as Logger,
      {},
      label,
      { forceDownload: true },
    );

    expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(5);
    expect(forced.get(objectKey(archiveObj))).toContain('dl=1');
    expect(inline.get(objectKey(archiveObj))).toContain('dl=0');
    expect(shortTtl.get(objectKey(archiveObj))).toContain('ttl=600');
    expect(customName.get(objectKey(archiveObj))).not.toBe(
      forced.get(objectKey(archiveObj)),
    );
    expect(otherBucket.get(objectKey(obj(path, 'chat')))).toContain(
      'signed:chat/',
    );
  });

  it('isolates caches per IStorageProvider instance via WeakMap', async () => {
    const target = obj('chapters/ch-1/chat/c1/m1/photo.png');
    const otherStorage: jest.Mocked<
      Pick<IStorageProvider, 'getSignedDownloadUrls'>
    > = {
      getSignedDownloadUrls: jest.fn(async (_bucket, paths) =>
        Object.fromEntries(paths.map((p) => [p, `other:${p}`])),
      ),
    };

    const a = await signForcedDownloads(
      storage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      {},
      label,
    );
    const b = await signForcedDownloads(
      otherStorage as unknown as IStorageProvider,
      [target],
      3600,
      logger as unknown as Logger,
      {},
      label,
    );

    expect(a.get(objectKey(target))).toMatch(/^signed:/);
    expect(b.get(objectKey(target))).toBe(`other:${target.storage_path}`);
    expect(storage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);
    expect(otherStorage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);
  });
});
