import { TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../bootstrap';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { ChapterDocumentController } from './chapter-document.controller';
import { ChapterDocumentService } from '../../application/services/chapter-document.service';
import { ChapterDocumentTypeService } from '../../application/services/chapter-document-type.service';
import { DocumentPreviewService } from '../../application/services/document-preview.service';
import { DocumentChannelService } from '../../application/services/document-channel.service';
import { ChatCardService } from '../../application/services/chat-card.service';
import { RequestDocumentUploadUrlDto } from '../dtos/chapter-document.dto';
import {
  PERMISSIONS_ANY_KEY,
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { InternalFaultError } from '#domain/errors/domain-error';
import { listenForTests } from '#test/helpers/listen-app';

describe('ChapterDocumentController', () => {
  let controller: ChapterDocumentController;
  let service: ChapterDocumentService;
  let module: TestingModule;

  const mockChapterDocumentService = {
    requestUploadUrl: jest.fn(),
    requestVersionUploadUrl: jest.fn(),
  };
  const mockDocumentChannels = { reach: jest.fn() };
  const mockChat = { sendRecordMention: jest.fn() };

  beforeEach(async () => {
    module = await createUnguardedTestingModule({
      controllers: [ChapterDocumentController],
      providers: [
        {
          provide: ChapterDocumentService,
          useValue: mockChapterDocumentService,
        },
        { provide: ChapterDocumentTypeService, useValue: {} },
        { provide: DocumentChannelService, useValue: mockDocumentChannels },
        { provide: DocumentPreviewService, useValue: {} },
        { provide: ChatCardService, useValue: mockChat },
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
        undefined,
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
      ).rejects.toBeInstanceOf(InternalFaultError);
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
        Reflect.getMetadata(PERMISSIONS_KEY, controller[handler]),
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
      ).rejects.toBeInstanceOf(InternalFaultError);
    });
  });

  describe('who can see (#3642 piece 1)', () => {
    // A file's list is its uploader's to set, so the route adds nothing past
    // the class floor and the service decides uploader or manager.
    it('setAccess adds no permission beyond the class floor', () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.setAccess),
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
        true,
      );
      expect(findByChapter).toHaveBeenLastCalledWith(
        'chapter-123',
        'user-1',
        undefined,
        { minutes: true },
      );
    });

    // Through a real request: the app's own pipe runs before the route's.
    it('refuses a minutes that is neither true nor false (#8649)', async () => {
      const findByChapter = jest.fn().mockResolvedValue([]);
      Object.assign(mockChapterDocumentService, { findByChapter });
      const app = module.createNestApplication();
      configureApp(app);
      await listenForTests(app);
      const list = (minutes: string) =>
        request(app.getHttpServer()).get(`/v1/documents?minutes=${minutes}`);
      await list('1').expect(400);
      expect(findByChapter).not.toHaveBeenCalled();
      await list('true').expect(200);
      expect(findByChapter.mock.calls[0]?.at(-1)).toEqual({ minutes: true });
      await app.close();
    });
  });

  describe('rename and move (#5563)', () => {
    // As for who sees a file, its uploader or a manager refiles it, so the
    // routes add nothing past the class floor and the service decides.
    it('update and move add no permission beyond the class floor', () => {
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.update),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, controller.move),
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
        Reflect.getMetadata(PERMISSIONS_KEY, controller.listTypes),
      ).toBeUndefined();
    });

    it.each(['createType', 'updateType', 'deleteType'] as const)(
      '%s requires chapter_docs:manage',
      (handler) => {
        expect(
          Reflect.getMetadata(PERMISSIONS_KEY, controller[handler]),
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
      'summary',
      'any',
      'listTypes',
      'listFolders',
      'listStars',
      'getOne',
      'getPreview',
      'starFolder',
      'unstarFolder',
      'starDocument',
      'unstarDocument',
      // Sending a file and its reach (#8187) need only that the caller sees
      // it; the channel's own rules decide the send.
      'send',
      'channelReach',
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
            ],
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
      await controller.confirmUploads(CH, USER, {
        documents: [{ ...upload, event_id: 'event-1' }],
      });
      // The event goes along (#7974): dropped, the file would be filed as
      // everyone's.
      expect(calls.confirmUploads).toHaveBeenCalledWith([
        expect.objectContaining({
          chapter_id: CH,
          uploaded_by: USER,
          event_id: 'event-1',
        }),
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
  describe('send to a channel (#8187)', () => {
    const FILE_ID = '11111111-2222-4333-8444-555555555555';

    it('sends the file the caller sees as their mention message, with the note and picks', async () => {
      const sendable = jest
        .fn()
        .mockResolvedValue({ id: FILE_ID, chapter_id: 'ch-1' });
      Object.assign(mockChapterDocumentService, {
        sendableDocument: sendable,
      });
      mockChat.sendRecordMention.mockResolvedValue({
        id: 'msg-1',
        deduplicated: false,
      });

      const result = await controller.send('ch-1', 'user-1', FILE_ID, {
        channel_id: 'chan-1',
        client_message_id: 'key-1',
        content: 'Read before Sunday',
        mention_picks: [{ user_id: 'user-2', label: 'Alex Rivera' }],
      });

      expect(sendable).toHaveBeenCalledWith(FILE_ID, 'ch-1', 'user-1');
      expect(mockChat.sendRecordMention).toHaveBeenCalledWith({
        record: { kind: 'document', id: FILE_ID },
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        channel_id: 'chan-1',
        content: 'Read before Sunday',
        client_message_id: 'key-1',
        mention_picks: [{ user_id: 'user-2', label: 'Alex Rivera' }],
      });
      expect(result).toEqual({ id: 'msg-1', deduplicated: false });
    });

    it('sends nothing when the caller can’t see the file', async () => {
      Object.assign(mockChapterDocumentService, {
        sendableDocument: jest
          .fn()
          .mockRejectedValue(new Error('Document not found')),
      });
      await expect(
        controller.send('ch-1', 'user-1', FILE_ID, {
          channel_id: 'chan-1',
          client_message_id: 'key-1',
        }),
      ).rejects.toThrow('Document not found');
      expect(mockChat.sendRecordMention).not.toHaveBeenCalled();
    });

    it('reads the reach for the caller', async () => {
      mockDocumentChannels.reach.mockResolvedValue({
        members: 12,
        cant_open: 3,
      });
      await expect(
        controller.channelReach('ch-1', 'user-1', FILE_ID, {
          channel_id: 'chan-1',
        }),
      ).resolves.toEqual({ members: 12, cant_open: 3 });
      expect(mockDocumentChannels.reach).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
        FILE_ID,
        'chan-1',
      );
    });
  });
});
