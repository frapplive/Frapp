import type { MeetingMinutesFile } from '#domain/entities/meeting.entity';
import type { IMeetingMinutesFileRepository } from '#domain/repositories/meeting-minutes-file.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type {
  IStorageProvider,
  StorageObject,
} from '#domain/adapters/storage.interface';
import {
  CLEAN_PHOTO,
  downloadsGeotaggedPhoto,
} from '#test/helpers/geotagged-photo.fixture';
import type { MeetingService } from './meeting.service';
import {
  ABANDONED_MINUTES_UPLOAD_MS,
  MeetingMinutesFileService,
} from './meeting-minutes-file.service';
import { NotAllowedError, NotFoundError } from '#domain/errors/domain-error';

const CHAPTER = 'chapter-1';
const MEETING = '11111111-1111-4111-8111-111111111111';
const UPLOAD = '22222222-2222-4222-8222-222222222222';
const OLD = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const PREFIX = `chapters/${CHAPTER}/minutes/${MEETING}`;
const PATH = `${PREFIX}/${UPLOAD}/Minutes Nov 30.pdf`;
const OLD_PATH = `${PREFIX}/${OLD}/old.pdf`;
const OTHER_PATH = `${PREFIX}/${OTHER}/theirs.pdf`;

const INPUT = {
  filename: 'Minutes Nov 30.pdf',
  content_type: 'application/pdf',
  size_bytes: 1000,
};

const JUST_NOW = () => new Date();
const LONG_AGO = () => new Date(Date.now() - ABANDONED_MINUTES_UPLOAD_MS - 1);

function row(overrides: Partial<MeetingMinutesFile> = {}): MeetingMinutesFile {
  return {
    meeting_id: MEETING,
    chapter_id: CHAPTER,
    upload_id: UPLOAD,
    storage_path: PATH,
    file_name: 'Minutes Nov 30.pdf',
    mime_type: 'application/pdf',
    size_bytes: 1000,
    uploaded_by: 'secretary',
    uploaded_at: '2026-11-30T05:00:00.000Z',
    ...overrides,
  };
}

/**
 * Who may do what, as `MeetingService` answers it: `readers` may read the
 * minutes, `editors` may edit them (and so read them). `objects` is what
 * storage holds under the meeting's folder, by upload id.
 */
