import { BadRequestException } from '@nestjs/common';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { claimUploadedPathUnder } from './chapter-upload';
import {
  stripUploadedPhotoMetadata,
  stripUploadedPhotosMetadata,
} from './uploaded-photo-metadata';

// A JPEG as a phone library hands it over: SOI, an EXIF block naming the
// device and a GPS latitude, a quantization table, one scan, the end marker.
const exif = Uint8Array.from([
  ...Array.from('Exif\0\0MM', (c) => c.charCodeAt(0)),
  0x00,
  0x2a,
  0x00,
  0x00,
  0x00,
  0x08,
  0x00,
  0x01,
  // GPSInfo pointer.
  0x88,
  0x25,
  0x00,
  0x04,
  0x00,
  0x00,
  0x00,
  0x01,
  0x00,
  0x00,
  0x00,
  0x1a,
  0x00,
  0x00,
  0x00,
  0x00,
  ...Array.from('GPS 40N PHONECO', (c) => c.charCodeAt(0)),
]);
const head = [0xff, 0xd8];
const app1 = [0xff, 0xe1, 0x00, exif.length + 2, ...exif];
const image = [
  0xff, 0xdb, 0x00, 0x04, 0x00, 0x01, 0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0x12,
  0x34, 0xff, 0xd9,
];
const geotagged = Uint8Array.from([...head, ...app1, ...image]);
const clean = Uint8Array.from([...head, ...image]);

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
});

describe('claimUploadedPathUnder', () => {
  const messages = {
    outsidePrefix: 'not yours',
    missing: 'not uploaded',
    field: 'storage_path',
  };

  it('checks the path, then strips the photo before the write persists it', async () => {
    const storage = storageHolding({
      'chapters/c1/tasks/u1/x/p.jpg': geotagged,
    });

    await claimUploadedPathUnder(
      asProvider(storage),
      'tasks',
      'chapters/c1/tasks/u1/',
      'chapters/c1/tasks/u1/x/p.jpg',
      messages,
    );

    expect(storage.uploadFile).toHaveBeenCalledWith(
      'tasks',
      'chapters/c1/tasks/u1/x/p.jpg',
      clean,
      'image/jpeg',
    );
  });

  it('reads nothing for a path it refuses', async () => {
    const storage = storageHolding({});

    await expect(
      claimUploadedPathUnder(
        asProvider(storage),
        'tasks',
        'chapters/c1/tasks/u1/',
        'chapters/c1/tasks/u1/x/p.jpg',
        messages,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(storage.downloadFile).not.toHaveBeenCalled();
  });
});
