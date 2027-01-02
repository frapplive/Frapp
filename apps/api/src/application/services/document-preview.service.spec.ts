import { Logger } from '@nestjs/common';
import type { IOfficeConverter } from '#domain/adapters/office-converter.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { documentPreviewPath } from '#domain/constants/storage';
import type { ChapterDocument } from '#domain/entities/chapter-document.entity';
import type { IChapterDocumentRepository } from '#domain/repositories/chapter-document.repository.interface';
import { NotFoundError } from '#domain/errors/domain-error';
import type { ChapterDocumentService } from './chapter-document.service';
import { DocumentPreviewService } from './document-preview.service';
import { OfficePreviewService } from './office-preview.service';

const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF = new Uint8Array([1]);

const row = (id: string, over: Partial<ChapterDocument> = {}) =>
  ({
    id,
    chapter_id: 'ch-1',
    meeting_id: null,
    storage_path: `chapters/ch-1/documents/${id}/Bylaws.docx`,
    content_type: DOCX,
    ...over,
  }) as ChapterDocument;

describe('DocumentPreviewService (#3889)', () => {
  let rows: Record<string, ChapterDocument>;
  let stored: Set<string>;
  let visibleDocument: jest.Mock;
  let storage: jest.Mocked<
    Pick<
      IStorageProvider,
      | 'getSignedDownloadUrls'
      | 'statObject'
      | 'downloadFile'
      | 'uploadFile'
      | 'deleteFile'
    >
  >;
  let convert: jest.Mock;
  let service: DocumentPreviewService;

  const build = (converter: IOfficeConverter | null) =>
    new DocumentPreviewService(
      { visibleDocument } as unknown as ChapterDocumentService,
      {
        findById: (id: string) => Promise.resolve(rows[id] ?? null),
      } as unknown as IChapterDocumentRepository,
      new OfficePreviewService(
        storage as unknown as IStorageProvider,
        converter,
      ),
    );
  const open = (id = 'a') => service.open(id, 'ch-1', 'user-1');
  const copyOf = (id: string) => documentPreviewPath(rows[id].storage_path!);
  /** Lets everything already able to run do so. */
  const settle = () => jest.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    rows = { a: row('a'), b: row('b'), c: row('c') };
    stored = new Set();
    visibleDocument = jest.fn((id: string) => Promise.resolve(rows[id]));
    storage = {
      getSignedDownloadUrls: jest.fn((_bucket, paths: string[]) =>
        Promise.resolve(
          Object.fromEntries(
            paths
              .filter((path) => stored.has(path))
              .map((path) => [path, `https://signed/${path}`]),
          ),
        ),
      ),
      statObject: jest.fn().mockResolvedValue({ sizeBytes: 1 }),
      downloadFile: jest.fn().mockResolvedValue(new Uint8Array([9])),
      uploadFile: jest.fn().mockImplementation((_bucket, path: string) => {
        stored.add(path);
        return Promise.resolve();
      }),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    convert = jest.fn().mockResolvedValue(PDF);
    service = build({ convert });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('converts a file the first time it is opened, keeps the copy, and never converts it again', async () => {
    await expect(open()).resolves.toEqual({
      state: 'ready',
      url: `https://signed/${copyOf('a')}`,
    });
    expect(convert).toHaveBeenCalledWith(new Uint8Array([9]), 'docx');
    expect(storage.uploadFile).toHaveBeenCalledWith(
      'documents',
      'chapters/ch-1/documents/a/preview/Bylaws.docx.pdf',
      PDF,
      'application/pdf',
    );

    service = build({ convert });
    await expect(open()).resolves.toMatchObject({ state: 'ready' });
    expect(convert).toHaveBeenCalledTimes(1);
  });

  it('refuses, as opening it does, a file the member can’t see', async () => {
    visibleDocument.mockRejectedValue(new NotFoundError('Document not found'));
    await expect(open()).rejects.toThrow(NotFoundError);
    expect(storage.getSignedDownloadUrls).not.toHaveBeenCalled();
  });

  it('has none for a file Frapp already shows, for minutes, or with no converter set up', async () => {
    const none = { state: 'none', url: null };
    rows.a = row('a', { content_type: 'application/pdf' });
    await expect(open()).resolves.toEqual(none);
    rows.a = row('a', { meeting_id: 'm-1', storage_path: null });
    await expect(open()).resolves.toEqual(none);
    service = build(null);
    await expect(open('b')).resolves.toEqual(none);
    expect(storage.downloadFile).not.toHaveBeenCalled();

    stored.add(copyOf('b'));
    await expect(open('b')).resolves.toMatchObject({ state: 'ready' });
  });

  it('answers within a second while it converts, and everyone who opens it shares one conversion', async () => {
    let finish!: (pdf: Uint8Array) => void;
    convert.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const first = open();
    const second = open();
    await jest.advanceTimersByTimeAsync(1_000);
    await expect(first).resolves.toEqual({ state: 'converting', url: null });
    await expect(second).resolves.toEqual({ state: 'converting', url: null });

    const third = open();
    await settle();
    finish(PDF);
    await expect(third).resolves.toMatchObject({ state: 'ready' });
    expect(convert).toHaveBeenCalledTimes(1);
  });

  it('remembers a file that never converts', async () => {
    convert.mockResolvedValue(null);
    await expect(open()).resolves.toEqual({ state: 'none', url: null });
    await expect(open()).resolves.toEqual({ state: 'none', url: null });
    expect(convert).toHaveBeenCalledTimes(1);
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('tries a failure once more by itself, then says so once, and starts again when asked again', async () => {
    convert.mockRejectedValue(new Error('asleep'));
    await Promise.all([
      expect(open()).resolves.toMatchObject({ state: 'converting' }),
      jest.advanceTimersByTimeAsync(3_000),
    ]);
    expect(convert).toHaveBeenCalledTimes(2);
    await expect(open()).resolves.toEqual({ state: 'failed', url: null });

    convert.mockResolvedValue(PDF);
    await expect(open()).resolves.toMatchObject({ state: 'ready' });
  });

  it('starts again for someone who opens it long after it failed', async () => {
    convert.mockRejectedValue(new Error('asleep'));
    void open();
    await jest.advanceTimersByTimeAsync(60_000);
    convert.mockResolvedValue(PDF);
    await expect(open()).resolves.toMatchObject({ state: 'ready' });
  });

  it('converts two at a time, the rest in the order they were opened', async () => {
    const finish: ((pdf: Uint8Array) => void)[] = [];
    convert.mockImplementation(
      () => new Promise((resolve) => finish.push(resolve)),
    );
    const all = ['a', 'b', 'c'].map(open);
    await settle();
    expect(convert).toHaveBeenCalledTimes(2);
    finish[0](PDF);
    await settle();
    expect(convert).toHaveBeenCalledTimes(3);
    finish[1](PDF);
    finish[2](PDF);
    for (const opened of all) {
      await expect(opened).resolves.toMatchObject({ state: 'ready' });
    }
  });

  it('leaves no copy behind of a file deleted or replaced while it converted', async () => {
    const copy = copyOf('a');
    convert.mockImplementation(() => {
      rows.a = row('a', {
        storage_path: 'chapters/ch-1/documents/new/Bylaws.docx',
      });
      return Promise.resolve(PDF);
    });
    await expect(open()).resolves.toEqual({ state: 'none', url: null });
    expect(storage.deleteFile).toHaveBeenCalledWith('documents', copy);
  });

  it('leaves none behind when removing it fails the first time', async () => {
    const copy = copyOf('a');
    convert.mockImplementation(() => {
      delete rows.a;
      storage.downloadFile.mockResolvedValue(null);
      return Promise.resolve(PDF);
    });
    storage.deleteFile.mockRejectedValueOnce(new Error('busy'));
    void open();
    await jest.advanceTimersByTimeAsync(3_000);
    expect(storage.deleteFile.mock.calls).toEqual([
      ['documents', copy],
      ['documents', copy],
    ]);
  });
});
