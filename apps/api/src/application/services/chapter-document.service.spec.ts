import * as Sentry from '@sentry/nestjs';
import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { DOCUMENT_FOLDER_NAME_MAX, MAX_UPLOAD_BYTES } from '@repo/validation';
import { ChapterDocumentService } from './chapter-document.service';
import { safeObjectFilename } from '#domain/constants/storage';
import { CHAPTER_DOCUMENT_REPOSITORY } from '#domain/repositories/chapter-document.repository.interface';
import type { IChapterDocumentRepository } from '#domain/repositories/chapter-document.repository.interface';
import { CHAPTER_DOCUMENT_FOLDER_REPOSITORY } from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  CHAPTER_DOCUMENT_TYPE_REPOSITORY,
  type IChapterDocumentTypeRepository,
} from '#domain/repositories/chapter-document-type.repository.interface';
import { ChapterDocumentTypeService } from './chapter-document-type.service';
import type { IChapterDocumentFolderRepository } from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  CHAPTER_DOCUMENT_STAR_REPOSITORY,
  type IChapterDocumentStarRepository,
} from '#domain/repositories/chapter-document-star.repository.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import type {
  ChapterDocument,
  ChapterDocumentFolder,
} from '#domain/entities/chapter-document.entity';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { RbacService } from './rbac.service';
import { EventService } from './event.service';
import { DriveFollowingService } from './google-drive/drive-following.service';
import { MeetingService } from './meeting.service';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { ChannelAccessListService } from './channel-access-list.service';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import {
  CLEAN_PHOTO,
  downloadsGeotaggedPhoto,
} from '#test/helpers/geotagged-photo.fixture';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);

/** A folder's 404, missing or hidden alike, coded so the apps leave it out of Sentry (#7200). */
const FOLDER_NOT_FOUND = {
  status: 404,
  body: { code: 'document.folder_not_found', message: 'Folder not found' },
};

