import { InternalServerErrorException } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { ChapterDocumentController } from './chapter-document.controller';
import { ChapterDocumentService } from '../../application/services/chapter-document.service';
import { ChapterDocumentTypeService } from '../../application/services/chapter-document-type.service';
import { RequestDocumentUploadUrlDto } from '../dtos/chapter-document.dto';
import {
  PERMISSIONS_ANY_KEY,
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';

describe('ChapterDocumentController', () => {
  let controller: ChapterDocumentController;
  let service: ChapterDocumentService;

  const mockChapterDocumentService = {
    requestUploadUrl: jest.fn(),
    requestVersionUploadUrl: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [ChapterDocumentController],
      providers: [
        {
          provide: ChapterDocumentService,
          useValue: mockChapterDocumentService,
        },
        { provide: ChapterDocumentTypeService, useValue: {} },
      ],
    }).compile();

    controller = module.get(ChapterDocumentController);
    service = module.get(ChapterDocumentService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('requestUploadUrl', () => {
    const chapterId = 'chapter-123';
    const dto: RequestDocumentUploadUrlDto = {
      filename: 'bylaws.pdf',
      content_type: 'application/pdf',
    };

    it('maps the camelCase service ticket onto the snake_case wire contract', async () => {
      mockChapterDocumentService.requestUploadUrl.mockResolvedValue({
        signedUrl: 'https://storage.example/put',
        storagePath: 'chapters/chapter-123/documents/doc-1/bylaws.pdf',
        documentId: 'doc-1',
      });

      const result = await controller.requestUploadUrl(
        chapterId,
        'user-1',
        dto,
      );

      expect(service.requestUploadUrl).toHaveBeenCalledWith(
        {
          chapterId,
          filename: dto.filename,
          contentType: dto.content_type,
        },
        'user-1',
      );
      expect(result).toEqual({
        upload_url: 'https://storage.example/put',
        storage_path: 'chapters/chapter-123/documents/doc-1/bylaws.pdf',
        document_id: 'doc-1',
      });
    });

    it('fails closed when the service omits the signed URL', async () => {
      mockChapterDocumentService.requestUploadUrl.mockResolvedValue({
        signedUrl: '',
        storagePath: 'chapters/chapter-123/documents/doc-1/bylaws.pdf',
        documentId: 'doc-1',
      });

      await expect(
        controller.requestUploadUrl(chapterId, 'user-1', dto),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  describe('pins and stars (#3934)', () => {
    // A star is the member's own, so it needs only the class floor: a
    // method-level permission here would lock ordinary members out.
    it.each([
      'listStars',
      'starFolder',
      'unstarFolder',
      'starDocument',
      'unstarDocument',
    ] as const)('%s adds no permission beyond the class floor', (handler) => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller[handler] as object),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, ChapterDocumentController),
      ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    });
  });

  describe('a new version (#6055)', () => {
    it('maps the version ticket as an upload ticket, and fails closed without one', async () => {
      const dto = { filename: 'bylaws.pdf', content_type: 'application/pdf' };
      mockChapterDocumentService.requestVersionUploadUrl.mockResolvedValueOnce({
        signedUrl: 'https://storage.example/put',
        storagePath: 'chapters/chapter-123/documents/up-1/bylaws.pdf',
        documentId: 'up-1',
      });
      await expect(
        controller.requestVersionUploadUrl(
          'chapter-123',
          'user-1',
          'doc-1',
          dto,
        ),
      ).resolves.toEqual({
        upload_url: 'https://storage.example/put',
        storage_path: 'chapters/chapter-123/documents/up-1/bylaws.pdf',
        document_id: 'up-1',
      });
      mockChapterDocumentService.requestVersionUploadUrl.mockResolvedValueOnce({
        signedUrl: '',
        storagePath: '',
        documentId: 'up-2',
      });
      await expect(
        controller.requestVersionUploadUrl(
          'chapter-123',
          'user-1',
          'doc-1',
          dto,
        ),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  describe('who can see (#3642 piece 1)', () => {
    // A file's list is its uploader's to set, so the route adds nothing past
    // the class floor and the service decides uploader or manager.
    it('setAccess adds no permission beyond the class floor', () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.setAccess as object),
      ).toBeUndefined();
    });

    it('passes the caller through to every read, so the list is theirs', async () => {
      const findByChapter = jest.fn().mockResolvedValue([]);
      Object.assign(mockChapterDocumentService, { findByChapter });
      await controller.list('chapter-123', 'user-1', 'Exec');
      expect(findByChapter).toHaveBeenCalledWith(
        'chapter-123',
        'user-1',
        { folder: 'Exec' },
        { minutes: false },
      );
    });

    // #5949: rows that file a meeting's minutes have no file, so a client
    // from before them (a shipped phone build) must never be sent one.
    it("sends meetings' minutes rows only to a client that asks with minutes=true", async () => {
      const findByChapter = jest.fn().mockResolvedValue([]);
      Object.assign(mockChapterDocumentService, { findByChapter });
      await controller.list('chapter-123', 'user-1');
      expect(findByChapter).toHaveBeenLastCalledWith(
        'chapter-123',
        'user-1',
        undefined,
        { minutes: false },
      );
      await controller.list(
        'chapter-123',
        'user-1',
        undefined,
        undefined,
        'true',
      );
      expect(findByChapter).toHaveBeenLastCalledWith(
        'chapter-123',
        'user-1',
        undefined,
        { minutes: true },
      );
      await controller.list('chapter-123', 'user-1', undefined, undefined, '1');
      expect(findByChapter).toHaveBeenLastCalledWith(
        'chapter-123',
        'user-1',
        undefined,
        { minutes: false },
      );
    });
  });

  describe('rename and move (#5563)', () => {
    // As for who sees a file, its uploader or a manager refiles it, so the
    // routes add nothing past the class floor and the service decides.
    it('update and move add no permission beyond the class floor', () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.update as object),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.move as object),
      ).toBeUndefined();
    });

    it('passes the caller and only the fields sent through', async () => {
      const updateDocument = jest.fn().mockResolvedValue({ id: 'doc-1' });
      const moveDocuments = jest.fn().mockResolvedValue([]);
      Object.assign(mockChapterDocumentService, {
        updateDocument,
        moveDocuments,
      });
      await controller.update('chapter-123', 'user-1', 'doc-1', {
        folder: null,
      });
      expect(updateDocument).toHaveBeenCalledWith(
        'doc-1',
        'chapter-123',
        'user-1',
        { title: undefined, folder: null },
      );
      await controller.move('chapter-123', 'user-1', {
        document_ids: ['doc-1', 'doc-2'],
        folder: 'Rush',
      });
      expect(moveDocuments).toHaveBeenCalledWith(
        ['doc-1', 'doc-2'],
        'chapter-123',
        'user-1',
        'Rush',
      );
    });
  });

  describe('document types (#3642)', () => {
    // Every member reads the list (the upload form and filters show it);
    // only document managers change it.
    it('listTypes adds no permission beyond the class floor', () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.listTypes as object),
      ).toBeUndefined();
    });

    it.each(['createType', 'updateType', 'deleteType'] as const)(
      '%s requires chapter_docs:manage',
      (handler) => {
        expect(
          Reflect.getMetadata(PERMISSIONS_KEY, controller[handler] as object),
        ).toEqual([SystemPermissions.CHAPTER_DOCS_MANAGE]);
      },
    );
  });

  describe('folder levels (#6449)', () => {
    // A level is a folder's, so no route decorator can read one: these
    // handlers add nothing past the class floor, and the service refuses a
    // member whose level in the folder is too low. Until #6449 each carried
    // `chapter_docs:upload` or `chapter_docs:manage` here. What holds them
    // now is `chapter-document.service.spec.ts` › 'folder levels': 'a member
    // with neither permission and no level' refuses each write but the
    // batch, which answers 201 with a refusal per file and is held by 'files
    // nothing from a batch…' there.
    const LEVEL_CHECKED = [
      'requestUploadUrl',
      'requestUploadUrls',
      'confirmUploads',
      'confirmUpload',
      'accessOptions',
      'createFolder',
      'updateFolder',
      'deleteFolder',
      'setFolderAccess',
      'pinFolder',
      'unpinFolder',
      'delete',
      'requestVersionUploadUrl',
      'replaceFile',
      'pinDocument',
      'unpinDocument',
      // Its uploader's too, so the service already decided these (#3642, #5563).
      'setAccess',
      'update',
      'move',
    ] as const;
    /** Reads every member makes, and stars, which are each member's own. */
    const CLASS_FLOOR = [
      'list',
      'any',
      'listTypes',
      'previewUrls',
      'listFolders',
      'listStars',
      'getOne',
      'starFolder',
      'unstarFolder',
      'starDocument',
      'unstarDocument',
    ] as const;

    // What can silently regress is a new handler with no gate at all: every
    // one is a read on the class floor, level-checked in the service, or
    // carries a permission of its own.
    it('accounts for every handler: a class-floor read, a level check, or a permission', () => {
      const handlers = Object.getOwnPropertyNames(
        ChapterDocumentController.prototype,
      ).filter((name) => name !== 'constructor');
      const known = new Set<string>([...LEVEL_CHECKED, ...CLASS_FLOOR]);
      const decorated = handlers.filter(
        (name) =>
          Reflect.getMetadata(
            PERMISSIONS_KEY,
            ChapterDocumentController.prototype[
              name as keyof ChapterDocumentController
            ] as object,
          ) !== undefined,
      );
      expect(decorated.filter((name) => known.has(name))).toEqual([]);
      expect(
        handlers.filter(
          (name) => !known.has(name) && !decorated.includes(name),
        ),
      ).toEqual([]);
      expect([...known].filter((name) => !handlers.includes(name))).toEqual([]);
    });

    it('hands the caller to the service on every level-checked write', async () => {
      const calls = {
        requestUploadUrls: jest.fn().mockResolvedValue([]),
        confirmUploads: jest.fn().mockResolvedValue([]),
        confirmUpload: jest.fn().mockResolvedValue({}),
        accessOptions: jest.fn().mockResolvedValue({}),
        createFolder: jest.fn().mockResolvedValue({}),
        updateFolder: jest.fn().mockResolvedValue({}),
        deleteFolder: jest.fn().mockResolvedValue(undefined),
        setFolderAccess: jest.fn().mockResolvedValue({}),
        setFolderPinned: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue(undefined),
        replaceFile: jest.fn().mockResolvedValue({}),
        setDocumentPinned: jest.fn().mockResolvedValue({}),
      };
      Object.assign(mockChapterDocumentService, calls);
      const [CH, USER, ID] = ['chapter-123', 'user-1', 'id-1'];
      const upload = {
        title: 'Bylaws',
        storage_path: 'chapters/chapter-123/documents/d/bylaws.pdf',
      };

      await controller.requestUploadUrls(CH, USER, { files: [] });
      expect(calls.requestUploadUrls).toHaveBeenCalledWith(CH, [], USER);
      await controller.confirmUploads(CH, USER, { documents: [upload] });
      expect(calls.confirmUploads).toHaveBeenCalledWith([
        expect.objectContaining({ chapter_id: CH, uploaded_by: USER }),
      ]);
      await controller.confirmUpload(CH, USER, upload);
      expect(calls.confirmUpload).toHaveBeenCalledWith(
        expect.objectContaining({ chapter_id: CH, uploaded_by: USER }),
      );
      await controller.accessOptions(CH, USER);
      expect(calls.accessOptions).toHaveBeenCalledWith(CH, USER);
      await controller.createFolder(CH, USER, {
        name: 'Flyers',
        inside_folder_id: ID,
      });
      expect(calls.createFolder).toHaveBeenCalledWith(
        CH,
        'Flyers',
        undefined,
        USER,
        undefined,
        ID,
      );
      await controller.updateFolder(CH, USER, ID, { name: 'Rush' });
      expect(calls.updateFolder).toHaveBeenCalledWith(ID, CH, USER, {
        name: 'Rush',
        sort_order: undefined,
        who_can_see: undefined,
      });
      await controller.deleteFolder(CH, USER, ID);
      expect(calls.deleteFolder).toHaveBeenCalledWith(ID, CH, USER);
      await controller.setFolderAccess(CH, USER, ID, {
        who_can_see: null,
        can_edit: [],
        can_manage: [],
        include_folders_inside: true,
      });
      expect(calls.setFolderAccess).toHaveBeenCalledWith(ID, CH, USER, {
        who_can_see: null,
        can_edit: [],
        can_manage: [],
        inside: true,
      });
      await controller.pinFolder(CH, USER, ID);
      await controller.unpinFolder(CH, USER, ID);
      expect(calls.setFolderPinned.mock.calls).toEqual([
        [ID, CH, USER, true],
        [ID, CH, USER, false],
      ]);
      await controller.delete(CH, USER, ID);
      expect(calls.delete).toHaveBeenCalledWith(ID, CH, USER);
      await controller.replaceFile(CH, USER, ID, {
        storage_path: upload.storage_path,
        content_type: 'application/pdf',
      });
      expect(calls.replaceFile).toHaveBeenCalledWith(
        ID,
        CH,
        USER,
        expect.objectContaining({ storage_path: upload.storage_path }),
      );
      await controller.pinDocument(CH, USER, ID);
      await controller.unpinDocument(CH, USER, ID);
      expect(calls.setDocumentPinned.mock.calls).toEqual([
        [ID, CH, USER, true],
        [ID, CH, USER, false],
      ]);
    });
  });
});
