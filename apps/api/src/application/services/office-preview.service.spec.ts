import { Logger } from '@nestjs/common';
import { OFFICE_CONVERTER_MAX_BYTES } from '#domain/adapters/office-converter.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import {
  OfficePreviewService,
  type StoredFile,
} from './office-preview.service';

const PDF = new Uint8Array([1]);

const file = (
  bucket: string,
  id: string,
  over: Partial<StoredFile> = {},
): StoredFile => ({
  bucket,
  storagePath: `chapters/ch-1/${id}/Notes.docx`,
  type: 'docx',
  label: id,
  stillThere: () => Promise.resolve(true),
  ...over,
});

// What one file goes through is in `document-preview.service.spec.ts`.
describe('OfficePreviewService', () => {
  let stored: Set<string>;
  let convert: jest.Mock;
  let statObject: jest.Mock;
  let downloadFile: jest.Mock;
  let service: OfficePreviewService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    stored = new Set();
    convert = jest.fn().mockResolvedValue(PDF);
    statObject = jest.fn().mockResolvedValue({ sizeBytes: 1 });
    downloadFile = jest.fn().mockResolvedValue(new Uint8Array([9]));
    service = new OfficePreviewService(
      {
        getSignedDownloadUrls: (bucket: string, [path]: string[]) =>
          Promise.resolve(
            stored.has(`${bucket}/${path}`)
              ? { [path]: `https://signed/${bucket}/${path}` }
              : {},
          ),
        statObject,
        downloadFile,
        uploadFile: (bucket: string, path: string) => {
          stored.add(`${bucket}/${path}`);
          return Promise.resolve();
        },
        deleteFile: jest.fn().mockResolvedValue(undefined),
      } as unknown as IStorageProvider,
      { convert },
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('converts two at a time across buckets, each copy beside its own file', async () => {
    const finish: ((pdf: Uint8Array) => void)[] = [];
    convert.mockImplementation(
      () => new Promise((resolve) => finish.push(resolve)),
    );
    const document = service.open(file('documents', 'a'));
    const draft = service.open(file('backwork', 'a'));
    const waiting = service.open(file('backwork', 'b'));
    await jest.advanceTimersByTimeAsync(0);
    expect(convert).toHaveBeenCalledTimes(2);

    finish[0](PDF);
    await jest.advanceTimersByTimeAsync(0);
    expect(convert).toHaveBeenCalledTimes(3);
    finish[1](PDF);
    finish[2](PDF);

    await expect(document).resolves.toEqual({
      state: 'ready',
      url: 'https://signed/documents/chapters/ch-1/a/preview/Notes.docx.pdf',
    });
    await expect(draft).resolves.toEqual({
      state: 'ready',
      url: 'https://signed/backwork/chapters/ch-1/a/preview/Notes.docx.pdf',
    });
    await expect(waiting).resolves.toMatchObject({ state: 'ready' });
  });

  it('has none for a file over what the converter takes, and never reads it', async () => {
    statObject.mockResolvedValue({
      sizeBytes: OFFICE_CONVERTER_MAX_BYTES + 1,
    });
    await expect(service.open(file('backwork', 'a'))).resolves.toEqual({
      state: 'none',
      url: null,
    });
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('has none for a file that isn’t Word, Excel or PowerPoint', async () => {
    await expect(
      service.open(file('backwork', 'a', { type: null })),
    ).resolves.toEqual({ state: 'none', url: null });
    expect(statObject).not.toHaveBeenCalled();
  });
});