describe('ChapterDocumentService', () => {
  let service: ChapterDocumentService;
  let mockDocumentRepo: jest.Mocked<IChapterDocumentRepository>;
  let mockFolderRepo: jest.Mocked<IChapterDocumentFolderRepository>;
  let mockTypeRepo: jest.Mocked<IChapterDocumentTypeRepository>;
  let mockStarRepo: jest.Mocked<IChapterDocumentStarRepository>;
  let mockStorageProvider: jest.Mocked<IStorageProvider>;
  let mockRbac: {
    getChannelAccessHolder: jest.Mock;
    getRankContext: jest.Mock;
    getEffectivePermissions: jest.Mock;
  };
  let mockAccessLists: { normalize: jest.Mock; listOptions: jest.Mock };
  let mockMeetings: { readablePosted: jest.Mock };
  let mockEvents: {
    findById: jest.Mock;
    assertMayUpdate: jest.Mock;
    findVisibleByIds: jest.Mock;
    visibleToAll: jest.Mock;
    visibleToEach: jest.Mock;
  };
  let mockChapterRepo: { findById: jest.Mock };
  let mockDrive: { follows: jest.Mock; forMember: jest.Mock };

  /** What the caller holds for lists: nothing, unless a test says so. */
  const holder = (
    entries: string[] = [],
    wildcard = false,
  ): ChannelAccessHolder => ({
    entries: new Set(entries),
    wildcard,
    // Documents read no `members:view` off it; chat does (#5643).
    holdsMembersView: true,
  });

  const baseDocument = {
    id: 'doc-1',
    chapter_id: 'ch-1',
    title: 'Bylaws 2025',
    description: 'Chapter bylaws',
    folder: 'Governance',
    storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
    uploaded_by: 'user-1',
    created_at: '2026-01-01T00:00:00.000Z',
    content_type: 'application/pdf',
    byte_size: 1024,
    document_type: 'Bylaws',
    effective_date: '2026-01-01',
    pinned_at: null,
    drive_file_id: null,
    drive_modified_at: null,
    drive_url: null,
    drive_held_folder_id: null,
    drive_link_status: null,
    drive_synced_at: null,
    who_can_see: null,
    also_seen_by: null,
    meeting_id: null,
    event_id: null,
  } satisfies ChapterDocument;

  const baseFolder: ChapterDocumentFolder = {
    id: 'folder-1',
    chapter_id: 'ch-1',
    name: 'Governance',
    sort_order: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    pinned_at: null,
    who_can_see: null,
    can_edit: [],
    can_manage: [],
    drive_folder_id: null,
    drive_parent_id: null,
    minutes_series_key: null,
  };

  /** A folder as a route answers it to someone who manages documents. */
  const managed = (folder: ChapterDocumentFolder) => ({
    ...folder,
    my_level: 'manage',
    my_can_add: true,
  });

  /** What `getEffectivePermissions` answers for each kind of caller. */
  const UPLOADS = ['chapter_docs:upload', 'members:view'];
  const MANAGES = ['chapter_docs:manage', 'members:view'];

  beforeEach(async () => {
    mockDocumentRepo = {
      findById: jest.fn(),
      findByIds: jest.fn().mockResolvedValue([]),
      findByChapter: jest.fn(),
      findSummary: jest.fn(),
      findByStoragePath: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      findDriveCopies: jest.fn().mockResolvedValue([]),
      findDriveCopiesWithList: jest.fn().mockResolvedValue([]),
      findLinkedDriveFileIds: jest.fn().mockResolvedValue(new Set()),
      findByTitleWords: jest.fn(),
      findLastFolderOf: jest.fn(),
      findByDriveFileId: jest.fn().mockResolvedValue(null),
      updateDriveCopy: jest.fn(),
      setPinnedAt: jest.fn(),
      setWhoCanSee: jest.fn(),
      setAlsoSeenBy: jest.fn(),
      findMinutesLists: jest.fn().mockResolvedValue([]),
      findOpenPastFolder: jest.fn().mockResolvedValue([]),
      updateFiling: jest.fn(),
      replaceFile: jest.fn(),
      moveMany: jest.fn(),
      findInFolders: jest.fn().mockResolvedValue([]),
      findFilePage: jest.fn().mockResolvedValue([]),
      fileMinutes: jest.fn(),
      fileUnfiledMinutes: jest.fn(),
    };
    mockMeetings = { readablePosted: jest.fn().mockResolvedValue(new Map()) };
    // Sees no event and may change none, unless a test says otherwise.
    mockEvents = {
      findById: jest.fn().mockRejectedValue(new NotFoundError()),
      assertMayUpdate: jest.fn().mockRejectedValue(new NotAllowedError()),
      findVisibleByIds: jest.fn().mockResolvedValue([]),
      visibleToAll: jest.fn().mockResolvedValue(new Set()),
      visibleToEach: jest.fn().mockResolvedValue(new Map()),
    };

    mockRbac = {
      getChannelAccessHolder: jest.fn().mockResolvedValue(holder()),
      // The chapter's Actives role, for a folder's closed default (#7889).
      getRankContext: jest.fn().mockResolvedValue({
        reach: { rank: 1, wildcard: false },
        roles: [{ id: 'actives', tier_id: null, system_key: 'MEMBER' }],
        tiers: [],
        positions: new Map(),
      }),
      // A member who uploads and doesn't manage, unless a test says otherwise:
      // what the routes' `chapter_docs:upload` admitted before #6449.
      getEffectivePermissions: jest.fn().mockResolvedValue(UPLOADS),
    };
    mockAccessLists = {
      normalize: jest.fn(async (_chapterId, dto) => dto),
      listOptions: jest.fn().mockResolvedValue([]),
    };

    mockTypeRepo = {
      findByChapter: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
      findByName: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (row) => ({
        id: 'type-new',
        created_at: '2026-11-13T00:00:00.000Z',
        ...row,
      })),
      setSortOrder: jest.fn(),
      rename: jest.fn(),
      deleteWithDocuments: jest.fn(),
    };

    mockFolderRepo = {
      // Only what was asked for, so a test fails when `seen` asks for less
      // than it needs: a folder left out reads as open.
      findAmong: jest.fn(
        async (
          chapterId: string,
          names: readonly string[],
          ids: readonly string[],
        ) =>
          ((await mockFolderRepo.findByChapter(chapterId)) ?? []).filter(
            (folder) => names.includes(folder.name) || ids.includes(folder.id),
          ),
      ),
      findByChapter: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
      findByName: jest.fn().mockResolvedValue(null),
      findRestrictedLists: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue(baseFolder),
      update: jest.fn(),
      rename: jest.fn(),
      deleteMovingDocuments: jest.fn().mockResolvedValue(true),
      setPinnedAt: jest.fn(),
      setAccess: jest.fn(),
      createSyncedInside: jest.fn(),
      createInside: jest.fn(),
    };

    mockStarRepo = {
      findByUser: jest.fn().mockResolvedValue([]),
      add: jest.fn(),
      remove: jest.fn(),
    };

    mockStorageProvider = {
      getSignedUploadUrl: jest.fn(),
      getSignedDownloadUrl: jest.fn(),
      getSignedInlineAndAttachmentUrls: jest.fn(),
      getSignedDownloadUrls: jest.fn().mockResolvedValue({}),
      uploadFile: jest.fn(),
      downloadFile: jest.fn(),
      deleteFile: jest.fn(),
      listFiles: jest.fn(),
      listObjects: jest.fn().mockResolvedValue([]),
      statObject: jest.fn(),
      listFolders: jest.fn().mockResolvedValue([]),
      deleteFiles: jest.fn(),
    };

    mockDrive = {
      follows: jest.fn().mockResolvedValue(false),
      forMember: jest
        .fn()
        .mockResolvedValue({ drive_follows: false, link_google: false }),
    };

    // Every module on (`enabled_modules` unset), unless a test turns one off.
    mockChapterRepo = {
      findById: jest.fn().mockResolvedValue({ id: 'ch-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChapterDocumentService,
        {
          provide: CHAPTER_DOCUMENT_REPOSITORY,
          useValue: mockDocumentRepo,
        },
        {
          provide: CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
          useValue: mockFolderRepo,
        },
        { provide: CHAPTER_DOCUMENT_STAR_REPOSITORY, useValue: mockStarRepo },
        { provide: STORAGE_PROVIDER, useValue: mockStorageProvider },
        ChapterDocumentTypeService,
        { provide: CHAPTER_DOCUMENT_TYPE_REPOSITORY, useValue: mockTypeRepo },
        {
          provide: MEMBER_REPOSITORY,
          useValue: { findByUserAndChapter: jest.fn().mockResolvedValue(null) },
        },
        { provide: RbacService, useValue: mockRbac },
        { provide: ChannelAccessListService, useValue: mockAccessLists },
        { provide: MeetingService, useValue: mockMeetings },
        { provide: EventService, useValue: mockEvents },
        { provide: CHAPTER_REPOSITORY, useValue: mockChapterRepo },
        { provide: DriveFollowingService, useValue: mockDrive },
      ],
    }).compile();

    service = module.get(ChapterDocumentService);
  });

  describe('requestUploadUrl', () => {
    it('squashes storage-unsafe filename characters in the key (#2697)', async () => {
      const result = await service.requestUploadUrl(
        {
          chapterId: 'ch-1',
          filename: 'Résumé #3 50%.pdf',
          contentType: 'application/pdf',
        },
        'user-1',
      );

      expect(result.storagePath).toMatch(
        /^chapters\/ch-1\/documents\/[0-9a-f-]{36}\/R_sum_ _3 50_\.pdf$/,
      );
    });

    it('mints a key its own confirm accepts for a name ending in a space', async () => {
      // The extension check trims, so `bylaws.pdf ` mints; a key ending in a
      // space would then be refused at confirm, orphaning the uploaded bytes.
      const { storagePath } = await service.requestUploadUrl(
        {
          chapterId: 'ch-1',
          filename: 'bylaws.pdf ',
          contentType: 'application/pdf',
        },
        'user-1',
      );
      expect(storagePath).toMatch(/\/bylaws\.pdf$/);
      mockDocumentRepo.create.mockResolvedValue({
        ...baseDocument,
        storage_path: storagePath,
      });

      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Bylaws',
          storage_path: storagePath,
          uploaded_by: 'user-1',
        }),
      ).resolves.toMatchObject({ storage_path: storagePath });
    });

    it('strips directory components from the filename before building the key', async () => {
      const result = await service.requestUploadUrl(
        {
          chapterId: 'ch-1',
          filename: '../../x.pdf',
          contentType: 'application/pdf',
        },
        'user-1',
      );

      expect(result.storagePath).toMatch(
        /^chapters\/ch-1\/documents\/[0-9a-f-]{36}\/x\.pdf$/,
      );
    });

    it('should return signed URL and storage path', async () => {
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://storage.supabase.co/upload/signed',
      );

      const result = await service.requestUploadUrl(
        {
          chapterId: 'ch-1',
          filename: 'bylaws.pdf',
          contentType: 'application/pdf',
        },
        'user-1',
      );

      expect(result.signedUrl).toBe(
        'https://storage.supabase.co/upload/signed',
      );
      expect(result.storagePath).toContain('chapters/ch-1/documents/');
      expect(result.storagePath).toContain('bylaws.pdf');
      expect(result.documentId).toBeDefined();
    });

    it('should throw InvalidInputError if file extension is blocked', async () => {
      await expect(
        service.requestUploadUrl(
          {
            chapterId: 'ch-1',
            filename: 'script.sh',
            contentType: 'text/plain',
          },
          'user-1',
        ),
      ).rejects.toThrow(new InvalidInputError('File extension is not allowed'));
    });

    it('should throw InvalidInputError if content type is not allowed', async () => {
      await expect(
        service.requestUploadUrl(
          {
            chapterId: 'ch-1',
            filename: 'video.mp4',
            contentType: 'video/mp4',
          },
          'user-1',
        ),
      ).rejects.toThrow(new InvalidInputError('File extension is not allowed'));
    });

    it('accepts a declared size at exactly the upload ceiling', async () => {
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://storage.supabase.co/upload/signed',
      );

      const result = await service.requestUploadUrl(
        {
          chapterId: 'ch-1',
          filename: 'bylaws.pdf',
          contentType: 'application/pdf',
          sizeBytes: MAX_UPLOAD_BYTES,
        },
        'user-1',
      );

      expect(result.signedUrl).toBeDefined();
    });

    it('throws InvalidInputError for a declared size one byte over the upload ceiling', async () => {
      await expect(
        service.requestUploadUrl(
          {
            chapterId: 'ch-1',
            filename: 'bylaws.pdf',
            contentType: 'application/pdf',
            sizeBytes: MAX_UPLOAD_BYTES + 1,
          },
          'user-1',
        ),
      ).rejects.toThrow(InvalidInputError);
    });
  });

  describe('batches (folder import, #2242)', () => {
    it('mints one ticket per file, in order', async () => {
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://signed',
      );
      const tickets = await service.requestUploadUrls(
        'ch-1',
        [
          { filename: 'a.pdf', contentType: 'application/pdf' },
          {
            filename: 'b.docx',
            contentType:
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
        ],
        'user-1',
      );
      expect(tickets).toHaveLength(2);
      expect(tickets[0].storagePath).toMatch(/\/a\.pdf$/);
      expect(tickets[1].storagePath).toMatch(/\/b\.docx$/);
    });

    it('refuses the call when one file is not allowed, naming it', async () => {
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://signed',
      );
      await expect(
        service.requestUploadUrls(
          'ch-1',
          [
            { filename: 'a.pdf', contentType: 'application/pdf' },
            { filename: 'movie.mov', contentType: 'video/quicktime' },
          ],
          'user-1',
        ),
      ).rejects.toThrow(/File 2 \(movie\.mov\)/);
    });

    it('files each upload on its own and reports a refusal against it', async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);
      const results = await service.confirmUploads([
        {
          chapter_id: 'ch-1',
          title: 'Bylaws',
          storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
          uploaded_by: 'user-1',
        },
        {
          chapter_id: 'ch-1',
          title: 'Elsewhere',
          storage_path: 'chapters/ch-2/documents/doc-2/x.pdf',
          uploaded_by: 'user-1',
        },
      ]);
      expect(results[0]).toEqual({
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        document: baseDocument,
      });
      expect(results[1].document).toBeUndefined();
      expect(results[1].error).toEqual(expect.any(String));
      expect(mockDocumentRepo.create).toHaveBeenCalledTimes(1);
    });

    it('fails the whole call on a server error (the client retries with the same paths)', async () => {
      mockDocumentRepo.create.mockRejectedValue(new Error('db down'));
      await expect(
        service.confirmUploads([
          {
            chapter_id: 'ch-1',
            title: 'Bylaws',
            storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
            uploaded_by: 'user-1',
          },
        ]),
      ).rejects.toThrow('db down');
    });
  });

  describe('confirmUpload', () => {
    it("files a type in the chapter's own spelling (#3642)", async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);
      mockTypeRepo.findByName.mockResolvedValue({
        id: 'type-1',
        chapter_id: 'ch-1',
        name: 'Bylaws',
        sort_order: 1,
        created_at: '2026-11-13T00:00:00.000Z',
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
        document_type: '  bylaws ',
      });

      expect(mockTypeRepo.findByName).toHaveBeenCalledWith('ch-1', 'bylaws');
      expect(mockTypeRepo.create).not.toHaveBeenCalled();
      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ document_type: 'Bylaws' }),
      );
    });

    it("adds a type the chapter doesn't have to its list", async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);
      mockTypeRepo.create.mockResolvedValue({
        id: 'type-9',
        chapter_id: 'ch-1',
        name: 'Rush schedule',
        sort_order: 7,
        created_at: '2026-11-13T00:00:00.000Z',
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Rush 2026',
        storage_path: 'chapters/ch-1/documents/doc-1/rush.pdf',
        uploaded_by: 'user-1',
        document_type: 'Rush schedule',
      });

      expect(mockTypeRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        name: 'Rush schedule',
        sort_order: 0,
      });
      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ document_type: 'Rush schedule' }),
      );
    });

    it('files no type when none is given, without reading the list', async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
        document_type: '   ',
      });

      expect(mockTypeRepo.findByName).not.toHaveBeenCalled();
      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ document_type: null }),
      );
    });

    it('should create document with full metadata', async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      const result = await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        description: 'Chapter bylaws',
        folder: 'Governance',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
      });

      expect(result).toEqual(baseDocument);
      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          chapter_id: 'ch-1',
          title: 'Bylaws 2025',
          folder: 'Governance',
        }),
      );
    });

    it('returns the row a retried confirm already filed, unchanged, and files nothing', async () => {
      // A mobile retry after a lost response lands here (#3399).
      mockDocumentRepo.findByStoragePath.mockResolvedValue(baseDocument);

      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Bylaws 2025',
          folder: 'A folder nothing is filed into',
          storage_path: baseDocument.storage_path,
          uploaded_by: baseDocument.uploaded_by,
        }),
      ).resolves.toEqual(baseDocument);
      expect(mockDocumentRepo.findByStoragePath).toHaveBeenCalledWith(
        baseDocument.storage_path,
        'ch-1',
      );
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it("strips a photo's location before the row files it (#6470)", async () => {
      const photo = 'chapters/ch-1/documents/doc-9/party.jpg';
      mockStorageProvider.downloadFile = downloadsGeotaggedPhoto();
      mockDocumentRepo.create.mockResolvedValue({
        ...baseDocument,
        storage_path: photo,
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Party',
        storage_path: photo,
        uploaded_by: 'user-1',
        content_type: 'image/jpeg',
      });

      expect(mockStorageProvider.downloadFile).toHaveBeenCalledWith(
        'documents',
        photo,
      );
      expect(mockStorageProvider.uploadFile).toHaveBeenCalledWith(
        'documents',
        photo,
        CLEAN_PHOTO,
        'image/jpeg',
      );
      expect(
        mockStorageProvider.uploadFile.mock.invocationCallOrder[0],
      ).toBeLessThan(mockDocumentRepo.create.mock.invocationCallOrder[0]);
    });

    it('does not rewrite the object a retried confirm already filed (#6470)', async () => {
      const photo = 'chapters/ch-1/documents/doc-9/party.jpg';
      mockStorageProvider.downloadFile = downloadsGeotaggedPhoto();
      mockDocumentRepo.findByStoragePath.mockResolvedValue({
        ...baseDocument,
        storage_path: photo,
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Party',
        storage_path: photo,
        uploaded_by: 'user-1',
        content_type: 'image/jpeg',
      });

      expect(mockStorageProvider.uploadFile).not.toHaveBeenCalled();
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
    });

    it('refuses a path another member filed, registering no folder for it', async () => {
      mockDocumentRepo.findByStoragePath.mockResolvedValue(baseDocument);

      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Bylaws 2025',
          folder: 'Not mine',
          storage_path: baseDocument.storage_path,
          uploaded_by: 'user-2',
        }),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it('refuses another member who won a race past the read', async () => {
      // `create` hands back the row a concurrent confirm filed (its 23505).
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Bylaws 2025',
          storage_path: baseDocument.storage_path,
          uploaded_by: 'user-2',
        }),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it('should create document with minimal metadata (no folder)', async () => {
      mockDocumentRepo.create.mockResolvedValue({
        ...baseDocument,
        folder: null,
        description: null,
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Agenda',
        storage_path: 'chapters/ch-1/documents/doc-2/agenda.pdf',
        uploaded_by: 'user-1',
      });

      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          folder: null,
          description: null,
        }),
      );
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it('should persist content type, size, document type and effective date when provided', async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
        content_type: 'application/pdf',
        byte_size: 1024,
        document_type: 'Bylaws',
        effective_date: '2026-01-01',
      });

      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content_type: 'application/pdf',
          byte_size: 1024,
          document_type: 'Bylaws',
          effective_date: '2026-01-01',
        }),
      );
    });

    it('should default content type, size, document type and effective date to null when omitted', async () => {
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Agenda',
        storage_path: 'chapters/ch-1/documents/doc-2/agenda.pdf',
        uploaded_by: 'user-1',
      });

      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content_type: null,
          byte_size: null,
          document_type: null,
          effective_date: null,
        }),
      );
    });

    it('should reject a content type not on the document upload allowlist', async () => {
      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Bylaws 2025',
          storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
          uploaded_by: 'user-1',
          content_type: 'application/x-msdownload',
        }),
      ).rejects.toThrow(InvalidInputError);

      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
    });

    it('should register a folder that does not exist yet', async () => {
      mockFolderRepo.findByName.mockResolvedValue(null);
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        folder: 'Governance',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
      });

      // Closed to Actives, as every folder nobody picked a list for (#7889).
      expect(mockFolderRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        name: 'Governance',
        sort_order: 0,
        who_can_see: ['role:actives'],
      });
    });

    it('should reuse an existing folder rather than duplicating it', async () => {
      mockFolderRepo.findByName.mockResolvedValue(baseFolder);
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        folder: 'Governance',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
      });

      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it('should not fail the upload when a concurrent upload created the folder', async () => {
      // Both uploads read "absent" and both insert; one loses the unique
      // index. The folder exists either way, which is all ensureFolder
      // promised — the upload must not 500 over it.
      mockFolderRepo.findByName
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(baseFolder);
      mockFolderRepo.create.mockRejectedValue({ code: '23505' });
      mockDocumentRepo.create.mockResolvedValue(baseDocument);

      const result = await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Bylaws 2025',
        folder: 'Governance',
        storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
        uploaded_by: 'user-1',
      });

      expect(result).toEqual(baseDocument);
      expect(mockDocumentRepo.create).toHaveBeenCalled();
    });

    it('should still fail the upload if the folder genuinely cannot be read back', async () => {
      mockFolderRepo.findByName.mockResolvedValue(null);
      mockFolderRepo.create.mockRejectedValue({ code: '23505' });

      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Bylaws 2025',
          folder: 'Governance',
          storage_path: 'chapters/ch-1/documents/doc-1/bylaws.pdf',
          uploaded_by: 'user-1',
        }),
      ).rejects.toEqual(expect.objectContaining({ code: '23505' }));
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
    });

    it('should treat a whitespace-only folder as no folder', async () => {
      mockDocumentRepo.create.mockResolvedValue({
        ...baseDocument,
        folder: null,
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Agenda',
        folder: '   ',
        storage_path: 'chapters/ch-1/documents/doc-2/agenda.pdf',
        uploaded_by: 'user-1',
      });

      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ folder: null }),
      );
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it.each([
      'chapters/ch-1/documents/../../../branding/chapters/ch-2/logo.png',
      'chapters/ch-1/documents/%2e%2e/%2e%2e/branding/chapters/ch-2/logo.png',
      'chapters/ch-1/documents/p%/%2e%2e/branding/chapters/ch-2/logo.png',
      'chapters/ch-1/documents/.\t./branding/chapters/ch-2/logo.png',
    ])(
      'rejects a prefix-passing traversal in storage_path (%p)',
      async (storagePath) => {
        // See the equivalent backwork test: the startsWith check accepts these,
        // and the stored value is later signed for download.
        await expect(
          service.confirmUpload({
            chapter_id: 'ch-1',
            title: 'Leak',
            storage_path: storagePath,
            uploaded_by: 'user-1',
          }),
        ).rejects.toThrow(InvalidInputError);
        expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      },
    );

    it.each([
      // Each names the filed object `doc-1/bylaws.pdf` under another string,
      // so it would pass the filed-row read and the unique index (#3399).
      'chapters/ch-1/documents/doc-1/bylaws.pdf?alias',
      'chapters/ch-1/documents/doc-1/bylaws.pdf#alias',
      'chapters/ch-1/documents/doc-1/bylaw%73.pdf',
      // The URL parser strips a trailing space, so this signs the filed object.
      'chapters/ch-1/documents/doc-1/bylaws.pdf ',
      // Not the `{documentId}/{filename}` the mint builds.
      'chapters/ch-1/documents/bylaws.pdf',
      'chapters/ch-1/documents/doc-1/extra/bylaws.pdf',
      'chapters/ch-1/documents/doc-1/',
      'chapters/ch-1/documents/doc-1//bylaws.pdf',
    ])(
      'rejects a storage_path that is not a minted key (%p)',
      async (storagePath) => {
        await expect(
          service.confirmUpload({
            chapter_id: 'ch-1',
            title: 'Bylaws',
            storage_path: storagePath,
            uploaded_by: 'user-1',
          }),
        ).rejects.toThrow(InvalidInputError);
        expect(mockDocumentRepo.findByStoragePath).not.toHaveBeenCalled();
        expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      },
    );

    it('accepts every character a minted filename can keep', async () => {
      const storagePath = `chapters/ch-1/documents/4a5c1f0e-3d2b-4c8a-9f1e-2b7d6c5a4e3f/${safeObjectFilename("Bob's notes (final), A&B $1=@;:+!*.pdf")}`;
      mockDocumentRepo.create.mockResolvedValue({
        ...baseDocument,
        storage_path: storagePath,
      });

      await service.confirmUpload({
        chapter_id: 'ch-1',
        title: 'Notes',
        storage_path: storagePath,
        uploaded_by: 'user-1',
      });

      expect(mockDocumentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ storage_path: storagePath }),
      );
    });

    it('should reject a storage_path outside the chapter (cross-chapter)', async () => {
      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Leak',
          storage_path: 'chapters/other-ch/documents/doc-1/leak.pdf',
          uploaded_by: 'user-1',
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a storage_path from another module (wrong-module)', async () => {
      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Leak',
          storage_path: 'chapters/ch-1/backwork/res-1/leak.pdf',
          uploaded_by: 'user-1',
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('findByChapter', () => {
    it('should return documents with folder filter', async () => {
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);

      const result = await service.findByChapter('ch-1', 'user-1', {
        folder: 'Governance',
      });

      expect(mockDocumentRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        folder: 'Governance',
        filesOnly: true,
      });
      expect(result).toHaveLength(1);
    });

    it('should return all documents without filter', async () => {
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);

      const result = await service.findByChapter('ch-1', 'user-1');

      expect(mockDocumentRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        filesOnly: true,
      });
      expect(result).toHaveLength(1);
    });

    it('should pass a title search through to the repository', async () => {
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);

      await service.findByChapter('ch-1', 'user-1', { search: 'bylaws' });

      expect(mockDocumentRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        search: 'bylaws',
        filesOnly: true,
      });
    });

    it('should support folder and search together', async () => {
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);

      await service.findByChapter('ch-1', 'user-1', {
        folder: 'Governance',
        search: 'bylaws',
      });

      expect(mockDocumentRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        folder: 'Governance',
        search: 'bylaws',
        filesOnly: true,
      });
    });
  });

  describe('hasVisible (#7112)', () => {
    /** A file as `findFilePage` answers it: only what visibility reads. */
    const facts = (id: string, over: Partial<ChapterDocument> = {}) => ({
      id,
      folder: null,
      who_can_see: null,
      also_seen_by: null,
      uploaded_by: 'someone-else',
      drive_file_id: null,
      drive_link_status: null,
      meeting_id: null,
      event_id: null,
      ...over,
    });
    const EXEC_ONLY = ['role:exec'];
    const EXEC_FOLDER = { name: 'Exec', who_can_see: EXEC_ONLY };
    const page = (prefix: string, length: number, over = {}) =>
      Array.from({ length }, (_, i) =>
        facts(`${prefix}-${String(i).padStart(3, '0')}`, over),
      );

    it('names the first file the member sees, never a hidden one before it (#6563)', async () => {
      mockDocumentRepo.findFilePage.mockResolvedValueOnce([
        ...page('a', 3, { who_can_see: EXEC_ONLY }),
        facts('b'),
      ]);
      mockDocumentRepo.findById.mockImplementation((id: string) =>
        Promise.resolve({ id, title: `Title ${id}` } as ChapterDocument),
      );

      await expect(service.firstVisibleTitle('ch-1', 'user-1')).resolves.toBe(
        'Title b',
      );
      expect(mockDocumentRepo.findById).toHaveBeenCalledWith('b', 'ch-1');
    });

    it('names nothing for a chapter with no files', async () => {
      await expect(
        service.firstVisibleTitle('ch-1', 'user-1'),
      ).resolves.toBeNull();
      expect(mockDocumentRepo.findById).not.toHaveBeenCalled();
    });

    it('is false for a chapter with no files, after one read', async () => {
      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(false);
      expect(mockDocumentRepo.findFilePage).toHaveBeenCalledTimes(1);
      expect(mockDocumentRepo.findFilePage).toHaveBeenCalledWith(
        'ch-1',
        null,
        100,
      );
      expect(mockDocumentRepo.findByChapter).not.toHaveBeenCalled();
      expect(mockFolderRepo.findRestrictedLists).not.toHaveBeenCalled();
    });

    it('is true on the first page for an open file at the top level, reading no folder', async () => {
      mockDocumentRepo.findFilePage.mockResolvedValueOnce([
        ...page('a', 99, { folder: 'Exec' }),
        facts('b'),
      ]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
      expect(mockDocumentRepo.findFilePage).toHaveBeenCalledTimes(1);
      expect(mockFolderRepo.findRestrictedLists).not.toHaveBeenCalled();
      expect(mockFolderRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('is true on the first page when no folder in play has a list, resolving no viewer', async () => {
      // Hundreds of folders, none with a list: only the restricted ones are read.
      mockDocumentRepo.findFilePage.mockResolvedValueOnce(
        Array.from({ length: 100 }, (_, i) =>
          facts(`d-${String(i).padStart(3, '0')}`, { folder: `Folder ${i}` }),
        ),
      );

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
      expect(mockDocumentRepo.findFilePage).toHaveBeenCalledTimes(1);
      expect(mockFolderRepo.findRestrictedLists).toHaveBeenCalledWith('ch-1');
      expect(mockFolderRepo.findByChapter).not.toHaveBeenCalled();
      expect(mockRbac.getChannelAccessHolder).not.toHaveBeenCalled();
    });

    it('moves on to the next page when the whole first page is hidden, reading folders and the viewer once', async () => {
      mockDocumentRepo.findFilePage
        .mockResolvedValueOnce(page('a', 100, { folder: 'Exec' }))
        .mockResolvedValueOnce([
          facts('b-000', { folder: 'Exec' }),
          facts('b-001', { folder: 'Governance' }),
        ]);
      mockFolderRepo.findRestrictedLists.mockResolvedValueOnce([EXEC_FOLDER]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
      expect(mockDocumentRepo.findFilePage).toHaveBeenNthCalledWith(
        2,
        'ch-1',
        'a-099',
        1000,
      );
      expect(mockFolderRepo.findRestrictedLists).toHaveBeenCalledTimes(1);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(1);
    });

    it('is false when every file is hidden, and only an empty page ends the walk', async () => {
      // A short page isn't the last: a server cap below the asked-for size
      // makes every page short (`fetchAllById`).
      mockDocumentRepo.findFilePage
        .mockResolvedValueOnce([
          facts('a', { folder: 'Exec' }),
          facts('b', { who_can_see: EXEC_ONLY }),
        ])
        .mockResolvedValueOnce([facts('c', { folder: 'Exec' })])
        .mockResolvedValueOnce([]);
      mockFolderRepo.findRestrictedLists.mockResolvedValueOnce([EXEC_FOLDER]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(false);
      expect(mockDocumentRepo.findFilePage).toHaveBeenCalledTimes(3);
      expect(mockDocumentRepo.findFilePage).toHaveBeenNthCalledWith(
        2,
        'ch-1',
        'b',
        1000,
      );
    });

    it('finds a visible file on a short page after a short page', async () => {
      mockDocumentRepo.findFilePage
        .mockResolvedValueOnce([facts('a', { folder: 'Exec' })])
        .mockResolvedValueOnce([facts('b', { folder: 'Open' })]);
      mockFolderRepo.findRestrictedLists.mockResolvedValueOnce([EXEC_FOLDER]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
    });

    it('admits a viewer the list names', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder(EXEC_ONLY));
      mockDocumentRepo.findFilePage.mockResolvedValueOnce([
        facts('a', { folder: 'Exec' }),
      ]);
      mockFolderRepo.findRestrictedLists.mockResolvedValueOnce([EXEC_FOLDER]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
    });

    it('resolves the viewer again with groups when a later page names a group', async () => {
      const GROUP = ['group:crew'];
      mockRbac.getChannelAccessHolder.mockImplementation(
        async (_chapter: string, _member: unknown, withGroups: boolean) =>
          holder(withGroups ? GROUP : []),
      );
      mockDocumentRepo.findFilePage
        .mockResolvedValueOnce(page('a', 100, { folder: 'Exec' }))
        .mockResolvedValueOnce([facts('b', { who_can_see: GROUP })]);
      mockFolderRepo.findRestrictedLists.mockResolvedValueOnce([EXEC_FOLDER]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenCalledTimes(2);
      expect(mockRbac.getChannelAccessHolder).toHaveBeenLastCalledWith(
        'ch-1',
        null,
        true,
      );
    });

    it("counts the viewer's own upload in a folder they can't see, reading no folder", async () => {
      mockDocumentRepo.findFilePage.mockResolvedValueOnce([
        facts('a', { folder: 'Exec', uploaded_by: 'user-1' }),
      ]);

      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
      expect(mockFolderRepo.findRestrictedLists).not.toHaveBeenCalled();
    });

    it('agrees with findByChapter on the same files', async () => {
      const theirs = { ...baseDocument, uploaded_by: 'someone-else' };
      const rows = [
        { ...theirs, id: 'a', folder: 'Exec' },
        { ...theirs, id: 'b', folder: null, who_can_see: EXEC_ONLY },
      ];
      const exec = { ...baseFolder, ...EXEC_FOLDER };
      mockDocumentRepo.findByChapter.mockResolvedValue(rows);
      mockFolderRepo.findByChapter.mockResolvedValue([exec]);
      mockDocumentRepo.findFilePage.mockImplementation(
        async (_chapter: string, after: string | null) =>
          after === null
            ? rows.map(({ id, folder, who_can_see, uploaded_by }) =>
                facts(id, { folder, who_can_see, uploaded_by }),
              )
            : [],
      );
      mockFolderRepo.findRestrictedLists.mockResolvedValue([EXEC_FOLDER]);

      const answers: boolean[] = [];
      for (const entries of [[], EXEC_ONLY]) {
        mockRbac.getChannelAccessHolder.mockResolvedValue(holder(entries));
        const listed = await service.findByChapter('ch-1', 'user-1');
        const any = await service.hasVisible('ch-1', 'user-1');
        expect(any).toBe(listed.length > 0);
        answers.push(any);
      }
      // One viewer sees none and the other some, so both answers were tested.
      expect(answers).toEqual([false, true]);
    });
  });

  describe('findById', () => {
    it('returns an inline link and a forced-download link from one signature', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockStorageProvider.getSignedInlineAndAttachmentUrls.mockResolvedValue({
        inline: 'https://storage.supabase.co/signed?token=t',
        attachment:
          'https://storage.supabase.co/signed?token=t&download=bylaws.pdf',
      });

      const result = await service.findById('doc-1', 'ch-1', 'user-1');

      expect(result.id).toBe('doc-1');
      // Inline, as before: the web viewer reads it.
      expect(result.downloadUrl).toBe(
        'https://storage.supabase.co/signed?token=t',
      );
      expect(result.forcedDownloadUrl).toBe(
        'https://storage.supabase.co/signed?token=t&download=bylaws.pdf',
      );
      // Saved under the stored key's last segment.
      expect(
        mockStorageProvider.getSignedInlineAndAttachmentUrls,
      ).toHaveBeenCalledWith(
        'documents',
        baseDocument.storage_path,
        'bylaws.pdf',
      );
    });

    it('should throw NotFoundError when document not found', async () => {
      mockDocumentRepo.findById.mockResolvedValue(null);

      await expect(service.findById('doc-x', 'ch-1', 'user-1')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('delete', () => {
    // These were `chapter_docs:manage` routes until #6449; the service asks
    // for Can manage in the folder now, which that permission is.
    beforeEach(() => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
    });

    it('should delete document and storage file', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockStorageProvider.deleteFiles.mockResolvedValue();
      mockDocumentRepo.delete.mockResolvedValue();

      await service.delete('doc-1', 'ch-1', 'user-1');

      expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
        'documents',
        [
          'chapters/ch-1/documents/doc-1/bylaws.pdf',
          'chapters/ch-1/documents/doc-1/preview/bylaws.pdf.pdf',
        ],
      );
      expect(mockDocumentRepo.delete).toHaveBeenCalledWith('doc-1', 'ch-1');
      // #3526: the row goes before its file, so a failed row delete never
      // leaves a listed document pointing at a deleted object.
      expect(mockDocumentRepo.delete.mock.invocationCallOrder[0]).toBeLessThan(
        mockStorageProvider.deleteFiles.mock.invocationCallOrder[0],
      );
    });

    it('keeps the file when the row delete fails', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockDocumentRepo.delete.mockRejectedValue(new Error('PostgREST down'));

      await expect(service.delete('doc-1', 'ch-1', 'user-1')).rejects.toThrow(
        'PostgREST down',
      );
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('still succeeds, and reports, when storage refuses the file delete', async () => {
      captureException.mockClear();
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockDocumentRepo.delete.mockResolvedValue();
      mockStorageProvider.deleteFiles.mockRejectedValue(new Error('down'));
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      await expect(
        service.delete('doc-1', 'ch-1', 'user-1'),
      ).resolves.toBeUndefined();
      expect(mockDocumentRepo.delete).toHaveBeenCalledWith('doc-1', 'ch-1');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("Document delete doc-1: couldn't delete"),
      );
      // Reported, not only logged: nothing in the app retries it.
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException.mock.calls[0]?.[1]).toMatchObject({
        level: 'warning',
        tags: { caught_at: 'document-file-delete' },
      });
      warn.mockRestore();
    });

    it('should throw NotFoundError when document not found', async () => {
      mockDocumentRepo.findById.mockResolvedValue(null);

      // The path every change to a file takes (delete, pin, star, rename,
      // move): removed since its row was drawn, it answers the coded 404.
      await expect(
        service.delete('doc-x', 'ch-1', 'user-1'),
      ).rejects.toMatchObject({
        status: 404,
        body: { code: 'document.not_found' },
      });
      expect(mockDocumentRepo.delete).not.toHaveBeenCalled();
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('refuses a copy of a Google Drive file, which Drive owns (#5157)', async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        drive_file_id: 'drive-1',
      });

      await expect(service.delete('doc-1', 'ch-1', 'user-1')).rejects.toThrow(
        'Remove it in Google Drive',
      );
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      expect(mockDocumentRepo.delete).not.toHaveBeenCalled();
    });
  });

  describe('delete, a Drive file added by link (#5434)', () => {
    // These were `chapter_docs:manage` routes until #6449; the service asks
    // for Can manage in the folder now, which that permission is.
    beforeEach(() => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
    });

    it('lets it go: deleting it unlinks it, and Drive is untouched', async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        drive_file_id: 'drive-1',
        drive_link_status: 'active',
      });
      mockStorageProvider.deleteFiles.mockResolvedValue();
      mockDocumentRepo.delete.mockResolvedValue();

      await service.delete('doc-1', 'ch-1', 'user-1');

      expect(mockDocumentRepo.delete).toHaveBeenCalledWith('doc-1', 'ch-1');
    });
  });

  describe('listFolders', () => {
    it('should return the chapter folders', async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([baseFolder]);

      const result = await service.listFolders('ch-1', 'user-1');

      expect(mockFolderRepo.findByChapter).toHaveBeenCalledWith('ch-1');
      expect(result).toEqual([
        { ...baseFolder, my_level: 'view', my_can_add: true },
      ]);
    });
  });

  describe('createFolder', () => {
    // These were `chapter_docs:manage` routes until #6449; the service asks
    // for Can manage in the folder now, which that permission is.
    beforeEach(() => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
    });

    it('should create a folder at the end of the list', async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([
        { ...baseFolder, sort_order: 0 },
        { ...baseFolder, id: 'folder-2', name: 'Minutes', sort_order: 4 },
      ]);

      await service.createFolder('ch-1', 'Policies', undefined, 'user-1');

      // Left out, the list starts closed to Actives (#7889).
      expect(mockFolderRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        name: 'Policies',
        sort_order: 5,
        who_can_see: ['role:actives'],
      });
    });

    it('starts a folder closed to Actives and the maker’s tier and above, and opens it only when asked (#7889)', async () => {
      mockRbac.getRankContext.mockResolvedValue({
        reach: { rank: 2, wildcard: false },
        roles: [{ id: 'actives', tier_id: null, system_key: 'MEMBER' }],
        tiers: [
          { id: 'exec', position: 1 },
          { id: 'chairs', position: 2 },
          { id: 'members', position: 3 },
        ],
        positions: new Map(),
      });
      await service.createFolder('ch-1', 'Rush', undefined, 'user-1');
      expect(mockFolderRepo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          who_can_see: ['role:actives', 'tier:chairs', 'tier:exec'],
        }),
      );
      await service.createFolder(
        'ch-1',
        'Open house',
        undefined,
        'user-1',
        null,
      );
      expect(mockFolderRepo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ who_can_see: null }),
      );
    });

    it('should honor an explicit sort order', async () => {
      await service.createFolder('ch-1', 'Policies', 2, 'user-1');

      expect(mockFolderRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ sort_order: 2 }),
      );
    });

    it('should start at sort order 0 for the first folder', async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([]);

      await service.createFolder('ch-1', 'Governance', undefined, 'user-1');

      expect(mockFolderRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ sort_order: 0 }),
      );
    });

    it('should trim the folder name', async () => {
      await service.createFolder('ch-1', '  Governance  ', undefined, 'user-1');

      expect(mockFolderRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Governance' }),
      );
    });

    it('should throw ConflictError on a duplicate name', async () => {
      mockFolderRepo.findByName.mockResolvedValue(baseFolder);

      await expect(
        service.createFolder('ch-1', 'Governance', undefined, 'user-1'),
      ).rejects.toThrow(ConflictError);
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it.each(['', '   '])(
      'should reject an empty folder name (%p)',
      async (name) => {
        await expect(
          service.createFolder('ch-1', name, undefined, 'user-1'),
        ).rejects.toThrow(InvalidInputError);
        expect(mockFolderRepo.create).not.toHaveBeenCalled();
      },
    );

    it('should report a lost unique-index race as a conflict, not a 500', async () => {
      // The pre-check is advisory; a concurrent create slips between it and
      // the insert, and the index is the real arbiter.
      mockFolderRepo.findByName.mockResolvedValue(null);
      mockFolderRepo.create.mockRejectedValue({ code: '23505' });

      await expect(
        service.createFolder('ch-1', 'Governance', undefined, 'user-1'),
      ).rejects.toThrow(ConflictError);
    });

    it('should not swallow unrelated repository errors', async () => {
      mockFolderRepo.findByName.mockResolvedValue(null);
      mockFolderRepo.create.mockRejectedValue({
        code: '08006',
        message: 'connection failure',
      });

      await expect(
        service.createFolder('ch-1', 'Governance', undefined, 'user-1'),
      ).rejects.toEqual(expect.objectContaining({ code: '08006' }));
    });
  });

  describe('updateFolder', () => {
    // These were `chapter_docs:manage` routes until #6449; the service asks
    // for Can manage in the folder now, which that permission is.
    beforeEach(() => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
    });

    it('renames the folder and re-files its documents in one call', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.findByName.mockResolvedValue(null);
      mockFolderRepo.rename.mockResolvedValue({
        ...baseFolder,
        name: 'Bylaws',
      });

      const result = await service.updateFolder('folder-1', 'ch-1', 'user-1', {
        name: 'Bylaws',
      });

      expect(mockFolderRepo.rename).toHaveBeenCalledWith(
        'folder-1',
        'ch-1',
        'Bylaws',
      );
      expect(mockFolderRepo.update).not.toHaveBeenCalled();
      expect(result.name).toBe('Bylaws');
    });

    it('renames first, then applies the rest of the patch', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      const calls: string[] = [];
      mockFolderRepo.rename.mockImplementation(async () => {
        calls.push('rename');
        return { ...baseFolder, name: 'Bylaws' };
      });
      mockFolderRepo.update.mockImplementation(async () => {
        calls.push('update');
        return { ...baseFolder, name: 'Bylaws', sort_order: 3 };
      });

      await service.updateFolder('folder-1', 'ch-1', 'user-1', {
        name: 'Bylaws',
        sort_order: 3,
      });

      expect(calls).toEqual(['rename', 'update']);
      expect(mockFolderRepo.update).toHaveBeenCalledWith('folder-1', 'ch-1', {
        sort_order: 3,
      });
    });

    it('should reorder without renaming', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.update.mockResolvedValue({ ...baseFolder, sort_order: 3 });

      await service.updateFolder('folder-1', 'ch-1', 'user-1', {
        sort_order: 3,
      });

      expect(mockFolderRepo.update).toHaveBeenCalledWith('folder-1', 'ch-1', {
        sort_order: 3,
      });
      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
    });

    it('should not rename when the name is unchanged', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);

      await expect(
        service.updateFolder('folder-1', 'ch-1', 'user-1', {
          name: 'Governance',
        }),
      ).resolves.toEqual(managed(baseFolder));

      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
      expect(mockFolderRepo.update).not.toHaveBeenCalled();
    });

    it('should throw ConflictError when renaming onto an existing folder', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.findByName.mockResolvedValue({
        ...baseFolder,
        id: 'folder-2',
        name: 'Minutes',
      });

      await expect(
        service.updateFolder('folder-1', 'ch-1', 'user-1', { name: 'Minutes' }),
      ).rejects.toThrow(ConflictError);
      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
    });

    it('reports a rename that lost a race to the unique index as a conflict', async () => {
      // The pre-check is advisory; the transaction's unique index is the real
      // arbiter, and it rolls the documents back with the row.
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.findByName.mockResolvedValue(null);
      mockFolderRepo.rename.mockRejectedValue({ code: '23505' });

      await expect(
        service.updateFolder('folder-1', 'ch-1', 'user-1', { name: 'Minutes' }),
      ).rejects.toThrow(ConflictError);
    });

    it('answers 404 when the folder goes between the read and the rename', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.rename.mockResolvedValue(null);

      await expect(
        service.updateFolder('folder-1', 'ch-1', 'user-1', { name: 'Bylaws' }),
      ).rejects.toMatchObject(FOLDER_NOT_FOUND);
    });

    it('should throw NotFoundError for a folder in another chapter', async () => {
      mockFolderRepo.findById.mockResolvedValue(null);

      await expect(
        service.updateFolder('folder-1', 'ch-2', 'user-1', { name: 'Bylaws' }),
      ).rejects.toMatchObject(FOLDER_NOT_FOUND);
      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
    });

    it('should reject an empty rename', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);

      await expect(
        service.updateFolder('folder-1', 'ch-1', 'user-1', { name: '   ' }),
      ).rejects.toThrow(InvalidInputError);
      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
    });

    it('should treat a no-op patch as a no-op, not an error', async () => {
      // Every UpdateDocumentFolderDto field is optional, so `{}` is a valid
      // body. An empty PostgREST update matches no row and fails `.single()`
      // with PGRST116, which would surface as a 500.
      mockFolderRepo.findById.mockResolvedValue(baseFolder);

      const result = await service.updateFolder(
        'folder-1',
        'ch-1',
        'user-1',
        {},
      );

      expect(result).toEqual(managed(baseFolder));
      expect(mockFolderRepo.update).not.toHaveBeenCalled();
      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
    });
  });

  describe('deleteFolder', () => {
    // These were `chapter_docs:manage` routes until #6449; the service asks
    // for Can manage in the folder now, which that permission is.
    beforeEach(() => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
    });

    it('moves the documents to the top level and deletes the folder in one call', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);

      await service.deleteFolder('folder-1', 'ch-1', 'user-1');

      expect(mockFolderRepo.deleteMovingDocuments).toHaveBeenCalledWith(
        'folder-1',
        'ch-1',
      );
      // Spec: no cascading delete of the files themselves.
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      expect(mockDocumentRepo.delete).not.toHaveBeenCalled();
    });

    it('answers 404 when the folder goes between the read and the delete', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.deleteMovingDocuments.mockResolvedValue(false);

      await expect(
        service.deleteFolder('folder-1', 'ch-1', 'user-1'),
      ).rejects.toMatchObject(FOLDER_NOT_FOUND);
    });

    it('should throw NotFoundError for a folder in another chapter', async () => {
      mockFolderRepo.findById.mockResolvedValue(null);

      await expect(
        service.deleteFolder('folder-1', 'ch-2', 'user-1'),
      ).rejects.toMatchObject(FOLDER_NOT_FOUND);
      expect(mockFolderRepo.deleteMovingDocuments).not.toHaveBeenCalled();
    });
  });

  describe('pins (#3934)', () => {
    // These were `chapter_docs:manage` routes until #6449; the service asks
    // for Can manage in the folder now, which that permission is.
    beforeEach(() => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
    });

    it('pins an unpinned folder with the current time', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.setPinnedAt.mockImplementation(
        async (_id, _ch, pinnedAt) => ({ ...baseFolder, pinned_at: pinnedAt }),
      );
      const result = await service.setFolderPinned(
        'folder-1',
        'ch-1',
        'user-1',
        true,
      );
      expect(mockFolderRepo.findById).toHaveBeenCalledWith('folder-1', 'ch-1');
      expect(mockFolderRepo.setPinnedAt).toHaveBeenCalledWith(
        'folder-1',
        'ch-1',
        expect.any(String),
      );
      expect(result.pinned_at).not.toBeNull();
    });

    it('keeps the first pin time when a pinned folder is pinned again', async () => {
      const pinned = { ...baseFolder, pinned_at: '2026-11-01T00:00:00.000Z' };
      mockFolderRepo.findById.mockResolvedValue(pinned);
      await expect(
        service.setFolderPinned('folder-1', 'ch-1', 'user-1', true),
      ).resolves.toEqual(managed(pinned));
      expect(mockFolderRepo.setPinnedAt).not.toHaveBeenCalled();
    });

    it('unpins a pinned folder', async () => {
      mockFolderRepo.findById.mockResolvedValue({
        ...baseFolder,
        pinned_at: '2026-11-01T00:00:00.000Z',
      });
      mockFolderRepo.setPinnedAt.mockResolvedValue(baseFolder);
      await service.setFolderPinned('folder-1', 'ch-1', 'user-1', false);
      expect(mockFolderRepo.setPinnedAt).toHaveBeenCalledWith(
        'folder-1',
        'ch-1',
        null,
      );
    });

    it("refuses to pin a folder outside the caller's chapter", async () => {
      mockFolderRepo.findById.mockResolvedValue(null);
      await expect(
        service.setFolderPinned('folder-x', 'ch-1', 'user-1', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockFolderRepo.setPinnedAt).not.toHaveBeenCalled();
    });

    it('answers 404 when the folder is deleted between the read and the pin', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockFolderRepo.setPinnedAt.mockResolvedValue(null);
      await expect(
        service.setFolderPinned('folder-1', 'ch-1', 'user-1', true),
      ).rejects.toMatchObject(FOLDER_NOT_FOUND);
    });

    it('answers 404 when the document is deleted between the read and the pin', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockDocumentRepo.setPinnedAt.mockResolvedValue(null);
      await expect(
        service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true),
      ).rejects.toThrow(NotFoundError);
    });

    it('pins and unpins a document', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockDocumentRepo.setPinnedAt.mockResolvedValue({
        ...baseDocument,
        pinned_at: '2026-11-11T00:00:00.000Z',
      });
      await service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true);
      expect(mockDocumentRepo.setPinnedAt).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        expect.any(String),
      );

      mockDocumentRepo.setPinnedAt.mockClear();
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        pinned_at: '2026-11-11T00:00:00.000Z',
      });
      await service.setDocumentPinned('doc-1', 'ch-1', 'user-1', false);
      expect(mockDocumentRepo.setPinnedAt).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        null,
      );
    });

    it('leaves an unpinned document alone when asked to unpin it', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      await expect(
        service.setDocumentPinned('doc-1', 'ch-1', 'user-1', false),
      ).resolves.toBe(baseDocument);
      expect(mockDocumentRepo.setPinnedAt).not.toHaveBeenCalled();
    });

    it("refuses to pin a document outside the caller's chapter", async () => {
      mockDocumentRepo.findById.mockResolvedValue(null);
      await expect(
        service.setDocumentPinned('doc-x', 'ch-1', 'user-1', true),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('stars (#3934)', () => {
    it("splits the caller's stars into folder and document ids", async () => {
      mockStarRepo.findByUser.mockResolvedValue([
        {
          id: 's1',
          user_id: 'user-1',
          chapter_id: 'ch-1',
          folder_id: 'folder-1',
          document_id: null,
          created_at: '2026-11-01T00:00:00.000Z',
        },
        {
          id: 's2',
          user_id: 'user-1',
          chapter_id: 'ch-1',
          folder_id: null,
          document_id: 'doc-1',
          created_at: '2026-11-02T00:00:00.000Z',
        },
      ]);
      mockFolderRepo.findByChapter.mockResolvedValue([baseFolder]);
      mockDocumentRepo.findByIds.mockResolvedValue([baseDocument]);
      await expect(service.listStars('user-1', 'ch-1')).resolves.toEqual({
        folder_ids: ['folder-1'],
        document_ids: ['doc-1'],
      });
      expect(mockStarRepo.findByUser).toHaveBeenCalledWith('user-1', 'ch-1');
    });

    it("stars a folder after reading it in the caller's chapter", async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      await service.setFolderStarred('user-1', 'ch-1', 'folder-1', true);
      expect(mockFolderRepo.findById).toHaveBeenCalledWith('folder-1', 'ch-1');
      expect(mockStarRepo.add).toHaveBeenCalledWith('user-1', 'ch-1', {
        folder_id: 'folder-1',
      });
    });

    it("refuses to star a folder outside the caller's chapter", async () => {
      mockFolderRepo.findById.mockResolvedValue(null);
      await expect(
        service.setFolderStarred('user-1', 'ch-1', 'folder-x', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockStarRepo.add).not.toHaveBeenCalled();
    });

    it('answers 404 when the target is deleted between the read and the star', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      mockStarRepo.add.mockRejectedValue(
        Object.assign(new Error('fk'), { code: '23503' }),
      );
      await expect(
        service.setFolderStarred('user-1', 'ch-1', 'folder-1', true),
      ).rejects.toMatchObject({
        status: 404,
        body: {
          code: 'document.folder_not_found',
          message: 'Folder not found',
        },
      });

      // A file's 404 carries its code here too (#7165).
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      await expect(
        service.setDocumentStarred('user-1', 'ch-1', 'doc-1', true),
      ).rejects.toMatchObject({
        status: 404,
        body: { code: 'document.not_found' },
      });
    });

    it('lets any other insert failure through', async () => {
      mockFolderRepo.findById.mockResolvedValue(baseFolder);
      const failure = Object.assign(new Error('down'), { code: '08006' });
      mockStarRepo.add.mockRejectedValue(failure);
      await expect(
        service.setFolderStarred('user-1', 'ch-1', 'folder-1', true),
      ).rejects.toBe(failure);
    });

    it('unstars a folder without reading it', async () => {
      await service.setFolderStarred('user-1', 'ch-1', 'folder-1', false);
      expect(mockFolderRepo.findById).not.toHaveBeenCalled();
      expect(mockStarRepo.remove).toHaveBeenCalledWith('user-1', 'ch-1', {
        folder_id: 'folder-1',
      });
    });

    it('stars and unstars a document', async () => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      await service.setDocumentStarred('user-1', 'ch-1', 'doc-1', true);
      expect(mockStarRepo.add).toHaveBeenCalledWith('user-1', 'ch-1', {
        document_id: 'doc-1',
      });
      await service.setDocumentStarred('user-1', 'ch-1', 'doc-1', false);
      expect(mockStarRepo.remove).toHaveBeenCalledWith('user-1', 'ch-1', {
        document_id: 'doc-1',
      });
    });

    it("refuses to star a document outside the caller's chapter", async () => {
      mockDocumentRepo.findById.mockResolvedValue(null);
      await expect(
        service.setDocumentStarred('user-1', 'ch-1', 'doc-x', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockStarRepo.add).not.toHaveBeenCalled();
    });
  });

  // #3642 piece 1 (Paul 2026-11-16): who can see a folder or file.
  describe('who can see', () => {
    const execFolder: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-exec',
      name: 'Exec',
      who_can_see: ['tier:exec'],
    };
    const inExec: ChapterDocument = {
      ...baseDocument,
      id: 'doc-exec',
      folder: 'Exec',
      uploaded_by: 'user-9',
    };
    const treasurerOnly: ChapterDocument = {
      ...baseDocument,
      id: 'doc-budget',
      folder: 'Governance',
      uploaded_by: 'user-9',
      who_can_see: ['role:treasurer'],
    };

    beforeEach(() => {
      mockFolderRepo.findByChapter.mockResolvedValue([baseFolder, execFolder]);
      mockDocumentRepo.findByChapter.mockResolvedValue([
        baseDocument,
        inExec,
        treasurerOnly,
      ]);
    });

    const ids = (docs: ChapterDocument[]) => docs.map((doc) => doc.id);

    it("hides a file in a folder whose list the member isn't on, and one whose own list they aren't on", async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holder(['tier:member']),
      );
      await expect(
        service.findByChapter('ch-1', 'user-1').then(ids),
      ).resolves.toEqual(['doc-1']);
    });

    it('shows a file to a member on both its folder list and its own', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holder(['tier:exec', 'role:treasurer']),
      );
      await expect(
        service.findByChapter('ch-1', 'user-1').then(ids),
      ).resolves.toEqual(['doc-1', 'doc-exec', 'doc-budget']);
    });

    it('shows its uploader a file whatever its lists say', async () => {
      await expect(
        service.findByChapter('ch-1', 'user-9').then(ids),
      ).resolves.toEqual(['doc-1', 'doc-exec', 'doc-budget']);
    });

    it('lets * through every list', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder([], true));
      await expect(
        service.findByChapter('ch-1', 'user-1').then(ids),
      ).resolves.toHaveLength(3);
    });

    it('answers 404 for a single file the member cannot see', async () => {
      mockDocumentRepo.findById.mockResolvedValue(inExec);
      await expect(
        service.findById('doc-exec', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(
        mockStorageProvider.getSignedInlineAndAttachmentUrls,
      ).not.toHaveBeenCalled();
    });

    it("leaves out a folder whose list the member isn't on", async () => {
      await expect(service.listFolders('ch-1', 'user-1')).resolves.toEqual([
        { ...baseFolder, my_level: 'view', my_can_add: true },
      ]);
    });

    it("refuses an upload into a folder the uploader can't see", async () => {
      mockFolderRepo.findByName.mockResolvedValue(execFolder);
      await expect(
        service.confirmUpload({
          chapter_id: 'ch-1',
          title: 'Minutes',
          storage_path: 'chapters/ch-1/documents/doc-new/a.pdf',
          uploaded_by: 'user-1',
          folder: 'Exec',
        }),
      ).rejects.toThrow("You can't file into that folder");
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
    });

    it("answers 404 for deleting a folder the member can't see, managers included", async () => {
      mockFolderRepo.findById.mockResolvedValue(execFolder);
      await expect(
        service.deleteFolder('folder-exec', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      expect(mockFolderRepo.deleteMovingDocuments).not.toHaveBeenCalled();
    });

    it("answers a missing folder and one the member can't see with the same coded 404 (#7200)", async () => {
      // One code for both, as with a file, so a hidden folder gives no hint
      // it exists and the apps' error reporter leaves the refusal out.
      const coded = {
        status: 404,
        body: {
          code: 'document.folder_not_found',
          message: 'Folder not found',
        },
      };
      mockFolderRepo.findById.mockResolvedValue(null);
      await expect(
        service.deleteFolder('folder-x', 'ch-1', 'user-1'),
      ).rejects.toMatchObject(coded);
      mockFolderRepo.findById.mockResolvedValue(execFolder);
      await expect(
        service.deleteFolder('folder-exec', 'ch-1', 'user-1'),
      ).rejects.toMatchObject(coded);
      expect(mockFolderRepo.deleteMovingDocuments).not.toHaveBeenCalled();
    });

    it("answers a missing file and one the member can't see with the same coded 404 (#7165)", async () => {
      // One code for both, so a hidden file gives no hint it exists, and so
      // the clients' error reporter can leave the refusal out of Sentry.
      const coded = {
        status: 404,
        body: { code: 'document.not_found', message: 'Document not found' },
      };
      mockDocumentRepo.findById.mockResolvedValue(null);
      await expect(
        service.findById('doc-x', 'ch-1', 'user-1'),
      ).rejects.toMatchObject(coded);
      mockDocumentRepo.findById.mockResolvedValue(inExec);
      await expect(
        service.findById('doc-exec', 'ch-1', 'user-1'),
      ).rejects.toMatchObject(coded);
      await expect(
        service.setDocumentPinned('doc-exec', 'ch-1', 'user-1', true),
      ).rejects.toMatchObject(coded);
    });

    it("answers 404 for deleting, pinning or starring a file the member can't see", async () => {
      mockDocumentRepo.findById.mockResolvedValue(inExec);
      await expect(
        service.delete('doc-exec', 'ch-1', 'user-1'),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.setDocumentPinned('doc-exec', 'ch-1', 'user-1', true),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.setDocumentStarred('user-1', 'ch-1', 'doc-exec', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockDocumentRepo.delete).not.toHaveBeenCalled();
      expect(mockDocumentRepo.setPinnedAt).not.toHaveBeenCalled();
      expect(mockStarRepo.add).not.toHaveBeenCalled();
    });

    it("answers 404 for pinning or starring a folder the member can't see", async () => {
      mockFolderRepo.findById.mockResolvedValue(execFolder);
      await expect(
        service.setFolderPinned('folder-exec', 'ch-1', 'user-1', true),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.setFolderStarred('user-1', 'ch-1', 'folder-exec', true),
      ).rejects.toThrow(NotFoundError);
      expect(mockFolderRepo.setPinnedAt).not.toHaveBeenCalled();
      expect(mockStarRepo.add).not.toHaveBeenCalled();
    });

    it('leaves out stars on what the member can no longer see', async () => {
      const star = (folder_id: string | null, document_id: string | null) => ({
        id: `s-${folder_id ?? document_id}`,
        user_id: 'user-1',
        chapter_id: 'ch-1',
        folder_id,
        document_id,
        created_at: '2026-11-16T00:00:00.000Z',
      });
      mockStarRepo.findByUser.mockResolvedValue([
        star('folder-1', null),
        star('folder-exec', null),
        star(null, 'doc-1'),
        star(null, 'doc-exec'),
      ]);
      mockDocumentRepo.findByIds.mockResolvedValue([baseDocument, inExec]);
      await expect(service.listStars('user-1', 'ch-1')).resolves.toEqual({
        folder_ids: ['folder-1'],
        document_ids: ['doc-1'],
      });
    });

    it('files an upload with its checked list, from the single route and a batch', async () => {
      mockRbac.getRankContext.mockResolvedValue({
        reach: {
          rank: 1,
          wildcard: false,
          permissions: new Set(),
          memberId: 'm',
        },
        tiers: [
          { id: 'president', position: 0 },
          { id: 'exec', position: 1 },
        ],
        roles: [],
        positions: new Map(),
      });
      mockDocumentRepo.create.mockResolvedValue(baseDocument);
      const input = {
        chapter_id: 'ch-1',
        title: 'Budget',
        storage_path: 'chapters/ch-1/documents/doc-new/b.pdf',
        uploaded_by: 'user-1',
        who_can_see: ['role:treasurer'],
      };
      await service.confirmUpload(input);
      await service.confirmUploads([
        { ...input, storage_path: 'chapters/ch-1/documents/doc-2/c.pdf' },
      ]);
      expect(mockDocumentRepo.create).toHaveBeenCalledTimes(2);
      for (const [row] of mockDocumentRepo.create.mock.calls) {
        expect(row).toEqual(
          expect.objectContaining({
            who_can_see: ['role:treasurer', 'tier:exec', 'tier:president'],
          }),
        );
      }
    });

    it('reads no viewer when nothing in the library has a list', async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([baseFolder]);
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);
      await service.findByChapter('ch-1', 'user-1');
      await service.listFolders('ch-1', 'user-1');
      expect(mockRbac.getChannelAccessHolder).not.toHaveBeenCalled();
    });

    it('limits a folder synced from Google Drive like any other (#5220)', async () => {
      mockRbac.getRankContext.mockResolvedValue({
        reach: {
          rank: 0,
          wildcard: true,
          permissions: new Set(),
          memberId: 'm',
        },
        tiers: [],
        roles: [],
        positions: new Map(),
      });
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      mockFolderRepo.findById.mockResolvedValue({
        ...baseFolder,
        drive_folder_id: 'drive-folder',
      });
      const synced = { ...baseFolder, drive_folder_id: 'drive-folder' };
      mockFolderRepo.setAccess.mockResolvedValue({
        status: 'saved',
        folder: { ...synced, who_can_see: ['role:treasurer'] },
        inside_changed: 0,
        inside_kept: 0,
      });
      await service.updateFolder('folder-1', 'ch-1', 'user-1', {
        who_can_see: ['role:treasurer'],
      });
      // The lists are written in one place (#6449): over the ones read, and
      // that folder alone.
      expect(mockFolderRepo.setAccess).toHaveBeenCalledWith(
        'folder-1',
        'ch-1',
        synced,
        { who_can_see: ['role:treasurer'], can_edit: [], can_manage: [] },
        [],
      );
      expect(mockFolderRepo.update).not.toHaveBeenCalled();
    });

    it('leaves renaming and deleting a synced folder to Google Drive (#5220)', async () => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      const synced = { ...baseFolder, drive_folder_id: 'drive-folder' };
      mockFolderRepo.findById.mockResolvedValue(synced);
      mockFolderRepo.findByName.mockResolvedValue(null);
      await expect(
        service.updateFolder('folder-1', 'ch-1', 'user-1', { name: 'Exec' }),
      ).rejects.toThrow('Rename or delete it in Drive');
      await expect(
        service.deleteFolder('folder-1', 'ch-1', 'user-1'),
      ).rejects.toThrow('Rename or delete it in Drive');
      expect(mockFolderRepo.rename).not.toHaveBeenCalled();
      expect(mockFolderRepo.deleteMovingDocuments).not.toHaveBeenCalled();
    });

    describe('openUpDriveCopy (#5220)', () => {
      const held = {
        ...baseDocument,
        folder: 'Exec',
        drive_file_id: 'drive-1',
        drive_held_folder_id: 'folder-1',
      };

      it('moves a held copy into the folder Drive put it in', async () => {
        mockRbac.getChannelAccessHolder.mockResolvedValue(
          holder(['tier:exec']),
        );
        mockDocumentRepo.findById
          .mockResolvedValueOnce(held)
          .mockResolvedValueOnce({
            ...held,
            folder: 'Governance',
            drive_held_folder_id: null,
          });
        mockFolderRepo.findById.mockResolvedValue(baseFolder);

        const moved = await service.openUpDriveCopy('doc-1', 'ch-1', 'user-1');

        expect(mockDocumentRepo.updateDriveCopy).toHaveBeenCalledWith(
          'doc-1',
          'ch-1',
          { folder: 'Governance', drive_held_folder_id: null },
        );
        expect(moved.folder).toBe('Governance');
      });

      it('refuses a copy sync is not holding', async () => {
        mockRbac.getChannelAccessHolder.mockResolvedValue(
          holder(['tier:exec']),
        );
        mockDocumentRepo.findById.mockResolvedValue({
          ...held,
          drive_held_folder_id: null,
        });
        await expect(
          service.openUpDriveCopy('doc-1', 'ch-1', 'user-1'),
        ).rejects.toThrow(ConflictError);
        expect(mockDocumentRepo.updateDriveCopy).not.toHaveBeenCalled();
      });

      it("hides which folder Drive put a held copy in from a reader who can't see that folder", async () => {
        mockRbac.getChannelAccessHolder.mockResolvedValue(
          holder(['tier:exec']),
        );
        mockFolderRepo.findByChapter.mockResolvedValue([
          {
            ...baseFolder,
            id: 'exec',
            name: 'Exec',
            who_can_see: ['tier:exec'],
          },
          {
            ...baseFolder,
            id: 'folder-1',
            name: 'Treasury',
            who_can_see: ['role:treasurer'],
          },
          { ...baseFolder, id: 'open', name: 'Governance', who_can_see: null },
        ]);

        const [hidden] = await service.visibleTo('ch-1', 'user-1', [held]);
        expect(hidden.drive_held_folder_id).toBeNull();

        const [shown] = await service.visibleTo('ch-1', 'user-1', [
          { ...held, drive_held_folder_id: 'open' },
        ]);
        expect(shown.drive_held_folder_id).toBe('open');
      });

      it("answers 404 when the manager can't see the folder Drive put it in", async () => {
        mockRbac.getChannelAccessHolder.mockResolvedValue(
          holder(['tier:exec']),
        );
        mockDocumentRepo.findById.mockResolvedValue(held);
        mockFolderRepo.findById.mockResolvedValue({
          ...baseFolder,
          who_can_see: ['role:treasurer'],
        });
        await expect(
          service.openUpDriveCopy('doc-1', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundError);
        expect(mockDocumentRepo.updateDriveCopy).not.toHaveBeenCalled();
      });
    });

    it("lets whoever connected Google Drive change no copy's list as its uploader", async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder(['tier:exec']));
      mockDocumentRepo.findById.mockResolvedValue({
        ...inExec,
        uploaded_by: 'user-1',
        drive_file_id: 'drive-1',
      });
      await expect(
        service.setDocumentAccess('doc-exec', 'ch-1', 'user-1', null),
      ).rejects.toThrow('Only whoever uploaded a file');
    });

    it("answers 404 for a folder the member can't see, so a manager can't change it", async () => {
      mockFolderRepo.findById.mockResolvedValue(execFolder);
      await expect(
        service.updateFolder('folder-exec', 'ch-1', 'user-1', {
          who_can_see: null,
        }),
      ).rejects.toThrow(NotFoundError);
      expect(mockFolderRepo.update).not.toHaveBeenCalled();
    });

    describe('setting a list', () => {
      const tiers = [
        { id: 'president', position: 0 },
        { id: 'exec', position: 1 },
        { id: 'member', position: 2 },
      ];
      const rankedAt = (rank: number, wildcard = false) =>
        mockRbac.getRankContext.mockResolvedValue({
          reach: { rank, wildcard, permissions: new Set(), memberId: 'm-1' },
          tiers,
          roles: [],
          positions: new Map(),
        });

      beforeEach(() => {
        mockDocumentRepo.findById.mockResolvedValue(baseDocument);
        mockDocumentRepo.setWhoCanSee.mockImplementation(
          async (_id, _chapter, list) => ({
            ...baseDocument,
            who_can_see: list,
          }),
        );
      });

      it("keeps the setter's tier and every tier above it on the list", async () => {
        rankedAt(1);
        const result = await service.setDocumentAccess(
          'doc-1',
          'ch-1',
          'user-1',
          ['role:treasurer'],
        );
        expect(result.who_can_see).toEqual([
          'role:treasurer',
          'tier:exec',
          'tier:president',
        ]);
      });

      it('adds no tier for *', async () => {
        rankedAt(Infinity, true);
        const result = await service.setDocumentAccess(
          'doc-1',
          'ch-1',
          'user-1',
          ['role:treasurer'],
        );
        expect(result.who_can_see).toEqual(['role:treasurer']);
      });

      it('refuses a list from a member outside every tier', async () => {
        rankedAt(Infinity);
        await expect(
          service.setDocumentAccess('doc-1', 'ch-1', 'user-1', [
            'role:treasurer',
          ]),
        ).rejects.toThrow("You can't limit who sees a file");
        expect(mockDocumentRepo.setWhoCanSee).not.toHaveBeenCalled();
      });

      it("puts a file back to its folder's answer with null", async () => {
        await service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null);
        expect(mockDocumentRepo.setWhoCanSee).toHaveBeenCalledWith(
          'doc-1',
          'ch-1',
          null,
        );
        expect(mockRbac.getRankContext).not.toHaveBeenCalled();
      });

      describe('while Google Drive follows Frapp', () => {
        beforeEach(() => {
          mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
          mockDrive.follows.mockResolvedValue(true);
          rankedAt(1);
        });

        it("refuses a list of its own on a copy from the chapter's folder", async () => {
          mockDocumentRepo.findById.mockResolvedValue({
            ...baseDocument,
            drive_file_id: 'drive-1',
          });
          await expect(
            service.setDocumentAccess('doc-1', 'ch-1', 'user-1', [
              'role:treasurer',
            ]),
          ).rejects.toThrow('everyone who opens the folder opens this file');
          expect(mockDocumentRepo.setWhoCanSee).not.toHaveBeenCalled();
        });

        it('still clears one', async () => {
          mockDocumentRepo.findById.mockResolvedValue({
            ...baseDocument,
            drive_file_id: 'drive-1',
            who_can_see: null,
          });
          await service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null);
          expect(mockDocumentRepo.setWhoCanSee).toHaveBeenCalledWith(
            'doc-1',
            'ch-1',
            null,
          );
        });

        it.each([
          ['an upload', {}],
          [
            'a file added by its link',
            { drive_file_id: 'drive-1', drive_link_status: 'active' as const },
          ],
        ])('takes one on %s, which Frapp never shares', async (_name, file) => {
          mockDocumentRepo.findById.mockResolvedValue({
            ...baseDocument,
            ...file,
          });
          await service.setDocumentAccess('doc-1', 'ch-1', 'user-1', [
            'role:treasurer',
          ]);
          expect(mockDocumentRepo.setWhoCanSee).toHaveBeenCalled();
        });
      });

      it('refuses someone who neither uploaded the file nor manages documents', async () => {
        mockDocumentRepo.findById.mockResolvedValue({
          ...baseDocument,
          uploaded_by: 'user-9',
        });
        await expect(
          service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null),
        ).rejects.toThrow('Only whoever uploaded a file');
        expect(mockDocumentRepo.setWhoCanSee).not.toHaveBeenCalled();
      });

      it('lets a member who manages documents set it on a file they see', async () => {
        mockDocumentRepo.findById.mockResolvedValue({
          ...baseDocument,
          uploaded_by: 'user-9',
        });
        mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
        await service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null);
        expect(mockDocumentRepo.setWhoCanSee).toHaveBeenCalled();
      });

      it('validates the list as a channel list is', async () => {
        rankedAt(1);
        mockAccessLists.normalize.mockRejectedValue(
          new InvalidInputError('Unknown role'),
        );
        await expect(
          service.setDocumentAccess('doc-1', 'ch-1', 'user-1', ['role:x']),
        ).rejects.toThrow('Unknown role');
      });

      it('stores a new folder with the checked list', async () => {
        mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
        rankedAt(1);
        await service.createFolder('ch-1', 'Exec', undefined, 'user-1', [
          'role:treasurer',
        ]);
        expect(mockFolderRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            who_can_see: ['role:treasurer', 'tier:exec', 'tier:president'],
          }),
        );
      });

      it('offers the options and the tiers a list keeps', async () => {
        rankedAt(2);
        mockAccessLists.listOptions.mockResolvedValue([
          {
            entry: 'role:treasurer',
            kind: 'role',
            id: 'treasurer',
            name: 'Treasurer',
          },
        ]);
        await expect(service.accessOptions('ch-1', 'user-1')).resolves.toEqual({
          options: [
            {
              entry: 'role:treasurer',
              kind: 'role',
              id: 'treasurer',
              name: 'Treasurer',
            },
          ],
          always: ['tier:president', 'tier:exec', 'tier:member'],
          kept_tiers: ['tier:president', 'tier:exec', 'tier:member'],
          // Ranked at the lowest tier: the two above outrank them.
          outranking: ['tier:president', 'tier:exec'],
        });
      });
    });
  });

  // #5563: rename a file and move it to another folder after upload.
  // #5949: a meeting's posted minutes are filed as a row here, and the row
  // must never reach a member the meeting did not invite. `MeetingService`
  // owns that rule; these pin that every read path here asks it.
  describe("a meeting's minutes row (#5949)", () => {
    const facts = {
      meeting_id: 'mtg-exec',
      event_name: 'Exec Board (renamed)',
      event_start_time: '2026-11-19T00:00:00.000Z',
      meeting_type: 'exec' as const,
      other_label: null,
      decision_count: 2,
      action_item_count: 3,
      recorded: false,
      gist: 'Budget approved',
      in_short: ['Budget approved'],
      decided: [],
    };
    const minutesRow: ChapterDocument = {
      ...baseDocument,
      id: 'doc-minutes',
      title: 'Exec Board',
      description: null,
      folder: 'Minutes / Exec Board',
      storage_path: null,
      uploaded_by: null,
      content_type: null,
      byte_size: null,
      document_type: 'Minutes',
      effective_date: null,
      meeting_id: 'mtg-exec',
    };
    const seriesFolder: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-series',
      name: 'Minutes / Exec Board',
      minutes_series_key: 'event-exec-first',
    };
    const rootFolder: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-minutes',
      name: 'Minutes',
      minutes_series_key: 'root',
    };
    /** The meeting invites the member, or leaves them out. */
    const invited = (yes: boolean) =>
      mockMeetings.readablePosted.mockResolvedValue(
        yes ? new Map([['mtg-exec', facts]]) : new Map(),
      );

    beforeEach(() => {
      mockFolderRepo.findByChapter.mockResolvedValue([
        baseFolder,
        rootFolder,
        seriesFolder,
      ]);
      mockDocumentRepo.findByChapter.mockResolvedValue([
        baseDocument,
        minutesRow,
      ]);
      mockDocumentRepo.findById.mockResolvedValue(minutesRow);
      mockDocumentRepo.findByIds.mockResolvedValue([minutesRow]);
      mockDocumentRepo.findInFolders.mockResolvedValue([minutesRow]);
    });

    it('lists it only to a member the meeting invites, asking the meeting rule for exactly its minutes', async () => {
      invited(false);
      const hidden = await service.findByChapter('ch-1', 'user-1', undefined, {
        minutes: true,
      });
      expect(hidden.map((doc) => doc.id)).toEqual(['doc-1']);
      expect(mockMeetings.readablePosted).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
        ['mtg-exec'],
      );

      invited(true);
      const shown = await service.findByChapter('ch-1', 'user-1', undefined, {
        minutes: true,
      });
      expect(shown.map((doc) => doc.id)).toEqual(['doc-1', 'doc-minutes']);
    });

    it('shows it to no one while the chapter has Meetings off, and reads the chapter only when one is in play', async () => {
      invited(true);
      mockChapterRepo.findById.mockResolvedValue({
        id: 'ch-1',
        enabled_modules: { meetings: false },
      });
      const off = await service.findByChapter('ch-1', 'user-1', undefined, {
        minutes: true,
      });
      expect(off.map((doc) => doc.id)).toEqual(['doc-1']);
      expect(mockMeetings.readablePosted).not.toHaveBeenCalled();

      mockChapterRepo.findById.mockClear();
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);
      await service.findByChapter('ch-1', 'user-1', undefined);
      expect(mockChapterRepo.findById).not.toHaveBeenCalled();
    });

    it('hides it without reading any who-can-see list: no list is in play here', async () => {
      invited(false);
      await service.findByChapter('ch-1', 'user-1', undefined, {
        minutes: true,
      });
      expect(mockRbac.getChannelAccessHolder).not.toHaveBeenCalled();
    });

    it("carries what the row shows, under the meeting's name as the minutes hold it now", async () => {
      invited(true);
      const [file, row] = await service.findByChapter(
        'ch-1',
        'user-1',
        undefined,
        { minutes: true },
      );
      expect(file.minutes).toBeNull();
      expect(row.title).toBe('Exec Board (renamed)');
      expect(row.minutes).toEqual(facts);
    });

    it('asks the repository for files only unless the client asked for minutes', async () => {
      await service.findByChapter('ch-1', 'user-1');
      expect(mockDocumentRepo.findByChapter).toHaveBeenLastCalledWith('ch-1', {
        filesOnly: true,
      });
      await service.findByChapter('ch-1', 'user-1', undefined, {
        minutes: true,
      });
      expect(mockDocumentRepo.findByChapter).toHaveBeenLastCalledWith('ch-1', {
        filesOnly: false,
      });
    });

    it("is still held to its folder's list: never open to more people than its folder", async () => {
      invited(true);
      mockFolderRepo.findByChapter.mockResolvedValue([
        baseFolder,
        { ...seriesFolder, who_can_see: ['tier:exec'] },
      ]);
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holder(['tier:member']),
      );
      const result = await service.findByChapter('ch-1', 'user-1', undefined, {
        minutes: true,
      });
      expect(result.map((doc) => doc.id)).toEqual(['doc-1']);
    });

    it('answers a single read with a 404 for a member the meeting leaves out, and with no file links for one it invites', async () => {
      invited(false);
      await expect(
        service.findById('doc-minutes', 'ch-1', 'user-1'),
      ).rejects.toBeInstanceOf(NotFoundError);

      invited(true);
      const opened = await service.findById('doc-minutes', 'ch-1', 'user-1');
      expect(opened.downloadUrl).toBeNull();
      expect(opened.forcedDownloadUrl).toBeNull();
      expect(opened.minutes).toEqual(facts);
      expect(
        mockStorageProvider.getSignedInlineAndAttachmentUrls,
      ).not.toHaveBeenCalled();
    });

    it('answers star, pin, move and who-can-see with a 404 for a member the meeting leaves out', async () => {
      invited(false);
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await expect(
        service.setDocumentStarred('user-1', 'ch-1', 'doc-minutes', true),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.setDocumentPinned('doc-minutes', 'ch-1', 'user-1', true),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.updateDocument('doc-minutes', 'ch-1', 'user-1', {
          folder: 'Governance',
        }),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.moveDocuments(['doc-minutes'], 'ch-1', 'user-1', null),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.setDocumentAccess('doc-minutes', 'ch-1', 'user-1', null),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.delete('doc-minutes', 'ch-1', 'user-1'),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(mockStarRepo.add).not.toHaveBeenCalled();
      expect(mockDocumentRepo.setPinnedAt).not.toHaveBeenCalled();
    });

    it("drops a member's star on minutes they can no longer read", async () => {
      invited(false);
      mockStarRepo.findByUser.mockResolvedValue([
        {
          id: 'star-1',
          user_id: 'user-1',
          chapter_id: 'ch-1',
          folder_id: null,
          document_id: 'doc-minutes',
          created_at: '2026-11-20T00:00:00.000Z',
        },
      ]);
      await expect(service.listStars('user-1', 'ch-1')).resolves.toEqual({
        folder_ids: [],
        document_ids: [],
      });
    });

    it('says who among some people sees one file, by its folder and its own list', async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([
        { ...baseFolder, name: 'Rush', who_can_see: ['tier:actives'] },
      ]);
      const file = { ...baseDocument, folder: 'Rush', who_can_see: null };
      const people = [
        {
          user_id: 'brother',
          permissions: new Set<string>(),
          role_ids: [],
          channel_access: holder(['tier:actives']),
        },
        {
          user_id: 'alum',
          permissions: new Set<string>(),
          role_ids: [],
          channel_access: holder(['tier:alumni']),
        },
      ];
      await expect(service.seersOf('ch-1', file, people)).resolves.toEqual(
        new Set(['brother']),
      );
      await expect(
        service.seersOf(
          'ch-1',
          { ...file, who_can_see: ['tier:exec'] },
          people,
        ),
      ).resolves.toEqual(new Set());
    });

    it('is never among the files every reader of a channel can open', async () => {
      await expect(
        service.visibleToAll(
          'ch-1',
          ['doc-minutes'],
          [
            {
              user_id: 'user-1',
              permissions: new Set(['*']),
              role_ids: [],
              channel_access: holder([], true),
            },
          ],
        ),
      ).resolves.toEqual(new Set());
    });

    it("is the minutes' own to rename, delete and say who sees: Documents refuses each", async () => {
      invited(true);
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await expect(
        service.delete('doc-minutes', 'ch-1', 'user-1'),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      expect(mockDocumentRepo.delete).not.toHaveBeenCalled();
      await expect(
        service.updateDocument('doc-minutes', 'ch-1', 'user-1', {
          title: 'Something else',
        }),
      ).rejects.toBeInstanceOf(ConflictError);
      await expect(
        service.setDocumentAccess('doc-minutes', 'ch-1', 'user-1', [
          'tier:exec',
        ]),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(mockDocumentRepo.setWhoCanSee).not.toHaveBeenCalled();
    });

    it('can be starred and pinned by a member the meeting invites', async () => {
      invited(true);
      mockDocumentRepo.setPinnedAt.mockResolvedValue({
        ...minutesRow,
        pinned_at: '2026-11-24T00:00:00.000Z',
      });
      await service.setDocumentStarred('user-1', 'ch-1', 'doc-minutes', true);
      expect(mockStarRepo.add).toHaveBeenCalledWith('user-1', 'ch-1', {
        document_id: 'doc-minutes',
      });
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await expect(
        service.setDocumentPinned('doc-minutes', 'ch-1', 'user-1', true),
      ).resolves.toMatchObject({ id: 'doc-minutes' });
    });

    describe("a repeating meeting's own folder", () => {
      it('shows only to a member who sees something in it, so its name never reaches one the meetings leave out', async () => {
        invited(false);
        const hidden = await service.listFolders('ch-1', 'user-1');
        expect(hidden.map((folder) => folder.name)).toEqual([
          'Governance',
          'Minutes',
        ]);
        expect(mockDocumentRepo.findInFolders).toHaveBeenCalledWith('ch-1', [
          'Minutes / Exec Board',
        ]);

        invited(true);
        const shown = await service.listFolders('ch-1', 'user-1');
        expect(shown.map((folder) => folder.name)).toEqual([
          'Governance',
          'Minutes',
          'Minutes / Exec Board',
        ]);
      });

      it("answers a star or pin on it with a 404, and refuses an upload filed into it, for a member who can't see it", async () => {
        invited(false);
        mockFolderRepo.findById.mockResolvedValue(seriesFolder);
        mockFolderRepo.findByName.mockResolvedValue(seriesFolder);
        await expect(
          service.setFolderStarred('user-1', 'ch-1', 'folder-series', true),
        ).rejects.toBeInstanceOf(NotFoundError);
        await expect(
          service.setFolderPinned('folder-series', 'ch-1', 'user-1', true),
        ).rejects.toBeInstanceOf(NotFoundError);
        await expect(
          service.checkedFiling(
            'ch-1',
            'user-1',
            'Minutes / Exec Board',
            undefined,
          ),
        ).rejects.toBeInstanceOf(NotAllowedError);
      });

      it("keeps the chapter's Minutes folder in view for everyone: its name says nothing", async () => {
        invited(false);
        mockDocumentRepo.findInFolders.mockResolvedValue([]);
        const folders = await service.listFolders('ch-1', 'user-1');
        expect(folders.map((folder) => folder.id)).toContain('folder-minutes');
      });
    });
  });

  describe('a file uploaded to an event (#7974)', () => {
    /** Files uploaded to an event live here, closed to all but the top tier. */
    const eventFolder: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-events',
      name: 'Event files',
      who_can_see: ['tier:president'],
    };
    const budget: ChapterDocument = {
      ...baseDocument,
      id: 'doc-budget',
      title: 'Retreat budget',
      folder: 'Event files',
      uploaded_by: 'user-9',
      event_id: 'event-1',
    };
    const sees = (yes: boolean) =>
      mockEvents.findVisibleByIds.mockResolvedValue(
        yes ? [{ id: 'event-1' }] : [],
      );

    beforeEach(() => {
      mockFolderRepo.findByChapter.mockResolvedValue([baseFolder, eventFolder]);
      mockDocumentRepo.findOpenPastFolder.mockResolvedValue([budget]);
      mockDocumentRepo.findById.mockResolvedValue(budget);
    });

    it("is listed, with its folder, only to a member the event's invite reaches", async () => {
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument, budget]);
      sees(false);
      const hidden = await service.findByChapter('ch-1', 'user-1');
      expect(hidden.map((doc) => doc.id)).toEqual(['doc-1']);
      expect(
        (await service.listFolders('ch-1', 'user-1')).map((f) => f.name),
      ).toEqual(['Governance']);
      await expect(
        service.findById('doc-budget', 'ch-1', 'user-1'),
      ).rejects.toBeInstanceOf(NotFoundError);

      sees(true);
      const shown = await service.findByChapter('ch-1', 'user-1');
      expect(shown.map((doc) => doc.id)).toEqual(['doc-1', 'doc-budget']);
      expect(
        (await service.listFolders('ch-1', 'user-1')).map((f) => f.name),
      ).toEqual(['Governance', 'Event files']);
      expect(mockEvents.findVisibleByIds).toHaveBeenLastCalledWith(
        ['event-1'],
        'ch-1',
        'user-1',
      );
    });

    it('is held to the event when no list is in play at all', async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([
        { ...eventFolder, who_can_see: null },
      ]);
      await expect(
        service.visibleTo('ch-1', 'user-1', [budget]),
      ).resolves.toEqual([]);
    });

    it('says who among some people sees it by the invite, not its folder', async () => {
      const reader = (user_id: string) => ({
        user_id,
        permissions: new Set<string>(),
        role_ids: [],
        channel_access: holder(['tier:actives']),
      });
      mockEvents.visibleToEach.mockResolvedValue(
        new Map([['invited', new Set(['event-1'])]]),
      );
      await expect(
        service.seersOf('ch-1', budget, [
          reader('invited'),
          reader('left-out'),
        ]),
      ).resolves.toEqual(new Set(['invited']));
    });

    it('asks no event for a chapter whose files belong to none', async () => {
      mockDocumentRepo.findByChapter.mockResolvedValue([baseDocument]);
      await service.findByChapter('ch-1', 'user-1');
      expect(mockEvents.findVisibleByIds).not.toHaveBeenCalled();
    });

    it('counts toward having any file only when the event is seen', async () => {
      const facts = {
        id: 'doc-budget',
        folder: null,
        who_can_see: null,
        also_seen_by: null,
        uploaded_by: 'user-9',
        drive_file_id: null,
        drive_link_status: null,
        meeting_id: null,
        event_id: 'event-1',
      };
      mockDocumentRepo.findFilePage
        .mockResolvedValueOnce([facts])
        .mockResolvedValueOnce([]);
      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(false);
      sees(true);
      mockDocumentRepo.findFilePage.mockResolvedValueOnce([facts]);
      await expect(service.hasVisible('ch-1', 'user-1')).resolves.toBe(true);
    });

    it("takes readers, never a list of its own in place of the event's invite", async () => {
      sees(true);
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await expect(
        service.setDocumentAccess('doc-budget', 'ch-1', 'user-1', [
          'tier:exec',
        ]),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(mockDocumentRepo.setWhoCanSee).not.toHaveBeenCalled();
    });

    describe('uploading one', () => {
      const upload = {
        chapter_id: 'ch-1',
        title: 'Retreat budget',
        storage_path: 'chapters/ch-1/documents/doc-1/budget.pdf',
        uploaded_by: 'user-1',
        event_id: 'event-1',
      };
      const mayEdit = () => {
        mockEvents.findById.mockResolvedValue({ id: 'event-1' });
        mockEvents.assertMayUpdate.mockResolvedValue(undefined);
      };

      beforeEach(() => {
        // Whoever edits the event uploads, with no Documents permission.
        mockRbac.getEffectivePermissions.mockResolvedValue(new Set());
        mockDocumentRepo.create.mockResolvedValue({
          ...budget,
          uploaded_by: 'user-1',
        });
      });

      it('files it under the event, in a folder made for the top tier alone', async () => {
        mayEdit();
        mockRbac.getRankContext.mockResolvedValue({
          reach: { rank: 3, wildcard: false },
          roles: [{ id: 'actives', tier_id: null, system_key: 'MEMBER' }],
          tiers: [
            { id: 'exec', position: 1 },
            { id: 'president', position: 0 },
          ],
          positions: new Map(),
        });

        await service.requestUploadUrl(
          {
            chapterId: 'ch-1',
            filename: 'budget.pdf',
            contentType: 'application/pdf',
          },
          'user-1',
          'event-1',
        );
        await service.confirmUpload(upload);

        expect(mockEvents.assertMayUpdate).toHaveBeenCalledWith(
          'event-1',
          'ch-1',
          'user-1',
          { attachments: [] },
        );
        expect(mockFolderRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Event files',
            who_can_see: ['tier:president'],
          }),
        );
        expect(mockDocumentRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            event_id: 'event-1',
            folder: 'Event files',
            who_can_see: null,
          }),
        );
      });

      it("is a 404 for an event the uploader can't see and a 403 for one they can't change, filing nothing", async () => {
        await expect(service.confirmUpload(upload)).rejects.toBeInstanceOf(
          NotFoundError,
        );
        mockEvents.findById.mockResolvedValue({ id: 'event-1' });
        await expect(service.confirmUpload(upload)).rejects.toBeInstanceOf(
          NotAllowedError,
        );
        await expect(
          service.requestUploadUrl(
            {
              chapterId: 'ch-1',
              filename: 'budget.pdf',
              contentType: 'application/pdf',
            },
            'user-1',
            'event-1',
          ),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockDocumentRepo.create).not.toHaveBeenCalled();
        expect(mockFolderRepo.create).not.toHaveBeenCalled();
        expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
      });

      it('takes no folder and no list with an event', async () => {
        mayEdit();
        for (const extra of [
          { folder: 'Governance' },
          { who_can_see: ['tier:exec'] },
        ]) {
          await expect(
            service.confirmUpload({ ...upload, ...extra }),
          ).rejects.toBeInstanceOf(InvalidInputError);
        }
        expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('readers a file adds past its folder (#7890)', () => {
    const exec = {
      ...baseFolder,
      id: 'folder-exec',
      name: 'Exec',
      who_can_see: ['tier:exec'],
    };
    const packet = {
      ...baseDocument,
      id: 'doc-packet',
      folder: 'Exec',
      uploaded_by: 'user-9',
      also_seen_by: ['role:new'],
    };

    beforeEach(() => {
      mockFolderRepo.findByChapter.mockResolvedValue([baseFolder, exec]);
      mockDocumentRepo.findOpenPastFolder.mockResolvedValue([packet]);
    });

    it('opens the file to them, and shows its folder to find it, at Can view with nothing to add', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder(['role:new']));
      await expect(
        service.visibleTo('ch-1', 'user-1', [packet]),
      ).resolves.toHaveLength(1);
      const folders = await service.listFolders('ch-1', 'user-1');
      expect(folders.map((folder) => folder.name)).toEqual([
        'Governance',
        'Exec',
      ]);
      expect(folders.find((folder) => folder.name === 'Exec')).toMatchObject({
        my_level: 'view',
        my_can_add: false,
      });
    });

    it('shows nothing of the folder to a member the file does not add', async () => {
      mockRbac.getChannelAccessHolder.mockResolvedValue(
        holder(['role:alumni']),
      );
      await expect(
        service.visibleTo('ch-1', 'user-1', [packet]),
      ).resolves.toHaveLength(0);
      const folders = await service.listFolders('ch-1', 'user-1');
      expect(folders.map((folder) => folder.name)).toEqual(['Governance']);
    });

    it('is set by whoever may set the file’s list, and none is stored as null', async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        uploaded_by: 'user-1',
      });
      mockDocumentRepo.setAlsoSeenBy.mockImplementation(
        async (id, _chapterId, list) => ({
          ...baseDocument,
          id,
          also_seen_by: list,
        }),
      );
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', {
          also_seen_by: ['ROLE:NEW', 'role:new'],
        }),
      ).resolves.toMatchObject({ also_seen_by: ['role:new'] });
      await service.updateDocument('doc-1', 'ch-1', 'user-1', {
        also_seen_by: [],
      });
      expect(mockDocumentRepo.setAlsoSeenBy).toHaveBeenLastCalledWith(
        'doc-1',
        'ch-1',
        null,
      );
      expect(mockDocumentRepo.updateFiling).not.toHaveBeenCalled();
    });

    it('gives a chapter_docs:manage holder who sees the file only through its added readers no more than Can view', async () => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder(['role:new']));
      mockDocumentRepo.findById.mockResolvedValue(packet);
      await expect(
        service.updateDocument('doc-packet', 'ch-1', 'user-1', {
          also_seen_by: ['role:actives'],
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockDocumentRepo.setAlsoSeenBy).not.toHaveBeenCalled();
    });

    it('writes nothing when the rest of the request is refused', async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        uploaded_by: 'user-1',
      });
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', {
          also_seen_by: ['role:new'],
          title: '   ',
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(mockDocumentRepo.setAlsoSeenBy).not.toHaveBeenCalled();
    });

    it('is refused to a member who neither uploaded the file nor manages its folder', async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        uploaded_by: 'user-9',
      });
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', {
          also_seen_by: ['role:new'],
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockDocumentRepo.setAlsoSeenBy).not.toHaveBeenCalled();
    });
  });

  describe('renaming and moving', () => {
    const driveCopy: ChapterDocument = {
      ...baseDocument,
      id: 'doc-drive',
      drive_file_id: 'drive-1',
    };
    const linked: ChapterDocument = {
      ...baseDocument,
      id: 'doc-linked',
      drive_file_id: 'drive-2',
      drive_link_status: 'active',
    };

    const rush: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-rush',
      name: 'Rush',
    };
    const exec: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-exec',
      name: 'Exec',
      who_can_see: ['tier:exec'],
    };

    beforeEach(() => {
      // The chapter has an open Rush folder and an exec-only Exec folder.
      mockFolderRepo.findByName.mockImplementation(
        async (_chapter: string, name: string) =>
          [rush, exec].find((folder) => folder.name === name) ?? null,
      );
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockDocumentRepo.updateFiling.mockImplementation(
        async (_id, _chapter, patch) => ({ ...baseDocument, ...patch }),
      );
    });

    it('renames its own upload, trimmed', async () => {
      const result = await service.updateDocument('doc-1', 'ch-1', 'user-1', {
        title: '  Bylaws 2026  ',
      });
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        { title: 'Bylaws 2026' },
      );
      expect(result.title).toBe('Bylaws 2026');
    });

    it('moves a file into another folder', async () => {
      await service.updateDocument('doc-1', 'ch-1', 'user-1', {
        folder: ' Rush ',
      });
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        { folder: 'Rush' },
      );
    });

    it("makes a folder the chapter doesn't have yet, for someone who can upload", async () => {
      // Their own upload stays theirs to move after they lose upload.
      mockRbac.getEffectivePermissions.mockResolvedValue([]);
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', { folder: 'Formal' }),
      ).rejects.toThrow('Only someone who can upload files');
      expect(mockFolderRepo.create).not.toHaveBeenCalled();

      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await service.updateDocument('doc-1', 'ch-1', 'user-1', {
        folder: 'Formal',
      });
      expect(mockFolderRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ chapter_id: 'ch-1', name: 'Formal' }),
      );
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        { folder: 'Formal' },
      );
    });

    it("refuses to take an upload out of a folder its uploader can't see", async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        folder: 'Exec',
      });
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', { folder: null }),
      ).rejects.toThrow("You can't move a file out of a folder you can't see");
      expect(mockDocumentRepo.updateFiling).not.toHaveBeenCalled();
    });

    it('moves a file out of every folder with null', async () => {
      await service.updateDocument('doc-1', 'ch-1', 'user-1', {
        folder: null,
      });
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        { folder: null },
      );
      expect(mockFolderRepo.create).not.toHaveBeenCalled();
    });

    it('writes nothing when nothing changes', async () => {
      const result = await service.updateDocument('doc-1', 'ch-1', 'user-1', {
        title: 'Bylaws 2025',
        folder: 'Governance',
      });
      expect(result).toBe(baseDocument);
      expect(mockDocumentRepo.updateFiling).not.toHaveBeenCalled();
    });

    it('refuses an empty change and an empty name', async () => {
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', {}),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', { title: '   ' }),
      ).rejects.toThrow('A file needs a name');
    });

    it("lets someone who manages documents refile another member's upload", async () => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await service.updateDocument('doc-1', 'ch-1', 'user-2', {
        folder: 'Rush',
      });
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalled();
    });

    it("refuses another member's upload to someone who doesn't manage documents", async () => {
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-2', { title: 'Mine' }),
      ).rejects.toThrow('Only whoever uploaded a file');
      expect(mockDocumentRepo.updateFiling).not.toHaveBeenCalled();
    });

    it('refuses a copy from the Google Drive folder, even to its connector', async () => {
      mockDocumentRepo.findById.mockResolvedValue(driveCopy);
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await expect(
        service.updateDocument('doc-drive', 'ch-1', 'user-1', {
          folder: 'Rush',
        }),
      ).rejects.toThrow(ConflictError);
      expect(mockDocumentRepo.updateFiling).not.toHaveBeenCalled();
    });

    it("takes a linked file's own name sent back, spaces and all, as no rename", async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...linked,
        title: 'Plan ',
      });
      await service.updateDocument('doc-linked', 'ch-1', 'user-1', {
        title: 'Plan ',
        folder: 'Rush',
      });
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
        'doc-linked',
        'ch-1',
        { folder: 'Rush' },
      );
    });

    it("keeps Drive's name on a linked file but lets it move", async () => {
      mockDocumentRepo.findById.mockResolvedValue(linked);
      await expect(
        service.updateDocument('doc-linked', 'ch-1', 'user-1', {
          title: 'Renamed',
        }),
      ).rejects.toThrow('Rename it in Drive');
      await service.updateDocument('doc-linked', 'ch-1', 'user-1', {
        folder: 'Rush',
      });
      expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
        'doc-linked',
        'ch-1',
        { folder: 'Rush' },
      );
    });

    it("answers 404 for a file the member can't see", async () => {
      mockFolderRepo.findByChapter.mockResolvedValue([
        { ...baseFolder, who_can_see: ['tier:exec'] },
      ]);
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder());
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        uploaded_by: 'user-2',
      });
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', { title: 'X' }),
      ).rejects.toThrow(NotFoundError);
    });

    it("refuses a move into a folder the member can't see", async () => {
      await expect(
        service.updateDocument('doc-1', 'ch-1', 'user-1', { folder: 'Exec' }),
      ).rejects.toThrow("You can't file into that folder");
      expect(mockDocumentRepo.updateFiling).not.toHaveBeenCalled();
    });

    describe('many at once', () => {
      const second: ChapterDocument = { ...baseDocument, id: 'doc-2' };

      beforeEach(() => {
        mockDocumentRepo.moveMany.mockImplementation(
          async (ids, _chapter, folder) =>
            ids.map((id) => ({ ...baseDocument, id, folder })),
        );
      });

      it('moves every file, once each', async () => {
        mockDocumentRepo.findByIds.mockResolvedValue([baseDocument, second]);
        const moved = await service.moveDocuments(
          ['doc-1', 'doc-2', 'doc-1'],
          'ch-1',
          'user-1',
          'Rush',
        );
        expect(mockDocumentRepo.moveMany).toHaveBeenCalledWith(
          ['doc-1', 'doc-2'],
          'ch-1',
          'Rush',
        );
        expect(moved.map((doc) => doc.folder)).toEqual(['Rush', 'Rush']);
      });

      it('moves none when one is missing or hidden', async () => {
        mockDocumentRepo.findByIds.mockResolvedValue([baseDocument]);
        await expect(
          service.moveDocuments(['doc-1', 'doc-2'], 'ch-1', 'user-1', 'Rush'),
        ).rejects.toThrow(NotFoundError);
        expect(mockDocumentRepo.moveMany).not.toHaveBeenCalled();
      });

      it("moves none when one is there but the member can't see it", async () => {
        mockFolderRepo.findByChapter.mockResolvedValue([
          { ...baseFolder, who_can_see: ['tier:exec'] },
        ]);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holder());
        mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
        mockDocumentRepo.findByIds.mockResolvedValue([
          baseDocument,
          { ...second, uploaded_by: 'user-2' },
        ]);
        await expect(
          service.moveDocuments(['doc-1', 'doc-2'], 'ch-1', 'user-1', 'Rush'),
        ).rejects.toThrow(NotFoundError);
        expect(mockDocumentRepo.moveMany).not.toHaveBeenCalled();
      });

      it("moves none into a folder the member can't see", async () => {
        mockDocumentRepo.findByIds.mockResolvedValue([baseDocument, second]);
        await expect(
          service.moveDocuments(['doc-1', 'doc-2'], 'ch-1', 'user-1', 'Exec'),
        ).rejects.toThrow("You can't file into that folder");
        expect(mockDocumentRepo.moveMany).not.toHaveBeenCalled();
      });

      it('moves none when one comes from the Google Drive folder', async () => {
        mockDocumentRepo.findByIds.mockResolvedValue([baseDocument, driveCopy]);
        await expect(
          service.moveDocuments(
            ['doc-1', 'doc-drive'],
            'ch-1',
            'user-1',
            'Rush',
          ),
        ).rejects.toThrow(ConflictError);
        expect(mockDocumentRepo.moveMany).not.toHaveBeenCalled();
      });

      it("needs Manage documents once any file is someone else's", async () => {
        mockDocumentRepo.findByIds.mockResolvedValue([
          baseDocument,
          { ...second, uploaded_by: 'user-2' },
        ]);
        await expect(
          service.moveDocuments(['doc-1', 'doc-2'], 'ch-1', 'user-1', null),
        ).rejects.toThrow('Only whoever uploaded a file');
        mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
        await service.moveDocuments(['doc-1', 'doc-2'], 'ch-1', 'user-1', null);
        expect(mockDocumentRepo.moveMany).toHaveBeenCalledWith(
          ['doc-1', 'doc-2'],
          'ch-1',
          null,
        );
      });
    });
  });

  describe('a new version (#6055)', () => {
    const NEW_PATH =
      'chapters/ch-1/documents/0b6f6a52-6d0a-4b8e-9d55-4c1c5a1f2e33/bylaws-v2.docx';
    const DOCX =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const version = {
      storage_path: NEW_PATH,
      content_type: DOCX,
      byte_size: 2048,
    };
    const ticket = { filename: 'bylaws-v2.docx', contentType: DOCX };

    beforeEach(() => {
      mockDocumentRepo.findById.mockResolvedValue(baseDocument);
      mockDocumentRepo.replaceFile.mockImplementation(
        async (_id, _chapter, _current, file) => ({ ...baseDocument, ...file }),
      );
      mockStorageProvider.deleteFiles.mockResolvedValue(undefined);
      mockStorageProvider.listFiles.mockResolvedValue([NEW_PATH]);
    });

    it('puts the new file in place on the same row and deletes the old one', async () => {
      const result = await service.replaceFile(
        'doc-1',
        'ch-1',
        'user-1',
        version,
      );
      expect(mockDocumentRepo.replaceFile).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        baseDocument.storage_path,
        { storage_path: NEW_PATH, content_type: DOCX, byte_size: 2048 },
      );
      // Same id, title, folder and list: only the file changed.
      expect(result).toMatchObject({
        id: 'doc-1',
        title: baseDocument.title,
        folder: baseDocument.folder,
        who_can_see: baseDocument.who_can_see,
        storage_path: NEW_PATH,
        content_type: DOCX,
      });
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      expect(mockStorageProvider.deleteFiles).toHaveBeenCalledWith(
        'documents',
        [
          'chapters/ch-1/documents/doc-1/bylaws.pdf',
          'chapters/ch-1/documents/doc-1/preview/bylaws.pdf.pdf',
        ],
      );
    });

    it("lets someone who manages documents replace another member's upload", async () => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      await service.replaceFile('doc-1', 'ch-1', 'user-officer', version);
      expect(mockDocumentRepo.replaceFile).toHaveBeenCalled();
    });

    it('refuses anyone else, before a link is minted or a file is touched', async () => {
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-2', version),
      ).rejects.toThrow(NotAllowedError);
      await expect(
        service.requestVersionUploadUrl('doc-1', 'ch-1', 'user-2', ticket),
      ).rejects.toThrow(NotAllowedError);
      expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it.each([
      ['a copy from the Drive folder', { drive_file_id: 'drive-1' }],
      [
        'a file added by its Drive link',
        { drive_file_id: 'drive-2', drive_link_status: 'active' as const },
      ],
    ])('refuses %s, even to whoever manages documents', async (_name, over) => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      mockDocumentRepo.findById.mockResolvedValue({ ...baseDocument, ...over });
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toThrow('Change it in Google Drive');
      await expect(
        service.requestVersionUploadUrl('doc-1', 'ch-1', 'user-1', ticket),
      ).rejects.toThrow(ConflictError);
      expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
    });

    it("refuses a meeting's minutes", async () => {
      mockRbac.getEffectivePermissions.mockResolvedValue(MANAGES);
      mockMeetings.readablePosted.mockResolvedValue(
        new Map([['mtg-1', { event_name: 'Chapter' }]]),
      );
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        storage_path: null,
        uploaded_by: null,
        meeting_id: 'mtg-1',
      });
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toThrow(ConflictError);
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
    });

    it('checks the new file as an upload is checked', async () => {
      await expect(
        service.requestVersionUploadUrl('doc-1', 'ch-1', 'user-1', {
          filename: 'logo.svg',
          contentType: 'image/svg+xml',
        }),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', {
          ...version,
          content_type: 'text/html',
        }),
      ).rejects.toThrow('is not allowed');
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', {
          ...version,
          storage_path: 'chapters/ch-2/documents/x/bylaws.pdf',
        }),
      ).rejects.toThrow('within the chapter documents folder');
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
    });

    it('mints a link in the chapter for a file the caller may replace', async () => {
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://storage.supabase.co/upload/signed',
      );
      const minted = await service.requestVersionUploadUrl(
        'doc-1',
        'ch-1',
        'user-1',
        { ...ticket, sizeBytes: 2048 },
      );
      expect(minted.storagePath).toMatch(
        /^chapters\/ch-1\/documents\/[0-9a-f-]{36}\/bylaws-v2\.docx$/,
      );
    });

    it('answers a retry of the version already in place with the row, unchanged', async () => {
      mockDocumentRepo.findById.mockResolvedValue({
        ...baseDocument,
        storage_path: NEW_PATH,
      });
      const result = await service.replaceFile(
        'doc-1',
        'ch-1',
        'user-1',
        version,
      );
      expect(result.storage_path).toBe(NEW_PATH);
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('refuses a path another row files, which would put two rows on one object', async () => {
      mockDocumentRepo.findByStoragePath.mockResolvedValue({
        ...baseDocument,
        id: 'doc-2',
        storage_path: NEW_PATH,
      });
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toThrow(ConflictError);
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
    });

    it("strips a photo version's location before the row moves onto it (#6470)", async () => {
      const photo =
        'chapters/ch-1/documents/0b6f6a52-6d0a-4b8e-9d55-4c1c5a1f2e33/scan.jpg';
      mockStorageProvider.listFiles.mockResolvedValue([photo]);
      mockStorageProvider.downloadFile = downloadsGeotaggedPhoto();

      await service.replaceFile('doc-1', 'ch-1', 'user-1', {
        storage_path: photo,
        content_type: 'image/jpeg',
      });

      expect(mockStorageProvider.uploadFile).toHaveBeenCalledWith(
        'documents',
        photo,
        CLEAN_PHOTO,
        'image/jpeg',
      );
      expect(
        mockStorageProvider.uploadFile.mock.invocationCallOrder[0],
      ).toBeLessThan(mockDocumentRepo.replaceFile.mock.invocationCallOrder[0]);
    });

    it("never rewrites another row's object it refuses to take (#6470)", async () => {
      const photo =
        'chapters/ch-1/documents/0b6f6a52-6d0a-4b8e-9d55-4c1c5a1f2e33/scan.jpg';
      mockStorageProvider.listFiles.mockResolvedValue([photo]);
      mockStorageProvider.downloadFile = downloadsGeotaggedPhoto();
      mockDocumentRepo.findByStoragePath.mockResolvedValue({
        ...baseDocument,
        id: 'doc-2',
        storage_path: photo,
      });

      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', {
          storage_path: photo,
          content_type: 'image/jpeg',
        }),
      ).rejects.toThrow(ConflictError);
      expect(mockStorageProvider.uploadFile).not.toHaveBeenCalled();
    });

    it('keeps the old file when another version landed first', async () => {
      mockDocumentRepo.replaceFile.mockResolvedValue(null);
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toThrow('uploaded a new version first');
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('refuses a minted path nothing was uploaded to, and keeps the old file', async () => {
      mockStorageProvider.listFiles.mockResolvedValue([]);
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toThrow(InvalidInputError);
      expect(mockStorageProvider.listFiles).toHaveBeenCalledWith(
        'documents',
        NEW_PATH.slice(0, NEW_PATH.lastIndexOf('/')),
      );
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('answers 404 when the document was deleted while the version uploaded', async () => {
      mockDocumentRepo.replaceFile.mockResolvedValue(null);
      mockDocumentRepo.findById
        .mockResolvedValueOnce(baseDocument)
        .mockResolvedValueOnce(null);
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toThrow(NotFoundError);
      expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
    });

    it('still answers with the new version when the old file will not delete', async () => {
      mockStorageProvider.deleteFiles.mockRejectedValue(
        new Error('storage down'),
      );
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).resolves.toMatchObject({ id: 'doc-1', storage_path: NEW_PATH });
    });
  });

  // #6449 item 6: Can view, Can edit and Can manage on a folder. Until then
  // the routes' `chapter_docs:upload` and `chapter_docs:manage` decorators
  // refused everyone else before the service ran; a level is a folder's, so
  // the service is the only gate now and these are what hold it.
  describe('folder levels (#6449)', () => {
    const rush: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-rush',
      name: 'Rush',
      can_edit: ['role:rush-chair'],
      can_manage: ['role:vp'],
    };
    const open: ChapterDocumentFolder = {
      ...baseFolder,
      id: 'folder-open',
      name: 'Open',
    };
    const theirs = {
      ...baseDocument,
      folder: 'Rush',
      uploaded_by: 'user-9',
    };
    const PATH =
      'chapters/ch-1/documents/0b6f6a52-6d0a-4b8e-9d55-4c1c5a1f2e33/flyer.pdf';
    const upload = (folder: string | null) => ({
      chapter_id: 'ch-1',
      title: 'Flyer',
      folder,
      storage_path: PATH,
      uploaded_by: 'user-1',
    });
    const ticket = { filename: 'flyer.pdf', contentType: 'application/pdf' };
    const version = { storage_path: PATH, content_type: 'application/pdf' };

    /** Who is calling: what they hold chapter-wide, and on lists. */
    const callerHolds = (permissions: string[], entries: string[] = []) => {
      mockRbac.getEffectivePermissions.mockResolvedValue(permissions);
      mockRbac.getChannelAccessHolder.mockResolvedValue(holder(entries));
    };
    const plainMember = () => callerHolds(['members:view']);
    const editor = () => callerHolds(['members:view'], ['role:rush-chair']);
    const manager = () => callerHolds(['members:view'], ['role:vp']);

    let folders: ChapterDocumentFolder[];

    beforeEach(() => {
      folders = [rush, open];
      mockFolderRepo.findByChapter.mockImplementation(async () => folders);
      mockFolderRepo.findById.mockImplementation(
        async (id: string) =>
          folders.find((folder) => folder.id === id) ?? null,
      );
      mockFolderRepo.findByName.mockImplementation(
        async (_chapter: string, name: string) =>
          folders.find((folder) => folder.name === name) ?? null,
      );
      mockFolderRepo.create.mockImplementation(async (row) => ({
        ...baseFolder,
        id: 'folder-new',
        ...row,
      }));
      mockFolderRepo.createInside.mockImplementation(
        async (parentId: string, _chapter: string, name: string) => {
          const parent = folders.find((folder) => folder.id === parentId);
          return parent
            ? {
                status: 'created',
                folder: {
                  ...parent,
                  id: 'folder-new',
                  name: `${parent.name} / ${name}`,
                },
              }
            : { status: 'missing' };
        },
      );
      mockFolderRepo.rename.mockImplementation(
        async (_id: string, _chapter: string, name: string) => ({
          ...rush,
          name,
        }),
      );
      mockFolderRepo.setPinnedAt.mockImplementation(
        async (_id: string, _chapter: string, pinned_at: string | null) => ({
          ...rush,
          pinned_at,
        }),
      );
      mockDocumentRepo.findById.mockResolvedValue(theirs);
      mockDocumentRepo.findByIds.mockResolvedValue([theirs]);
      mockDocumentRepo.create.mockImplementation(async (row) => ({
        ...baseDocument,
        ...row,
      }));
      mockDocumentRepo.updateFiling.mockImplementation(
        async (_id, _chapter, patch) => ({ ...theirs, ...patch }),
      );
      mockDocumentRepo.moveMany.mockResolvedValue([]);
      mockDocumentRepo.setPinnedAt.mockImplementation(
        async (_id, _chapter, pinned_at) => ({ ...theirs, pinned_at }),
      );
      mockDocumentRepo.setWhoCanSee.mockImplementation(
        async (_id, _chapter, who_can_see) => ({ ...theirs, who_can_see }),
      );
      mockDocumentRepo.replaceFile.mockImplementation(
        async (_id, _chapter, _current, file) => ({ ...theirs, ...file }),
      );
      mockStorageProvider.getSignedUploadUrl.mockResolvedValue(
        'https://signed',
      );
      mockStorageProvider.listFiles.mockResolvedValue([PATH]);
      mockStorageProvider.deleteFiles.mockResolvedValue(undefined);
    });

    describe('what the folder list says of the caller', () => {
      const levels = async () =>
        (await service.listFolders('ch-1', 'user-1')).map((folder) => [
          folder.name,
          folder.my_level,
          folder.my_can_add,
        ]);

      it("is each folder's level for them, and whether they may add there", async () => {
        plainMember();
        await expect(levels()).resolves.toEqual([
          ['Rush', 'view', false],
          ['Open', 'view', false],
        ]);
        editor();
        await expect(levels()).resolves.toEqual([
          ['Rush', 'edit', true],
          ['Open', 'view', false],
        ]);
        manager();
        await expect(levels()).resolves.toEqual([
          ['Rush', 'manage', true],
          ['Open', 'view', false],
        ]);
      });

      it('is Can manage everywhere they see for chapter_docs:manage, and adding everywhere for chapter_docs:upload', async () => {
        callerHolds(MANAGES);
        await expect(levels()).resolves.toEqual([
          ['Rush', 'manage', true],
          ['Open', 'manage', true],
        ]);
        callerHolds(UPLOADS);
        await expect(levels()).resolves.toEqual([
          ['Rush', 'view', true],
          ['Open', 'view', true],
        ]);
      });

      it('reads no holder while no folder gives a level, which is every chapter until one is set', async () => {
        folders = [open];
        plainMember();
        await expect(levels()).resolves.toEqual([['Open', 'view', false]]);
        expect(mockRbac.getChannelAccessHolder).not.toHaveBeenCalled();
      });
    });

    // The whole surface the decorators used to hold shut.
    describe('a member with neither permission and no level', () => {
      const writes: [string, () => Promise<unknown>][] = [
        [
          'mints an upload link',
          () =>
            service.requestUploadUrl(
              { chapterId: 'ch-1', ...ticket },
              'user-1',
            ),
        ],
        [
          'mints upload links',
          () => service.requestUploadUrls('ch-1', [ticket], 'user-1'),
        ],
        ['files into a folder', () => service.confirmUpload(upload('Rush'))],
        ['files at the top level', () => service.confirmUpload(upload(null))],
        [
          'files into a new folder',
          () => service.confirmUpload(upload('Formal')),
        ],
        [
          "renames someone's file",
          () =>
            service.updateDocument('doc-1', 'ch-1', 'user-1', { title: 'X' }),
        ],
        [
          "moves someone's file",
          () => service.moveDocuments(['doc-1'], 'ch-1', 'user-1', 'Open'),
        ],
        ['deletes a file', () => service.delete('doc-1', 'ch-1', 'user-1')],
        [
          'mints a new version link',
          () =>
            service.requestVersionUploadUrl('doc-1', 'ch-1', 'user-1', ticket),
        ],
        [
          'puts a new version in place',
          () => service.replaceFile('doc-1', 'ch-1', 'user-1', version),
        ],
        [
          "sets who sees someone's file",
          () => service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null),
        ],
        [
          'pins a file',
          () => service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true),
        ],
        [
          'unpins a file',
          () => service.setDocumentPinned('doc-1', 'ch-1', 'user-1', false),
        ],
        [
          'pins a folder',
          () => service.setFolderPinned('folder-rush', 'ch-1', 'user-1', true),
        ],
        [
          'renames a folder',
          () =>
            service.updateFolder('folder-rush', 'ch-1', 'user-1', {
              name: 'Recruitment',
            }),
        ],
        [
          "sets a folder's who can see",
          () =>
            service.updateFolder('folder-rush', 'ch-1', 'user-1', {
              who_can_see: null,
            }),
        ],
        [
          'deletes a folder',
          () => service.deleteFolder('folder-rush', 'ch-1', 'user-1'),
        ],
        [
          "saves a folder's lists",
          () =>
            service.setFolderAccess('folder-rush', 'ch-1', 'user-1', {
              who_can_see: null,
              can_edit: [],
              can_manage: [],
            }),
        ],
        [
          'makes a folder at the top level',
          () => service.createFolder('ch-1', 'Formal', undefined, 'user-1'),
        ],
        [
          'makes a folder inside another',
          () =>
            service.createFolder(
              'ch-1',
              'Flyers',
              undefined,
              'user-1',
              undefined,
              'folder-rush',
            ),
        ],
        [
          'reads the list picker',
          () => service.accessOptions('ch-1', 'user-1'),
        ],
      ];

      it.each(writes)('is refused when it %s', async (_what, write) => {
        plainMember();
        await expect(write()).rejects.toBeInstanceOf(NotAllowedError);
        for (const write of [
          mockDocumentRepo.create,
          mockDocumentRepo.delete,
          mockDocumentRepo.setPinnedAt,
          mockDocumentRepo.setWhoCanSee,
          mockDocumentRepo.updateFiling,
          mockDocumentRepo.moveMany,
          mockDocumentRepo.replaceFile,
          mockFolderRepo.create,
          mockFolderRepo.update,
          mockFolderRepo.rename,
          mockFolderRepo.deleteMovingDocuments,
          mockFolderRepo.setPinnedAt,
          mockFolderRepo.setAccess,
          mockFolderRepo.createInside,
        ]) {
          expect(write).not.toHaveBeenCalled();
        }
        expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
        expect(mockStorageProvider.deleteFiles).not.toHaveBeenCalled();
      });

      // Deleting and pinning were never a file's uploader's own, and a level
      // doesn't make them so.
      it('is refused deleting or pinning their own upload', async () => {
        plainMember();
        mockDocumentRepo.findById.mockResolvedValue({
          ...theirs,
          uploaded_by: 'user-1',
        });
        await expect(
          service.delete('doc-1', 'ch-1', 'user-1'),
        ).rejects.toBeInstanceOf(NotAllowedError);
        await expect(
          service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true),
        ).rejects.toBeInstanceOf(NotAllowedError);
      });
    });

    describe('Can edit', () => {
      beforeEach(editor);

      it('adds a file to the folder without chapter_docs:upload', async () => {
        await expect(
          service.requestUploadUrl({ chapterId: 'ch-1', ...ticket }, 'user-1'),
        ).resolves.toMatchObject({ signedUrl: 'https://signed' });
        await service.confirmUpload(upload('Rush'));
        expect(mockDocumentRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ folder: 'Rush', uploaded_by: 'user-1' }),
        );
      });

      it('adds nothing at the top level, to a new folder, or to a folder they only view', async () => {
        for (const folder of [null, 'Formal', 'Open']) {
          await expect(
            service.confirmUpload(upload(folder)),
          ).rejects.toBeInstanceOf(NotAllowedError);
        }
        expect(mockDocumentRepo.create).not.toHaveBeenCalled();
        expect(mockFolderRepo.create).not.toHaveBeenCalled();
      });

      it("renames and deletes someone else's file there, and gives it a new version", async () => {
        await service.updateDocument('doc-1', 'ch-1', 'user-1', {
          title: 'Fall flyer',
        });
        expect(mockDocumentRepo.updateFiling).toHaveBeenCalledWith(
          'doc-1',
          'ch-1',
          { title: 'Fall flyer' },
        );
        await service.replaceFile('doc-1', 'ch-1', 'user-1', version);
        expect(mockDocumentRepo.replaceFile).toHaveBeenCalled();
        await service.delete('doc-1', 'ch-1', 'user-1');
        expect(mockDocumentRepo.delete).toHaveBeenCalledWith('doc-1', 'ch-1');
      });

      // The move adds a file to the folder it enters, so it takes what
      // adding there takes; otherwise Can edit in one folder would file
      // into every folder its holder sees.
      it("moves someone else's file only into a folder they can also add to", async () => {
        await expect(
          service.moveDocuments(['doc-1'], 'ch-1', 'user-1', 'Open'),
        ).rejects.toThrow("You can't file into that folder");
        await expect(
          service.moveDocuments(['doc-1'], 'ch-1', 'user-1', null),
        ).rejects.toBeInstanceOf(NotAllowedError);
        await expect(
          service.moveDocuments(['doc-1'], 'ch-1', 'user-1', 'Formal'),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(mockDocumentRepo.moveMany).not.toHaveBeenCalled();

        folders = [rush, { ...open, can_edit: ['role:rush-chair'] }];
        await service.moveDocuments(['doc-1'], 'ch-1', 'user-1', 'Open');
        expect(mockDocumentRepo.moveMany).toHaveBeenCalledWith(
          ['doc-1'],
          'ch-1',
          'Open',
        );
      });

      it('still moves their own upload anywhere they see, as before', async () => {
        mockDocumentRepo.findByIds.mockResolvedValue([
          { ...theirs, uploaded_by: 'user-1' },
        ]);
        await service.moveDocuments(['doc-1'], 'ch-1', 'user-1', 'Open');
        expect(mockDocumentRepo.moveMany).toHaveBeenCalled();
      });

      it('pins nothing and changes no list or folder: those are Can manage', async () => {
        const refused = [
          () => service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true),
          () => service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null),
          () =>
            service.updateDocument('doc-1', 'ch-1', 'user-1', {
              also_seen_by: ['role:new'],
            }),
          () => service.setFolderPinned('folder-rush', 'ch-1', 'user-1', true),
          () =>
            service.updateFolder('folder-rush', 'ch-1', 'user-1', {
              name: 'Recruitment',
            }),
          () => service.deleteFolder('folder-rush', 'ch-1', 'user-1'),
          () =>
            service.setFolderAccess('folder-rush', 'ch-1', 'user-1', {
              who_can_see: null,
              can_edit: [],
              can_manage: ['role:rush-chair'],
            }),
        ];
        for (const write of refused) {
          await expect(write()).rejects.toBeInstanceOf(NotAllowedError);
        }
        expect(mockFolderRepo.setAccess).not.toHaveBeenCalled();
        expect(mockDocumentRepo.setAlsoSeenBy).not.toHaveBeenCalled();
      });

      describe('a folder inside the folder', () => {
        const inside = (name: string, id = 'folder-rush', list?: string[]) =>
          service.createFolder('ch-1', name, 7, 'user-1', list, id);

        it("is named under it and starts with its three lists, at the end of the chapter's order", async () => {
          folders = [
            {
              ...rush,
              who_can_see: ['role:rush-chair', 'role:vp'],
              sort_order: 3,
            },
          ];
          mockRbac.getChannelAccessHolder.mockResolvedValue(
            holder(['role:rush-chair']),
          );
          const made = await inside(' Flyers ');
          // The database names it under the parent and copies the parent's
          // lists under its lock (`create_document_folder_inside`); the 7
          // they sent is dropped, since the order is chapter_docs:manage's.
          expect(mockFolderRepo.createInside).toHaveBeenCalledWith(
            'folder-rush',
            'ch-1',
            'Flyers',
            null,
            DOCUMENT_FOLDER_NAME_MAX,
          );
          expect(mockFolderRepo.create).not.toHaveBeenCalled();
          expect(made).toMatchObject({ my_level: 'edit', my_can_add: true });
        });

        it('is refused in a folder they only view, a Drive folder, with a list of its own, or past the name limit', async () => {
          await expect(inside('Flyers', 'folder-open')).rejects.toBeInstanceOf(
            NotAllowedError,
          );
          await expect(
            inside('Flyers', 'folder-rush', ['role:vp']),
          ).rejects.toBeInstanceOf(InvalidInputError);
          await expect(
            inside('x'.repeat(DOCUMENT_FOLDER_NAME_MAX - 6)),
          ).rejects.toThrow('That name is too long');
          folders = [{ ...rush, drive_folder_id: 'drive-1' }];
          await expect(inside('Flyers')).rejects.toBeInstanceOf(ConflictError);
          expect(mockFolderRepo.createInside).not.toHaveBeenCalled();
        });

        it('answers what the database found when the parent moved under it: gone, renamed past the limit, or the name taken', async () => {
          mockFolderRepo.createInside.mockResolvedValueOnce({
            status: 'missing',
          });
          await expect(inside('Flyers')).rejects.toBeInstanceOf(NotFoundError);
          mockFolderRepo.createInside.mockResolvedValueOnce({
            status: 'too_long',
            parent_name: 'Recruitment and rush',
          });
          await expect(inside('Flyers')).rejects.toThrow(
            'That name is too long inside "Recruitment and rush"',
          );
          mockFolderRepo.createInside.mockRejectedValueOnce(
            Object.assign(new Error('dup'), { code: '23505' }),
          );
          await expect(inside('Flyers')).rejects.toBeInstanceOf(ConflictError);
        });

        it("answers 404 for a folder they can't see", async () => {
          folders = [{ ...rush, who_can_see: ['tier:exec'] }];
          await expect(inside('Flyers')).rejects.toBeInstanceOf(NotFoundError);
        });
      });
    });

    describe('Can manage', () => {
      beforeEach(manager);

      it('pins the folder and a file in it', async () => {
        await expect(
          service.setFolderPinned('folder-rush', 'ch-1', 'user-1', true),
        ).resolves.toMatchObject({ my_level: 'manage' });
        expect(mockFolderRepo.setPinnedAt).toHaveBeenCalled();
        await service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true);
        expect(mockDocumentRepo.setPinnedAt).toHaveBeenCalled();
      });

      it("sets who sees someone else's file there", async () => {
        await service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null);
        expect(mockDocumentRepo.setWhoCanSee).toHaveBeenCalledWith(
          'doc-1',
          'ch-1',
          null,
        );
      });

      it('renames and deletes the folder, but leaves the chapter order to chapter_docs:manage', async () => {
        await service.updateFolder('folder-rush', 'ch-1', 'user-1', {
          name: 'Recruitment',
        });
        expect(mockFolderRepo.rename).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
          'Recruitment',
        );
        await expect(
          service.updateFolder('folder-rush', 'ch-1', 'user-1', {
            sort_order: 0,
          }),
        ).rejects.toThrow('reorder folders');
        expect(mockFolderRepo.update).not.toHaveBeenCalled();
        await service.deleteFolder('folder-rush', 'ch-1', 'user-1');
        expect(mockFolderRepo.deleteMovingDocuments).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
        );
      });

      it('manages nothing in a folder that only lets them view', async () => {
        await expect(
          service.setFolderPinned('folder-open', 'ch-1', 'user-1', true),
        ).rejects.toBeInstanceOf(NotAllowedError);
      });
    });

    // Until #6449 `chapter_docs:manage` alone could not upload. It is Can
    // manage wherever its holder sees now, and Can manage adds.
    it('lets chapter_docs:manage add to a folder the chapter has, and nowhere else without upload', async () => {
      callerHolds(MANAGES);
      await service.confirmUpload(upload('Open'));
      expect(mockDocumentRepo.create).toHaveBeenCalledTimes(1);
      await expect(service.confirmUpload(upload(null))).rejects.toBeInstanceOf(
        NotAllowedError,
      );
      await expect(
        service.confirmUpload(upload('Formal')),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    // The picker was open to either permission before #6449, and a manager
    // sets a new top-level folder's list, or a Drive connection's, in a
    // chapter with no folder they can add to.
    it('still offers the list picker to chapter_docs:manage alone, with no folder in sight', async () => {
      folders = [];
      mockRbac.getRankContext.mockResolvedValue({
        reach: {
          rank: 1,
          wildcard: false,
          permissions: new Set(),
          memberId: 'm',
        },
        tiers: [],
        roles: [],
        positions: new Map(),
      });
      callerHolds(MANAGES);
      await expect(
        service.accessOptions('ch-1', 'user-1'),
      ).resolves.toMatchObject({ options: [] });
      plainMember();
      await expect(
        service.accessOptions('ch-1', 'user-1'),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    // Storing a new file is an upload. The routes' permission held this
    // until #6449; the service holds it alone now.
    it('gives an uploader who has lost chapter_docs:upload no new version of their own file', async () => {
      plainMember();
      mockDocumentRepo.findById.mockResolvedValue({
        ...theirs,
        uploaded_by: 'user-1',
      });
      await expect(
        service.requestVersionUploadUrl('doc-1', 'ch-1', 'user-1', ticket),
      ).rejects.toBeInstanceOf(NotAllowedError);
      await expect(
        service.replaceFile('doc-1', 'ch-1', 'user-1', version),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(mockDocumentRepo.replaceFile).not.toHaveBeenCalled();

      callerHolds(UPLOADS);
      await service.replaceFile('doc-1', 'ch-1', 'user-1', version);
      expect(mockDocumentRepo.replaceFile).toHaveBeenCalled();
    });

    // The top level has no folder to hold a level in. With the routes'
    // permissions gone, this is all that keeps a member who edits or manages
    // one folder from changing a file that sits outside every folder.
    it("leaves someone else's top-level file to chapter_docs:manage, whatever level the caller holds elsewhere", async () => {
      const loose = { ...theirs, folder: null };
      mockDocumentRepo.findById.mockResolvedValue(loose);
      mockDocumentRepo.findByIds.mockResolvedValue([loose]);
      const writes = [
        () => service.updateDocument('doc-1', 'ch-1', 'user-1', { title: 'X' }),
        () => service.moveDocuments(['doc-1'], 'ch-1', 'user-1', 'Rush'),
        () => service.delete('doc-1', 'ch-1', 'user-1'),
        () => service.replaceFile('doc-1', 'ch-1', 'user-1', version),
        () => service.setDocumentAccess('doc-1', 'ch-1', 'user-1', null),
        () => service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true),
      ];
      for (const who of [editor, manager]) {
        who();
        for (const write of writes) {
          await expect(write()).rejects.toBeInstanceOf(NotAllowedError);
        }
      }
      for (const write of [
        mockDocumentRepo.updateFiling,
        mockDocumentRepo.moveMany,
        mockDocumentRepo.delete,
        mockDocumentRepo.replaceFile,
        mockDocumentRepo.setWhoCanSee,
        mockDocumentRepo.setPinnedAt,
      ]) {
        expect(write).not.toHaveBeenCalled();
      }

      callerHolds(MANAGES);
      await service.setDocumentPinned('doc-1', 'ch-1', 'user-1', true);
      expect(mockDocumentRepo.setPinnedAt).toHaveBeenCalled();
    });

    it('lets chapter_docs:upload make a folder inside one they see, and nothing they only see change it', async () => {
      callerHolds(UPLOADS);
      await expect(
        service.createFolder(
          'ch-1',
          'Flyers',
          undefined,
          'user-1',
          undefined,
          'folder-rush',
        ),
      ).resolves.toMatchObject({ name: 'Rush / Flyers', my_level: 'view' });
      await expect(
        service.updateFolder('folder-rush', 'ch-1', 'user-1', { name: 'X' }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    // The batch answers 201 with a refusal for each file, so it is checked
    // by what it files.
    it('files nothing from a batch for a member who may not add to its folders, and asks each folder once', async () => {
      plainMember();
      const results = await service.confirmUploads([
        upload('Rush'),
        { ...upload('Rush'), storage_path: PATH.replace('flyer', 'flyer-2') },
        { ...upload(null), storage_path: PATH.replace('flyer', 'flyer-3') },
      ]);
      expect(results.map((result) => result.error)).toEqual([
        "You can't file into that folder",
        "You can't file into that folder",
        'Only someone who can upload files can add one at the top level or to a new folder',
      ]);
      expect(mockDocumentRepo.create).not.toHaveBeenCalled();
      // One read of what they hold, and one of Rush, for the three files.
      expect(mockRbac.getEffectivePermissions).toHaveBeenCalledTimes(1);
      expect(
        mockFolderRepo.findByName.mock.calls.filter(
          ([, name]) => name === 'Rush',
        ),
      ).toHaveLength(1);

      editor();
      const filed = await service.confirmUploads([upload('Rush')]);
      expect(filed[0].document).toMatchObject({ folder: 'Rush' });
    });

    it('counts a name inside a folder in characters, as the routes and the database do', async () => {
      editor();
      const half = DOCUMENT_FOLDER_NAME_MAX / 2;
      const emoji = '🏛'.repeat(half);
      folders = [{ ...rush, name: emoji }];
      // Half the limit in characters, though all of it in UTF-16 units.
      await service.createFolder(
        'ch-1',
        'Flyers',
        undefined,
        'user-1',
        undefined,
        'folder-rush',
      );
      expect(mockFolderRepo.createInside).toHaveBeenCalled();
      await expect(
        service.createFolder(
          'ch-1',
          'x'.repeat(half - 2),
          undefined,
          'user-1',
          undefined,
          'folder-rush',
        ),
      ).rejects.toThrow('That name is too long');
    });

    // #5949-style holes close the same way: a folder is never wider than
    // the one it is drawn in.
    describe('a folder made by filing into a name the chapter does not have', () => {
      beforeEach(() => callerHolds(UPLOADS));

      it('starts with the lists of the folder it is named under, the nearest one', async () => {
        const limited = {
          ...rush,
          who_can_see: ['role:rush-chair', 'role:vp', 'tier:exec'],
          sort_order: 6,
        };
        const deeper = {
          ...open,
          id: 'folder-2025',
          name: 'Rush / 2025',
          can_edit: ['role:vp'],
        };
        folders = [limited, deeper, open];
        mockRbac.getChannelAccessHolder.mockResolvedValue(
          holder(['tier:exec']),
        );
        await service.confirmUpload(upload('Rush / 2025 / Bids'));
        expect(mockFolderRepo.create).toHaveBeenCalledWith({
          chapter_id: 'ch-1',
          name: 'Rush / 2025 / Bids',
          sort_order: 7,
          who_can_see: null,
          can_edit: ['role:vp'],
          can_manage: [],
        });

        mockFolderRepo.create.mockClear();
        await service.confirmUpload(upload('Rush / Bids'));
        expect(mockFolderRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Rush / Bids',
            who_can_see: limited.who_can_see,
            can_edit: limited.can_edit,
            can_manage: limited.can_manage,
          }),
        );
      });

      it('is closed to Actives, with no levels, when it is named under no folder (#7889)', async () => {
        await service.confirmUpload(upload('Rush Week'));
        expect(mockFolderRepo.create).toHaveBeenCalledWith({
          chapter_id: 'ch-1',
          name: 'Rush Week',
          sort_order: 1,
          who_can_see: ['role:actives'],
        });
      });
    });

    describe("saving a folder's lists", () => {
      const tiers = [
        { id: 'president', position: 0 },
        { id: 'exec', position: 1 },
        { id: 'chairs', position: 2 },
      ];
      const roles = [
        { id: 'president', tier_id: 'president', permissions: ['*'] },
        { id: 'vp', tier_id: 'exec', permissions: [] },
        { id: 'treasurer', tier_id: 'exec', permissions: [] },
        { id: 'rush-chair', tier_id: 'chairs', permissions: [] },
      ];
      const rankedAt = (rank: number, wildcard = false) =>
        mockRbac.getRankContext.mockResolvedValue({
          reach: { rank, wildcard, permissions: new Set(), memberId: 'm-1' },
          tiers,
          roles,
          positions: new Map(tiers.map((tier) => [tier.id, tier.position])),
        });
      const save = (
        asked: {
          who_can_see: string[] | null;
          can_edit: string[];
          can_manage: string[];
          inside?: boolean;
        },
        id = 'folder-rush',
      ) => service.setFolderAccess(id, 'ch-1', 'user-1', asked);

      beforeEach(() => {
        manager();
        rankedAt(1);
        mockFolderRepo.setAccess.mockImplementation(
          async (_id, _chapter, _expected, next) => ({
            status: 'saved',
            folder: { ...rush, ...next },
            inside_changed: 2,
            inside_kept: 1,
          }),
        );
      });

      it('stores them settled, over the lists it read, and answers how the folders inside went', async () => {
        // Inside Rush: one they see, and one hidden from them. A name that
        // only starts the same is not inside it.
        folders = [
          rush,
          open,
          { ...rush, id: 'folder-flyers', name: 'Rush / Flyers' },
          {
            ...rush,
            id: 'folder-hidden',
            name: 'Rush / Exec only',
            who_can_see: ['tier:president'],
          },
          { ...rush, id: 'folder-week', name: 'Rush Week' },
        ];
        const saved = await save({
          who_can_see: ['role:rush-chair'],
          can_edit: ['ROLE:RUSH-CHAIR', 'role:treasurer'],
          can_manage: ['role:vp', 'role:treasurer'],
          inside: true,
        });
        const next = {
          // Everyone given a level, and the caller's tier and the one above.
          who_can_see: [
            'role:rush-chair',
            'role:treasurer',
            'role:vp',
            'tier:exec',
            'tier:president',
          ],
          can_edit: ['role:rush-chair'],
          can_manage: ['role:treasurer', 'role:vp'],
        };
        expect(mockAccessLists.normalize).toHaveBeenCalledWith('ch-1', {
          who_can_see: next.who_can_see,
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
          rush,
          next,
          ['folder-flyers'],
        );
        expect(saved).toEqual({
          folder: { ...rush, ...next, my_level: 'manage', my_can_add: true },
          folders_inside_changed: 2,
          folders_inside_kept: 1,
        });
      });

      // A folder hidden from the caller is neither rewritten nor counted:
      // the database lands the save only on the folders named to it.
      it('names only the folders inside that the caller sees, even for chapter_docs:manage', async () => {
        callerHolds(MANAGES, ['tier:exec']);
        folders = [
          rush,
          {
            ...rush,
            id: 'folder-hidden',
            name: 'Rush / Exec only',
            who_can_see: ['tier:president'],
          },
          {
            ...rush,
            id: 'folder-series',
            name: 'Rush / Weekly',
            // A repeating meeting's folder none of whose minutes they read.
            minutes_series_key: 'series-1',
          },
        ];
        await save({
          who_can_see: null,
          can_edit: [],
          can_manage: ['role:vp'],
          inside: true,
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
          rush,
          expect.anything(),
          [],
        );
      });

      it('saves that folder alone unless asked for those inside', async () => {
        await save({
          who_can_see: null,
          can_edit: [],
          can_manage: ['role:vp'],
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
          rush,
          { who_can_see: null, can_edit: [], can_manage: ['role:vp'] },
          [],
        );
      });

      it('checks the levels on an open folder too, and skips the check when nothing is named', async () => {
        await save({
          who_can_see: null,
          can_edit: [],
          can_manage: ['role:vp'],
        });
        expect(mockAccessLists.normalize).toHaveBeenCalledWith('ch-1', {
          who_can_see: ['role:vp'],
        });
        mockAccessLists.normalize.mockClear();
        callerHolds(MANAGES);
        await save(
          { who_can_see: null, can_edit: [], can_manage: [] },
          'folder-open',
        );
        expect(mockAccessLists.normalize).not.toHaveBeenCalled();
      });

      it('refuses an entry the chapter does not have, or a list of who sees it that names nobody', async () => {
        mockAccessLists.normalize.mockRejectedValue(
          new InvalidInputError('Pick at least one'),
        );
        rankedAt(0, true);
        await expect(
          save({ who_can_see: [], can_edit: [], can_manage: [] }),
        ).rejects.toThrow('Pick at least one');
        expect(mockAccessLists.normalize).toHaveBeenCalledWith('ch-1', {
          who_can_see: [],
        });
        expect(mockFolderRepo.setAccess).not.toHaveBeenCalled();
      });

      // Groups are being removed (Paul, 2026-11-30): a pledge class still
      // sees a folder, as the legacy lists allow, but holds no level.
      it('gives a level to tiers and roles only', async () => {
        const group = 'group:0b6f6a52-6d0a-4b8e-9d55-4c1c5a1f2e33';
        await expect(
          save({
            who_can_see: null,
            can_edit: [group],
            can_manage: ['role:vp'],
          }),
        ).rejects.toThrow('go to a tier or a role');
        await save({
          who_can_see: [group],
          can_edit: [],
          can_manage: ['role:vp'],
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledTimes(1);
      });

      it('refuses to lower what a tier or role above the caller can do, and lets the President', async () => {
        // A chair who manages the folder through their role.
        callerHolds(['members:view'], ['role:rush-chair']);
        folders = [
          {
            ...rush,
            can_edit: ['tier:exec'],
            can_manage: ['role:rush-chair', 'role:vp'],
          },
        ];
        rankedAt(2);
        const lowers = [
          {
            who_can_see: null,
            can_edit: ['tier:exec'],
            can_manage: ['role:rush-chair'],
          },
          {
            who_can_see: null,
            can_edit: ['tier:exec', 'role:vp'],
            can_manage: ['role:rush-chair'],
          },
          {
            who_can_see: null,
            can_edit: [],
            can_manage: ['role:rush-chair', 'role:vp'],
          },
        ];
        for (const asked of lowers) {
          await expect(save(asked)).rejects.toThrow(
            "You can't lower what a tier or role that outranks you can do",
          );
        }
        expect(mockFolderRepo.setAccess).not.toHaveBeenCalled();

        // Raising them is fine, and so is lowering their own role.
        await save({
          who_can_see: null,
          can_edit: ['role:rush-chair'],
          can_manage: ['tier:exec', 'role:vp'],
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledTimes(1);

        rankedAt(0, true);
        await save({ who_can_see: null, can_edit: [], can_manage: [] });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledTimes(2);
      });

      it('keeps every tier on a list a caller outside the tiers limits', async () => {
        rankedAt(Number.POSITIVE_INFINITY);
        await save({
          who_can_see: ['role:vp'],
          can_edit: ['role:rush-chair'],
          can_manage: ['role:vp'],
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
          rush,
          expect.objectContaining({
            who_can_see: [
              'role:rush-chair',
              'role:vp',
              'tier:chairs',
              'tier:exec',
              'tier:president',
            ],
          }),
          [],
        );
      });

      it('answers 409 when the lists moved since it read them, and 404 when the folder went', async () => {
        const asked = {
          who_can_see: null,
          can_edit: [],
          can_manage: ['role:vp'],
        };
        mockFolderRepo.setAccess.mockResolvedValue({ status: 'stale' });
        await expect(save(asked)).rejects.toBeInstanceOf(ConflictError);
        mockFolderRepo.setAccess.mockResolvedValue({ status: 'missing' });
        await expect(save(asked)).rejects.toBeInstanceOf(NotFoundError);
      });

      it("answers 404 for a folder the caller can't see, before anything else", async () => {
        folders = [{ ...rush, who_can_see: ['tier:exec'] }];
        callerHolds(MANAGES, ['tier:chairs']);
        await expect(
          save({ who_can_see: null, can_edit: [], can_manage: [] }),
        ).rejects.toBeInstanceOf(NotFoundError);
      });

      // The legacy screens save who_can_see alone. It is written where the
      // three lists are, over the lists read, keeping the level of every
      // entry that stays.
      it('sends a who-can-see save through the same write, and answers 409 when the lists moved', async () => {
        folders = [
          {
            ...rush,
            who_can_see: ['role:rush-chair', 'role:vp', 'tier:exec'],
          },
        ];
        await service.updateFolder('folder-rush', 'ch-1', 'user-1', {
          who_can_see: ['role:vp'],
        });
        expect(mockFolderRepo.setAccess).toHaveBeenCalledWith(
          'folder-rush',
          'ch-1',
          folders[0],
          {
            // `checkedList` kept the caller's tier and the one above.
            who_can_see: ['role:vp', 'tier:exec', 'tier:president'],
            can_edit: [],
            can_manage: ['role:vp'],
          },
          [],
        );
        mockFolderRepo.setAccess.mockResolvedValue({ status: 'stale' });
        await expect(
          service.updateFolder('folder-rush', 'ch-1', 'user-1', {
            who_can_see: null,
          }),
        ).rejects.toBeInstanceOf(ConflictError);
      });

      // The lists are saved before the rename, so the write that can find
      // the folder moved refuses before anything lands.
      it('leaves the folder under its name when a save of both its name and its list answers 409', async () => {
        mockFolderRepo.setAccess.mockResolvedValue({ status: 'stale' });
        await expect(
          service.updateFolder('folder-rush', 'ch-1', 'user-1', {
            name: 'Recruitment',
            who_can_see: null,
          }),
        ).rejects.toBeInstanceOf(ConflictError);
        expect(mockFolderRepo.rename).not.toHaveBeenCalled();
      });

      // The legacy screens save who_can_see alone, and the database takes a
      // dropped entry's level with it, so the same rank rule guards that
      // write.
      it('refuses a who-can-see save that would take a level from someone above the caller', async () => {
        callerHolds(['members:view'], ['role:rush-chair']);
        folders = [
          {
            ...rush,
            who_can_see: [
              'role:rush-chair',
              'role:vp',
              'tier:exec',
              'tier:president',
              'tier:chairs',
            ],
            can_edit: [],
            can_manage: ['role:rush-chair', 'role:vp'],
          },
        ];
        rankedAt(2);
        await expect(
          service.updateFolder('folder-rush', 'ch-1', 'user-1', {
            who_can_see: ['role:rush-chair'],
          }),
        ).rejects.toThrow("You can't lower what a tier or role");
        expect(mockFolderRepo.setAccess).not.toHaveBeenCalled();
      });
    });
  });
});
