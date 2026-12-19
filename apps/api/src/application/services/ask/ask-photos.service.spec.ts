import {
  ASK_ATTACH_COPY,
  ASK_PHOTO_MAX_BYTES,
  ASK_PHOTOS_MAX,
} from '@repo/validation';
import { InvalidInputError } from '#domain/errors/domain-error';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import type { IAskHistoryRepository } from '#domain/repositories/ask-history.repository.interface';
import { ASK_PHOTOS_BUCKET, AskPhotosService } from './ask-photos.service';

const OWNER = { chapterId: 'chapter-a', userId: 'user-1' };
const MINE = 'chapter-a/user-1/photo-1.jpg';
const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const NOW = new Date('2026-12-19T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

function build(files: Record<string, Uint8Array> = {}) {
  const storage = {
    getSignedUploadUrl: jest.fn(
      async (_bucket: string, path: string) => `https://upload.test/${path}`,
    ),
    downloadFile: jest.fn(
      async (_bucket: string, path: string) => files[path] ?? null,
    ),
    getSignedDownloadUrls: jest.fn(),
    deleteFiles: jest.fn(async () => undefined),
    listFolders: jest.fn(
      async (_bucket: string, _prefix: string): Promise<string[]> => [],
    ),
    listObjects: jest.fn(
      async (): Promise<{ path: string; createdAt: Date | null }[]> => [],
    ),
  };
  const store = {
    keepPhotos: jest.fn(async () => undefined),
    photoPathsOf: jest.fn(async (): Promise<string[]> => []),
    photoPathsStillKept: jest.fn(async (): Promise<string[]> => []),
  };
  const service = new AskPhotosService(
    storage as unknown as IStorageProvider,
    store as unknown as IAskHistoryRepository,
  );
  return { service, storage, store };
}

const refused = new InvalidInputError(ASK_ATTACH_COPY.photoFailed);

describe('AskPhotosService (#8327)', () => {
  describe('an upload link', () => {
    it('puts the photo in the member’s own folder, under a fresh name with its type’s extension', async () => {
      const { service, storage } = build();
      const link = await service.uploadUrl(OWNER, 'image/png', 1000);
      expect(link.storage_path).toMatch(
        /^chapter-a\/user-1\/[0-9a-f-]{36}\.png$/,
      );
      expect(storage.getSignedUploadUrl).toHaveBeenCalledWith(
        ASK_PHOTOS_BUCKET,
        link.storage_path,
        'image/png',
      );
      expect(link.upload_url).toBe(`https://upload.test/${link.storage_path}`);
    });

    it('refuses a photo over the bucket’s cap before any upload', async () => {
      const { service, storage } = build();
      await expect(
        service.uploadUrl(OWNER, 'image/jpeg', ASK_PHOTO_MAX_BYTES + 1),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(storage.getSignedUploadUrl).not.toHaveBeenCalled();
    });
  });

  describe('reading photos for a question', () => {
    it('reads the member’s photos as images, by what their bytes are', async () => {
      const second = 'chapter-a/user-1/photo-2.png';
      const { service } = build({ [MINE]: JPEG, [second]: PNG });
      const images = await service.load(OWNER, [MINE, second]);
      expect(images).toEqual([
        {
          mediaType: 'image/jpeg',
          data: Buffer.from(JPEG).toString('base64'),
        },
        { mediaType: 'image/png', data: Buffer.from(PNG).toString('base64') },
      ]);
    });

    it('never reads another member’s photo, even in the same chapter', async () => {
      const theirs = 'chapter-a/user-2/photo-1.jpg';
      const { service, storage } = build({ [theirs]: JPEG });
      await expect(service.load(OWNER, [theirs])).rejects.toEqual(refused);
      // A look-alike folder name is not the member's folder either.
      await expect(
        service.load(OWNER, ['chapter-a/user-10/photo-1.jpg']),
      ).rejects.toEqual(refused);
      expect(storage.downloadFile).not.toHaveBeenCalled();
    });

    it('refuses a photo that never arrived, or isn’t an image', async () => {
      const text = 'chapter-a/user-1/notes.jpg';
      const { service } = build({ [text]: new TextEncoder().encode('hi') });
      await expect(service.load(OWNER, [MINE])).rejects.toEqual(refused);
      await expect(service.load(OWNER, [text])).rejects.toEqual(refused);
    });

    it('refuses more photos than a question takes', async () => {
      const { service, storage } = build();
      const many = Array.from(
        { length: ASK_PHOTOS_MAX + 1 },
        (_, index) => `chapter-a/user-1/photo-${index}.jpg`,
      );
      await expect(service.load(OWNER, many)).rejects.toEqual(refused);
      expect(storage.downloadFile).not.toHaveBeenCalled();
    });
  });

  describe('the sweep', () => {
    it('deletes a day-old photo no chat keeps, and leaves kept, new and undated ones', async () => {
      const { service, storage, store } = build();
      const old = 'chapter-a/user-1/old.jpg';
      const kept = 'chapter-a/user-1/kept.jpg';
      const fresh = 'chapter-a/user-1/fresh.jpg';
      const undated = 'chapter-a/user-1/undated.jpg';
      storage.listFolders.mockImplementation(
        async (_bucket: string, prefix: string) =>
          prefix === '' ? ['chapter-a'] : ['user-1'],
      );
      storage.listObjects.mockResolvedValue([
        { path: old, createdAt: new Date(NOW.getTime() - 25 * HOUR) },
        { path: kept, createdAt: new Date(NOW.getTime() - 48 * HOUR) },
        { path: fresh, createdAt: new Date(NOW.getTime() - HOUR) },
        { path: undated, createdAt: null },
      ]);
      store.photoPathsStillKept.mockResolvedValue([kept]);

      await expect(service.sweep(NOW)).resolves.toBe(1);
      expect(store.photoPathsStillKept).toHaveBeenCalledWith([old, kept]);
      expect(storage.deleteFiles).toHaveBeenCalledWith(ASK_PHOTOS_BUCKET, [
        old,
      ]);
    });
  });

  it('keeps the chat’s delete even when its photos can’t be deleted: the sweep has them', async () => {
    const { service, storage, store } = build();
    store.photoPathsOf.mockResolvedValue([MINE]);
    storage.deleteFiles.mockRejectedValueOnce(new Error('storage down'));
    const remove = jest.fn(async () => 'gone');
    await expect(
      service.removing({ userId: OWNER.userId }, remove),
    ).resolves.toBe('gone');
    expect(remove).toHaveBeenCalled();
  });
});