function setup(opts: {
  readers?: string[];
  editors?: string[];
  stored?: MeetingMinutesFile | null;
  objects?: Record<string, StorageObject[]>;
}) {
  const readers = new Set([...(opts.readers ?? []), ...(opts.editors ?? [])]);
  const editors = new Set(opts.editors ?? []);
  const objects = opts.objects ?? {
    [UPLOAD]: [{ path: PATH, createdAt: JUST_NOW() }],
  };
  let deletedListener:
    | ((d: { chapterId: string; meetingId: string }) => Promise<void>)
    | undefined;
  const meetings = {
    canRead: jest.fn((_c: string, _m: string, userId: string) =>
      Promise.resolve(readers.has(userId)),
    ),
    editableBy: jest.fn((_c: string, _m: string, userId: string) => {
      if (editors.has(userId)) return Promise.resolve({ id: MEETING });
      if (readers.has(userId)) {
        return Promise.reject(new NotAllowedError('not yours'));
      }
      return Promise.reject(new NotFoundError('Minutes not found'));
    }),
    onMinutesDeleted: jest.fn((listener) => {
      deletedListener = listener;
    }),
  };
  let stored = opts.stored ?? null;
  const files: jest.Mocked<IMeetingMinutesFileRepository> = {
    find: jest.fn((_chapterId: string, _meetingId: string) =>
      Promise.resolve(stored),
    ),
    replace: jest.fn((data) => {
      const replaced = stored;
      stored = { ...data, uploaded_at: '2026-11-30T06:00:00.000Z' };
      return Promise.resolve({ saved: stored, replaced });
    }),
    remove: jest.fn((_chapterId: string, _meetingId: string) => {
      const removed = stored;
      stored = null;
      return Promise.resolve(removed);
    }),
  };
  const userRepo = {
    findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
      Promise.resolve(
        ids.map((id) => ({
          id,
          display_name:
            id === 'secretary'
              ? 'Eli Sorensen'
              : id === 'gone'
                ? 'Deleted User'
                : '',
          avatar_url: null,
        })),
      ),
    ),
  } as unknown as IUserRepository;
  const storage = {
    getSignedUploadUrl: jest.fn(() => Promise.resolve('https://upload')),
    getSignedInlineAndAttachmentUrls: jest.fn(() =>
      Promise.resolve({ inline: 'https://inline', attachment: 'https://save' }),
    ),
    // `assertUploadedPathUnder`'s existence check.
    listFiles: jest.fn((_bucket: string, folder: string) =>
      Promise.resolve(
        (objects[folder.slice(PREFIX.length + 1)] ?? []).map((o) => o.path),
      ),
    ),
    listObjects: jest.fn((_bucket: string, folder: string) =>
      Promise.resolve(objects[folder.slice(PREFIX.length + 1)] ?? []),
    ),
    listFolders: jest.fn(() => Promise.resolve(Object.keys(objects))),
    deleteFile: jest.fn(() => Promise.resolve()),
    deleteFiles: jest.fn(() => Promise.resolve()),
    // A photo path reads back geotagged, for the #6470 strip.
    downloadFile: downloadsGeotaggedPhoto(),
    uploadFile: jest.fn(() => Promise.resolve()),
  } as unknown as jest.Mocked<IStorageProvider>;
  const service = new MeetingMinutesFileService(
    meetings as unknown as MeetingService,
    files,
    userRepo,
    storage,
  );
  service.onModuleInit();
  /** Every path any delete call took. */
  const deletedPaths = () => [
    ...storage.deleteFile.mock.calls.map(([, path]) => path),
    ...storage.deleteFiles.mock.calls.flatMap(([, paths]) => paths),
  ];
  return {
    service,
    files,
    storage,
    meetings,
    deletedPaths,
    deleted: () => deletedListener!({ chapterId: CHAPTER, meetingId: MEETING }),
  };
}

