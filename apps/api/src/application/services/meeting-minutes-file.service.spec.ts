import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { MeetingMinutesFile } from '#domain/entities/meeting.entity';
import type { IMeetingMinutesFileRepository } from '#domain/repositories/meeting-minutes-file.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import type { MeetingService } from './meeting.service';
import { MeetingMinutesFileService } from './meeting-minutes-file.service';

const CHAPTER = 'chapter-1';
const MEETING = '11111111-1111-4111-8111-111111111111';
const UPLOAD = '22222222-2222-4222-8222-222222222222';
const PREFIX = `chapters/${CHAPTER}/minutes/${MEETING}`;
const PATH = `${PREFIX}/${UPLOAD}/Minutes Nov 30.pdf`;

const INPUT = {
  filename: 'Minutes Nov 30.pdf',
  content_type: 'application/pdf',
  size_bytes: 1000,
};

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
 * minutes, `editors` may edit them (and so read them).
 */
function setup(opts: {
  readers?: string[];
  editors?: string[];
  stored?: MeetingMinutesFile | null;
  folders?: string[];
}) {
  const readers = new Set([...(opts.readers ?? []), ...(opts.editors ?? [])]);
  const editors = new Set(opts.editors ?? []);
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
        return Promise.reject(new ForbiddenException('not yours'));
      }
      return Promise.reject(new NotFoundException('Minutes not found'));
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
  const memberRepo = {
    findChapterMemberIdentities: jest.fn(() =>
      Promise.resolve([{ user_id: 'secretary', display_name: 'Eli Sorensen' }]),
    ),
  } as unknown as IMemberRepository;
  const storage = {
    getSignedUploadUrl: jest.fn(() => Promise.resolve('https://upload')),
    getSignedInlineAndAttachmentUrls: jest.fn(() =>
      Promise.resolve({ inline: 'https://inline', attachment: 'https://save' }),
    ),
    listFiles: jest.fn((_bucket: string, folder: string) =>
      Promise.resolve(
        folder === `${PREFIX}/${UPLOAD}` ? [PATH] : [`${folder}/old.pdf`],
      ),
    ),
    listFolders: jest.fn(() => Promise.resolve(opts.folders ?? [UPLOAD])),
    deleteFiles: jest.fn(() => Promise.resolve()),
  } as unknown as jest.Mocked<IStorageProvider>;
  const service = new MeetingMinutesFileService(
    meetings as unknown as MeetingService,
    files,
    memberRepo,
    storage,
  );
  service.onModuleInit();
  return {
    service,
    files,
    storage,
    meetings,
    deleted: () => deletedListener!({ chapterId: CHAPTER, meetingId: MEETING }),
  };
}

describe('MeetingMinutesFileService', () => {
  describe('reading follows the minutes’ own rule', () => {
    it('gives a reader of the minutes the file and its links', async () => {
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
      });
    });

    it('gives a member who may not read the minutes the 404 a missing id does, and signs nothing', async () => {
      const { service, storage, files } = setup({
        readers: ['member'],
        stored: row(),
      });
      await expect(
        service.state(CHAPTER, MEETING, 'outsider'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(files.find).not.toHaveBeenCalled();
      expect(storage.getSignedInlineAndAttachmentUrls).not.toHaveBeenCalled();
    });

    it('says an editor may change it', async () => {
      const { service } = setup({ editors: ['secretary'], stored: null });
      await expect(
        service.state(CHAPTER, MEETING, 'secretary'),
      ).resolves.toEqual({ file: null, can_manage: true });
    });

    it('names a deleted uploader Deleted User', async () => {
      const { service } = setup({
        readers: ['member'],
        stored: row({ uploaded_by: null }),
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
      ).rejects.toBeInstanceOf(ForbiddenException);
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

    it('signs an upload under the meeting’s own folder', async () => {
      const { service, storage } = setup({ editors: ['secretary'] });
      const result = await service.requestUpload(
        CHAPTER,
        MEETING,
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

    it('confirms an upload, replaces the earlier file and deletes its object', async () => {
      const OLD = '33333333-3333-4333-8333-333333333333';
      const { service, files, storage } = setup({
        editors: ['secretary'],
        stored: row({
          upload_id: OLD,
          storage_path: `${PREFIX}/${OLD}/old.pdf`,
        }),
        folders: [OLD, UPLOAD],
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
      expect(storage.deleteFiles).toHaveBeenCalledWith('documents', [
        `${PREFIX}/${OLD}/old.pdf`,
      ]);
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
    it('lets an editor remove it, object and all', async () => {
      const { service, files, storage } = setup({
        editors: ['president'],
        stored: row(),
      });
      await service.remove(CHAPTER, MEETING, 'president');
      expect(files.remove).toHaveBeenCalledWith(CHAPTER, MEETING);
      expect(storage.deleteFiles).toHaveBeenCalledWith('documents', [PATH]);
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
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(files.remove).not.toHaveBeenCalled();
    });

    it('gives an uploader the minutes no longer show to the 404', async () => {
      const { service, files } = setup({ readers: [], stored: row() });
      await expect(
        service.remove(CHAPTER, MEETING, 'secretary'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(files.remove).not.toHaveBeenCalled();
    });
  });

  it('deletes the stored file when its minutes are deleted', async () => {
    const { deleted, storage } = setup({ stored: row() });
    await deleted();
    expect(storage.deleteFiles).toHaveBeenCalledWith('documents', [PATH]);
  });
});
