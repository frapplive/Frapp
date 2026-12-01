import type { IStorageProvider } from '#domain/adapters/storage.interface';
import {
  CLEAN_PHOTO,
  GEOTAGGED_PHOTO,
} from '#test/helpers/geotagged-photo.fixture';
import {
  stripUploadedPhotoMetadata,
  stripUploadedPhotosMetadata,
} from './uploaded-photo-metadata';

const geotagged = GEOTAGGED_PHOTO;
const clean = CLEAN_PHOTO;

function storageHolding(objects: Record<string, Uint8Array>) {
  return {
    listFiles: jest.fn(async (_bucket: string, folder: string) =>
      Object.keys(objects).filter((path) => path.startsWith(`${folder}/`)),
    ),
    downloadFile: jest.fn(
      async (_bucket: string, path: string) => objects[path] ?? null,
    ),
    uploadFile: jest.fn(
      async (
        _bucket: string,
        _path: string,
        _body: Uint8Array,
        _contentType: string,
      ) => undefined,
    ),
  };
}

const asProvider = (storage: ReturnType<typeof storageHolding>) =>
  storage as unknown as IStorageProvider;

describe('stripUploadedPhotoMetadata (#6470)', () => {
  it('stores the photo back without its location, under its own type', async () => {
    const storage = storageHolding({ 'c/chat/p.jpg': geotagged });

    await stripUploadedPhotoMetadata(
      asProvider(storage),
      'chat',
      'c/chat/p.jpg',
    );

    expect(storage.uploadFile).toHaveBeenCalledWith(
      'chat',
      'c/chat/p.jpg',
      clean,
      'image/jpeg',
    );
  });

  it('writes nothing when the photo carries no metadata', async () => {
    const storage = storageHolding({ 'c/chat/p.JPEG': clean });

    await stripUploadedPhotoMetadata(
      asProvider(storage),
      'chat',
      'c/chat/p.JPEG',
    );

    expect(storage.downloadFile).toHaveBeenCalled();
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('never reads a file whose name is not a photo', async () => {
    const storage = storageHolding({ 'c/docs/minutes.pdf': geotagged });

    await stripUploadedPhotoMetadata(
      asProvider(storage),
      'documents',
      'c/docs/minutes.pdf',
    );
    await stripUploadedPhotoMetadata(
      asProvider(storage),
      'chat',
      'c/chat/a.gif',
    );

    expect(storage.downloadFile).not.toHaveBeenCalled();
  });

  it('leaves a missing object or an unreadable file alone', async () => {
    const storage = storageHolding({
      'c/chat/broken.png': Uint8Array.from([0x89, 0x50, 0x4e, 0x47]),
    });

    await stripUploadedPhotoMetadata(
      asProvider(storage),
      'chat',
      'c/chat/gone.jpg',
    );
    await stripUploadedPhotoMetadata(
      asProvider(storage),
      'chat',
      'c/chat/broken.png',
    );

    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('does not fail the claim when Storage does', async () => {
    const storage = storageHolding({});
    storage.downloadFile.mockRejectedValue(new Error('storage down'));

    await expect(
      stripUploadedPhotoMetadata(asProvider(storage), 'chat', 'c/chat/p.jpg'),
    ).resolves.toBeUndefined();
  });

  it('strips every photo of a message', async () => {
    const storage = storageHolding({
      'c/chat/a.jpg': geotagged,
      'c/chat/b.webp': clean,
      'c/chat/c.jpg': geotagged,
    });

    await stripUploadedPhotosMetadata(asProvider(storage), 'chat', [
      'c/chat/a.jpg',
      'c/chat/b.webp',
      'c/chat/c.jpg',
    ]);

    expect(storage.uploadFile.mock.calls.map((call) => call[1])).toEqual([
      'c/chat/a.jpg',
      'c/chat/c.jpg',
    ]);
  });

  it('holds at most three photos in memory at once', async () => {
    const storage = storageHolding({});
    let inFlight = 0;
    let most = 0;
    storage.downloadFile.mockImplementation(async () => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      inFlight -= 1;
      return clean;
    });

    await stripUploadedPhotosMetadata(
      asProvider(storage),
      'photos',
      Array.from({ length: 20 }, (_, i) => `c/photos/${i}.jpg`),
    );

    expect(storage.downloadFile).toHaveBeenCalledTimes(20);
    expect(most).toBe(3);
  });
});