describe('MeetingMinutesFileService', () => {
  describe('reading follows the minutes’ own rule', () => {
    it('gives a reader of the minutes the file and its links, and no changes', async () => {
      const { service } = setup({ readers: ['member'], stored: row() });
      const state = await service.state(CHAPTER, MEETING, 'member');
      expect(state).toEqual({
        file: expect.objectContaining({
          file_name: 'Minutes Nov 30.pdf',
          uploaded_by_name: 'Eli Sorensen',
          url: 'https://inline',
          download_url: 'https://save',
        }),
        can_manage: false,
        can_remove: false,
      });
    });

    it('gives a member who may not read the minutes the 404 a missing id does, and signs nothing', async () => {
      const { service, storage, files } = setup({
        readers: ['member'],
        stored: row(),
      });
      await expect(
        service.state(CHAPTER, MEETING, 'outsider'),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(files.find).not.toHaveBeenCalled();
      expect(storage.getSignedInlineAndAttachmentUrls).not.toHaveBeenCalled();
    });

    it('says an editor may change it', async () => {
      const { service } = setup({ editors: ['secretary'], stored: null });
      await expect(
        service.state(CHAPTER, MEETING, 'secretary'),
      ).resolves.toEqual({ file: null, can_manage: true, can_remove: true });
    });

    it('says its uploader may remove it after losing edit rights, but not replace it', async () => {
      const { service } = setup({ readers: ['secretary'], stored: row() });
      const state = await service.state(CHAPTER, MEETING, 'secretary');
      expect(state.can_manage).toBe(false);
      expect(state.can_remove).toBe(true);
    });

    it('names an uploader who deleted their account by their tombstone, Deleted User', async () => {
      const { service } = setup({
        readers: ['member'],
        stored: row({ uploaded_by: 'gone' }),
      });
      const state = await service.state(CHAPTER, MEETING, 'member');
      expect(state.file?.uploaded_by_name).toBe('Deleted User');
    });
  });

  describe('uploading', () => {
    it('refuses a reader who may not edit the minutes', async () => {
      const { service, storage } = setup({ readers: ['member'] });
      await expect(
        service.requestUpload(CHAPTER, MEETING, 'member', INPUT),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(storage.getSignedUploadUrl).not.toHaveBeenCalled();
    });

    it('refuses a type Documents does not take', async () => {
      const { service } = setup({ editors: ['secretary'] });
      await expect(
        service.requestUpload(CHAPTER, MEETING, 'secretary', {
          filename: 'minutes.html',
          content_type: 'text/html',
          size_bytes: 10,
        }),
      ).rejects.toThrow('File extension is not allowed');
    });

    it('signs an upload under the meeting’s own folder, lowercased', async () => {
      const { service, storage } = setup({ editors: ['secretary'] });
      const result = await service.requestUpload(
        CHAPTER,
        MEETING.toUpperCase(),
        'secretary',
        INPUT,
      );
      expect(result.upload_url).toBe('https://upload');
      const [bucket, path] = storage.getSignedUploadUrl.mock.calls[0];
      expect(bucket).toBe('documents');
      expect(path).toBe(result.storage_path);
      expect(path).toMatch(
        new RegExp(`^${PREFIX}/[0-9a-f-]{36}/Minutes Nov 30\\.pdf$`),
      );
    });

    it('refuses to confirm for a reader who may not edit, even with a real path', async () => {
      const { service, files } = setup({ readers: ['member'] });
      await expect(
        service.uploaded(CHAPTER, MEETING, 'member', PATH, INPUT),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(files.replace).not.toHaveBeenCalled();
    });

    it('confirms an upload and deletes only the file it replaced', async () => {
      const { service, files, deletedPaths } = setup({
        editors: ['secretary'],
        stored: row({ upload_id: OLD, storage_path: OLD_PATH }),
        objects: {
          [OLD]: [{ path: OLD_PATH, createdAt: LONG_AGO() }],
          [UPLOAD]: [{ path: PATH, createdAt: JUST_NOW() }],
          // Another editor's upload, on its way up.
          [OTHER]: [{ path: OTHER_PATH, createdAt: JUST_NOW() }],
        },
      });
      const state = await service.uploaded(
        CHAPTER,
        MEETING,
        'secretary',
        PATH,
        INPUT,
      );
      expect(files.replace).toHaveBeenCalledWith(
        expect.objectContaining({
          upload_id: UPLOAD,
          storage_path: PATH,
          uploaded_by: 'secretary',
        }),
      );
      expect(state.file?.file_name).toBe('Minutes Nov 30.pdf');
      expect(deletedPaths()).toEqual([OLD_PATH]);
    });

    it('strips a photographed page’s location before the file is saved (#6470)', async () => {
      const photo = `${PREFIX}/${UPLOAD}/minutes.jpg`;
      const { service, files, storage } = setup({
        editors: ['secretary'],
        objects: { [UPLOAD]: [{ path: photo, createdAt: JUST_NOW() }] },
      });
      await service.uploaded(CHAPTER, MEETING, 'secretary', photo, {
        filename: 'minutes.jpg',
        content_type: 'image/jpeg',
        size_bytes: 1000,
      });
      expect(storage.uploadFile).toHaveBeenCalledWith(
        'documents',
        photo,
        CLEAN_PHOTO,
        'image/jpeg',
      );
      expect(storage.uploadFile.mock.invocationCallOrder[0]).toBeLessThan(
        files.replace.mock.invocationCallOrder[0],
      );
    });

    it('clears an upload nobody confirmed once it is long abandoned', async () => {
      const { service, deletedPaths } = setup({
        editors: ['secretary'],
        objects: {
          [UPLOAD]: [{ path: PATH, createdAt: JUST_NOW() }],
          [OTHER]: [{ path: OTHER_PATH, createdAt: LONG_AGO() }],
        },
      });
      await service.uploaded(CHAPTER, MEETING, 'secretary', PATH, INPUT);
      expect(deletedPaths()).toEqual([OTHER_PATH]);
    });

    it('never deletes the file a newer confirm saved over this one', async () => {
      // B's confirm lands between this confirm's save and its cleanup: the
      // row now names B's file, which must survive however old it is.
      const { service, files, deletedPaths } = setup({
        editors: ['secretary'],
        objects: {
          [UPLOAD]: [{ path: PATH, createdAt: JUST_NOW() }],
          [OTHER]: [{ path: OTHER_PATH, createdAt: LONG_AGO() }],
        },
      });
      files.find.mockResolvedValue(
        row({ upload_id: OTHER, storage_path: OTHER_PATH }),
      );
      await service.uploaded(CHAPTER, MEETING, 'secretary', PATH, INPUT);
      expect(deletedPaths()).not.toContain(OTHER_PATH);
      expect(deletedPaths()).not.toContain(PATH);
    });

    it('refuses to confirm an upload that is not in storage', async () => {
      const { service, files } = setup({ editors: ['secretary'] });
      await expect(
        service.uploaded(
          CHAPTER,
          MEETING,
          'secretary',
          `${PREFIX}/${UPLOAD}/other.pdf`,
          INPUT,
        ),
      ).rejects.toThrow('The file has not finished uploading');
      expect(files.replace).not.toHaveBeenCalled();
    });

    it.each([
      [
        'a Documents file',
        `chapters/${CHAPTER}/documents/${UPLOAD}/bylaws.pdf`,
      ],
      [
        'another meeting’s file',
        `chapters/${CHAPTER}/minutes/other/${UPLOAD}/a.pdf`,
      ],
      ['a nested path', `${PREFIX}/${UPLOAD}/x/a.pdf`],
      ['a path with no upload id', `${PREFIX}/not-an-id/a.pdf`],
      ['a traversal', `${PREFIX}/${UPLOAD}/..`],
    ])('refuses to claim %s', async (_label, path) => {
      const { service, files } = setup({ editors: ['secretary'] });
      await expect(
        service.uploaded(CHAPTER, MEETING, 'secretary', path, INPUT),
      ).rejects.toThrow('That upload is not for these minutes');
      expect(files.replace).not.toHaveBeenCalled();
    });
  });

  describe('removing', () => {
    it('lets an editor remove it, deleting only its file', async () => {
      const { service, files, deletedPaths } = setup({
        editors: ['president'],
        stored: row(),
        objects: {
          [UPLOAD]: [{ path: PATH, createdAt: JUST_NOW() }],
          [OTHER]: [{ path: OTHER_PATH, createdAt: JUST_NOW() }],
        },
      });
      await service.remove(CHAPTER, MEETING, 'president');
      expect(files.remove).toHaveBeenCalledWith(CHAPTER, MEETING);
      // Another editor's upload on its way up is left for its confirm.
      expect(deletedPaths()).toEqual([PATH]);
    });

    it('lets its uploader remove it after losing edit rights', async () => {
      const { service, files } = setup({
        readers: ['secretary'],
        stored: row(),
      });
      await service.remove(CHAPTER, MEETING, 'secretary');
      expect(files.remove).toHaveBeenCalled();
    });

    it('refuses another reader', async () => {
      const { service, files } = setup({ readers: ['member'], stored: row() });
      await expect(
        service.remove(CHAPTER, MEETING, 'member'),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(files.remove).not.toHaveBeenCalled();
    });

    it('gives an uploader the minutes no longer show to the 404', async () => {
      const { service, files } = setup({ readers: [], stored: row() });
      await expect(
        service.remove(CHAPTER, MEETING, 'secretary'),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(files.remove).not.toHaveBeenCalled();
    });
  });

  it('deletes everything under the meeting’s folder when its minutes are deleted', async () => {
    const { deleted, deletedPaths } = setup({
      stored: row(),
      objects: {
        [UPLOAD]: [{ path: PATH, createdAt: JUST_NOW() }],
        [OTHER]: [{ path: OTHER_PATH, createdAt: JUST_NOW() }],
      },
    });
    await deleted();
    expect(deletedPaths().sort()).toEqual([OTHER_PATH, PATH].sort());
  });

  it('says so when it couldn’t delete them, so the sweep comes back', async () => {
    const { deleted, storage } = setup({ stored: row() });
    storage.listFolders.mockRejectedValue(new Error('storage down'));
    await expect(deleted()).rejects.toThrow('storage down');
  });
});
