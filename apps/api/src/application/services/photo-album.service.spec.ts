import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ALBUM_PHOTOS_MAX, CHANNEL_PHOTOS_PAGE } from '@repo/validation';
import {
  PhotoAlbumService,
  albumUploadPrefix,
  channelPhotosCursor,
  channelAlbumTitle,
  parseChannelPhotosCursor,
} from './photo-album.service';
import type { IPhotoAlbumRepository } from '#domain/repositories/photo-album.repository.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import type {
  PhotoAlbum,
  PullableChatAttachment,
  VisibleAlbumPhoto,
} from '#domain/entities/photo-album.entity';
import type { RbacService } from './rbac.service';
import type { ChatBlockService } from './chat-block.service';
import {
  CLEAN_PHOTO,
  downloadsGeotaggedPhoto,
} from '#test/helpers/geotagged-photo.fixture';
import type { ChannelAccessService } from './channel-access.service';

const CHAPTER = 'ch-1';
const CREATOR = 'u-creator';
const MEMBER = 'u-member';
const BLOCKED = 'u-blocked';
const ALBUM = 'al-1';
const PREFIX = albumUploadPrefix(CHAPTER);
const U1 = '0a000000-0000-4000-8000-000000000001';
const U2 = '0a000000-0000-4000-8000-000000000002';
/** A real ThumbHash, which `isDecodableThumbhash` accepts. */
const HASH = '1QcSHQRnh493V4dIh4eXh1h4kJUI';

const OPEN = { type: 'PUBLIC', who_can_see: null, is_audit_log: false };
const OPEN_CHANNEL = { name: 'flicks', ...OPEN };

function album(extra: Partial<PhotoAlbum> = {}): PhotoAlbum {
  return {
    id: ALBUM,
    chapter_id: CHAPTER,
    title: 'Formal',
    cover_photo_id: null,
    created_by: CREATOR,
    channel_id: null,
    follows_channel: false,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...extra,
  };
}

function shown(id: string, extra: Partial<VisibleAlbumPhoto> = {}) {
  return {
    id,
    album_id: ALBUM,
    added_by: CREATOR,
    created_at: '2026-11-02T00:00:00Z',
    bucket: 'photos',
    storage_path: `${PREFIX}${id}/a.jpg`,
    preview_storage_path: `${PREFIX}${id}/preview/preview.jpg`,
    width: 4,
    height: 3,
    thumbhash: null,
    chat_attachment_id: null,
    channel_id: null,
    message_id: null,
    sender_id: null,
    ...extra,
  } satisfies VisibleAlbumPhoto;
}

function pullable(
  id: string,
  extra: Partial<PullableChatAttachment> = {},
): PullableChatAttachment {
  return {
    id,
    content_type: 'image/jpeg',
    external_url: null,
    channel: OPEN,
    message_is_deleted: false,
    ...extra,
  };
}

describe('PhotoAlbumService (#6263)', () => {
  let repo: jest.Mocked<IPhotoAlbumRepository>;
  let storage: jest.Mocked<
    Pick<
      IStorageProvider,
      | 'getSignedDownloadUrls'
      | 'getSignedUploadUrl'
      | 'listFiles'
      | 'downloadFile'
      | 'uploadFile'
      | 'deleteFiles'
    >
  >;
  let rbac: { memberHasAnyPermission: jest.Mock };
  let blocks: { listBlockedUserIds: jest.Mock };
  let channelAccess: {
    canRead: jest.Mock;
    filterAccessibleChannelIds: jest.Mock;
  };
  let service: PhotoAlbumService;

  beforeEach(() => {
    repo = {
      listSummaries: jest.fn().mockResolvedValue([]),
      findById: jest.fn().mockResolvedValue(album()),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue(album()),
      delete: jest.fn().mockResolvedValue([]),
      findVisiblePhotos: jest.fn().mockResolvedValue([]),
      countPhotos: jest.fn().mockResolvedValue(0),
      findPulledAttachmentIds: jest.fn().mockResolvedValue([]),
      insertPhotos: jest.fn().mockResolvedValue([]),
      deletePhoto: jest.fn(),
      findPullableAttachments: jest.fn().mockResolvedValue([]),
      findOpenChannels: jest.fn().mockResolvedValue([]),
      findChannel: jest.fn().mockResolvedValue(OPEN_CHANNEL),
      findChannelAlbum: jest.fn().mockResolvedValue(null),
      setChannelAlbum: jest.fn().mockResolvedValue('set'),
      findChannelPhotos: jest.fn().mockResolvedValue([]),
      findLinkedChannelIds: jest.fn().mockResolvedValue([]),
    };
    storage = {
      getSignedDownloadUrls: jest.fn(async (bucket: string, paths: string[]) =>
        Object.fromEntries(
          paths.map((path) => [path, `https://signed/${bucket}/${path}`]),
        ),
      ),
      getSignedUploadUrl: jest.fn(
        async (_bucket: string, path: string, _contentType: string) =>
          `https://upload/${path}`,
      ),
      listFiles: jest.fn(async (_bucket: string, folder: string) => [
        `${folder}/a.jpg`,
      ]),
      deleteFiles: jest.fn().mockResolvedValue(undefined),
      downloadFile: jest.fn().mockResolvedValue(null),
      uploadFile: jest.fn().mockResolvedValue(undefined),
    };
    rbac = { memberHasAnyPermission: jest.fn().mockResolvedValue(false) };
    blocks = { listBlockedUserIds: jest.fn().mockResolvedValue([BLOCKED]) };
    // Reads every channel it's asked about unless a test says otherwise.
    channelAccess = {
      canRead: jest.fn().mockResolvedValue(true),
      filterAccessibleChannelIds: jest.fn(
        async (_chapter: string, _user: string, ids: string[]) => new Set(ids),
      ),
    };
    service = new PhotoAlbumService(
      repo,
      storage as unknown as IStorageProvider,
      rbac as unknown as RbacService,
      blocks as unknown as ChatBlockService,
      channelAccess as unknown as ChannelAccessService,
    );
  });

  describe('reading', () => {
    it("lists albums with a signed cover, hiding the reader's blocked members", async () => {
      repo.listSummaries.mockResolvedValue([
        {
          id: ALBUM,
          title: 'Formal',
          created_by: CREATOR,
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
          photo_count: 3,
          cover_id: 'p1',
          cover_bucket: 'chat',
          cover_storage_path: 'chat/p1.jpg',
          cover_preview_storage_path: 'chat/preview/preview.jpg',
          cover_width: 4,
          cover_height: 3,
          cover_thumbhash: null,
        },
      ]);

      const [summary] = await service.list(CHAPTER, MEMBER);

      expect(repo.listSummaries).toHaveBeenCalledWith(CHAPTER, [BLOCKED], []);
      expect(summary.cover).toEqual({
        url: 'https://signed/chat/chat/p1.jpg',
        preview_url: 'https://signed/chat/chat/preview/preview.jpg',
        width: 4,
        height: 3,
        thumbhash: null,
      });
      // Signed as a forced download, as chat's files are.
      expect(storage.getSignedDownloadUrls).toHaveBeenCalledWith(
        'chat',
        expect.any(Array),
        expect.any(Number),
        true,
      );
      // The cover's photo id, which the phone keys its cached cover by.
      expect(summary.cover_photo_id).toBe('p1');
      expect(summary.can_edit).toBe(false);
    });

    it('lets the creator, and an albums:manage holder, edit', async () => {
      repo.listSummaries.mockResolvedValue([
        {
          id: ALBUM,
          title: 'Formal',
          created_by: CREATOR,
          created_at: '',
          updated_at: '',
          photo_count: 0,
          cover_id: null,
          cover_bucket: null,
          cover_storage_path: null,
          cover_preview_storage_path: null,
          cover_width: null,
          cover_height: null,
          cover_thumbhash: null,
        },
      ]);

      expect((await service.list(CHAPTER, CREATOR))[0].can_edit).toBe(true);
      rbac.memberHasAnyPermission.mockResolvedValue(true);
      expect((await service.list(CHAPTER, MEMBER))[0].can_edit).toBe(true);
      expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(
        CHAPTER,
        MEMBER,
        ['albums:manage'],
      );
    });

    it("reads an album's photos without the reader's blocked members", async () => {
      await service.get(ALBUM, CHAPTER, MEMBER);

      expect(repo.findVisiblePhotos).toHaveBeenCalledWith(
        CHAPTER,
        ALBUM,
        [BLOCKED],
        [],
      );
    });

    describe("an album a channel keeps shows only to the channel's readers (#6439 A)", () => {
      const PRIVATE = 'chan-private';
      const OTHER = 'chan-other';

      beforeEach(() => {
        repo.findLinkedChannelIds.mockResolvedValue([PRIVATE, OTHER]);
        repo.findById.mockResolvedValue(album({ channel_id: PRIVATE }));
      });

      it('passes the linked channels the reader reads to every read', async () => {
        channelAccess.filterAccessibleChannelIds.mockResolvedValue(
          new Set([OTHER]),
        );
        repo.findById.mockResolvedValue(album({ channel_id: OTHER }));

        await service.list(CHAPTER, MEMBER);
        await service.get(ALBUM, CHAPTER, MEMBER);

        // The list asks about every linked channel; one album only its own.
        expect(
          channelAccess.filterAccessibleChannelIds.mock.calls.map((c) => c[2]),
        ).toEqual([[PRIVATE, OTHER], [OTHER]]);
        expect(channelAccess.filterAccessibleChannelIds).toHaveBeenCalledWith(
          CHAPTER,
          MEMBER,
          [PRIVATE, OTHER],
          { includeArchived: true },
        );
        expect(repo.listSummaries).toHaveBeenCalledWith(
          CHAPTER,
          [BLOCKED],
          [OTHER],
        );
        expect(repo.findVisiblePhotos).toHaveBeenCalledWith(
          CHAPTER,
          ALBUM,
          [BLOCKED],
          [OTHER],
        );
      });

      it('asks nothing of chat when no album keeps a channel', async () => {
        repo.findLinkedChannelIds.mockResolvedValue([]);
        repo.findById.mockResolvedValue(album());
        await service.list(CHAPTER, MEMBER);
        expect(channelAccess.filterAccessibleChannelIds).not.toHaveBeenCalled();
      });

      it("404s every route on it to someone who can't read the channel, an officer too", async () => {
        channelAccess.filterAccessibleChannelIds.mockResolvedValue(new Set());
        rbac.memberHasAnyPermission.mockResolvedValue(true);
        repo.findById.mockResolvedValue(
          album({ channel_id: PRIVATE, created_by: MEMBER }),
        );

        const attempts: Promise<unknown>[] = [
          service.get(ALBUM, CHAPTER, MEMBER),
          service.update(ALBUM, CHAPTER, MEMBER, { title: 'Mine now' }),
          service.remove(ALBUM, CHAPTER, MEMBER),
          service.addPhotos(ALBUM, CHAPTER, MEMBER, {
            chat_attachment_ids: ['att-1'],
          }),
          service.removePhoto(ALBUM, CHAPTER, MEMBER, 'p1'),
        ];
        for (const attempt of attempts) {
          await expect(attempt).rejects.toThrow(NotFoundException);
        }
        expect(repo.findVisiblePhotos).not.toHaveBeenCalled();
        expect(repo.update).not.toHaveBeenCalled();
        expect(repo.delete).not.toHaveBeenCalled();
        expect(repo.insertPhotos).not.toHaveBeenCalled();
        expect(repo.deletePhoto).not.toHaveBeenCalled();
      });

      it('loses it on the next request once taken out of the channel', async () => {
        channelAccess.filterAccessibleChannelIds
          .mockResolvedValueOnce(new Set([PRIVATE]))
          .mockResolvedValueOnce(new Set());
        await expect(
          service.get(ALBUM, CHAPTER, MEMBER),
        ).resolves.toMatchObject({ id: ALBUM });
        await expect(service.get(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('404s an album whose closed channel was deleted, to everyone', async () => {
        rbac.memberHasAnyPermission.mockResolvedValue(true);
        repo.findById.mockResolvedValue(
          album({
            channel_id: null,
            channel_deleted_at: '2026-12-01T00:00:00Z',
            created_by: MEMBER,
          }),
        );
        await expect(service.get(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
          NotFoundException,
        );
        await expect(service.remove(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
          NotFoundException,
        );
        expect(repo.delete).not.toHaveBeenCalled();
      });

      it('reads it for a member of the channel', async () => {
        channelAccess.filterAccessibleChannelIds.mockResolvedValue(
          new Set([PRIVATE]),
        );
        await expect(
          service.get(ALBUM, CHAPTER, MEMBER),
        ).resolves.toMatchObject({ id: ALBUM });
      });
    });

    it('answers every edit with the album as the reader sees it, without their blocked members', async () => {
      repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);

      await service.update(ALBUM, CHAPTER, CREATOR, { title: 'Spring' });
      await service.addPhotos(ALBUM, CHAPTER, CREATOR, {
        chat_attachment_ids: ['att-1'],
      });
      repo.deletePhoto.mockResolvedValue({
        id: 'p1',
        album_id: ALBUM,
        chapter_id: CHAPTER,
        added_by: MEMBER,
        storage_path: null,
        preview_storage_path: null,
        chat_attachment_id: 'att-1',
        width: null,
        height: null,
        thumbhash: null,
        created_at: '',
      });
      await service.removePhoto(ALBUM, CHAPTER, CREATOR, 'p1');

      expect(repo.findVisiblePhotos.mock.calls).toEqual([
        [CHAPTER, ALBUM, [BLOCKED], []],
        [CHAPTER, ALBUM, [BLOCKED], []],
        [CHAPTER, ALBUM, [BLOCKED], []],
      ]);
    });

    it('answers 404 for an album the chapter does not have', async () => {
      repo.findById.mockResolvedValue(null);

      await expect(service.get(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('covers with the first photo until one is chosen, and with the chosen one while it shows', async () => {
      repo.findVisiblePhotos.mockResolvedValue([shown('p1'), shown('p2')]);

      expect(await service.get(ALBUM, CHAPTER, MEMBER)).toMatchObject({
        cover_photo_id: 'p1',
        cover_chosen: false,
      });

      repo.findById.mockResolvedValue(album({ cover_photo_id: 'p2' }));
      expect(await service.get(ALBUM, CHAPTER, MEMBER)).toMatchObject({
        cover_photo_id: 'p2',
        cover_chosen: true,
      });

      // A chosen cover that no longer shows (its message was deleted, its
      // channel closed) falls back to the first photo.
      repo.findById.mockResolvedValue(album({ cover_photo_id: 'gone' }));
      expect(await service.get(ALBUM, CHAPTER, MEMBER)).toMatchObject({
        cover_photo_id: 'p1',
        cover_chosen: false,
      });
    });

    it('marks pulled photos as chat and leaves out one whose file cannot be signed', async () => {
      repo.findVisiblePhotos.mockResolvedValue([
        shown('p1', {
          bucket: 'chat',
          storage_path: 'chat/p1.jpg',
          preview_storage_path: null,
          chat_attachment_id: 'att-1',
          channel_id: 'chan-1',
          message_id: 'msg-1',
        }),
        shown('p2'),
      ]);
      storage.getSignedDownloadUrls.mockImplementation(
        async (bucket: string, paths: string[]) =>
          bucket === 'photos'
            ? {}
            : Object.fromEntries(paths.map((path) => [path, `u:${path}`])),
      );

      const view = await service.get(ALBUM, CHAPTER, MEMBER);

      expect(view.photos.map((p) => [p.id, p.source, p.preview_url])).toEqual([
        ['p1', 'chat', null],
      ]);
    });
  });

  describe('who may change an album', () => {
    it('refuses a member who neither made it nor holds albums:manage', async () => {
      await expect(
        service.update(ALBUM, CHAPTER, MEMBER, { title: 'Mine now' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(service.remove(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        service.removePhoto(ALBUM, CHAPTER, MEMBER, 'p1'),
      ).rejects.toThrow(ForbiddenException);
      expect(repo.update).not.toHaveBeenCalled();
      expect(repo.delete).not.toHaveBeenCalled();
      expect(repo.deletePhoto).not.toHaveBeenCalled();
    });

    it('lets the creator rename it', async () => {
      await service.update(ALBUM, CHAPTER, CREATOR, { title: '  Spring  ' });

      expect(repo.update).toHaveBeenCalledWith(ALBUM, CHAPTER, {
        title: 'Spring',
      });
    });

    it('lets an albums:manage holder delete anyone’s album, and deletes its uploads with their previews', async () => {
      rbac.memberHasAnyPermission.mockResolvedValue(true);
      repo.delete.mockResolvedValue([
        { storage_path: `${PREFIX}${U1}/a.jpg`, preview_storage_path: null },
      ]);

      await service.remove(ALBUM, CHAPTER, MEMBER);

      expect(storage.deleteFiles).toHaveBeenCalledWith('photos', [
        `${PREFIX}${U1}/a.jpg`,
        `${PREFIX}${U1}/preview/preview.jpg`,
      ]);
    });

    it('still answers when the files cannot be deleted', async () => {
      repo.delete.mockResolvedValue([
        { storage_path: `${PREFIX}${U1}/a.jpg`, preview_storage_path: null },
      ]);
      storage.deleteFiles.mockRejectedValue(new Error('storage down'));

      await expect(
        service.remove(ALBUM, CHAPTER, CREATOR),
      ).resolves.toBeUndefined();
    });

    it('takes a cover only from the photos the album shows, and null back to the first', async () => {
      repo.findVisiblePhotos.mockResolvedValue([shown('p1')]);

      await expect(
        service.update(ALBUM, CHAPTER, CREATOR, { cover_photo_id: 'other' }),
      ).rejects.toThrow(BadRequestException);

      await service.update(ALBUM, CHAPTER, CREATOR, { cover_photo_id: 'p1' });
      await service.update(ALBUM, CHAPTER, CREATOR, { cover_photo_id: null });

      expect(repo.update.mock.calls.map((call) => call[2])).toEqual([
        { cover_photo_id: 'p1' },
        { cover_photo_id: null },
      ]);
    });

    it('removing an uploaded photo deletes its file and its preview', async () => {
      repo.deletePhoto.mockResolvedValue({
        id: 'p1',
        album_id: ALBUM,
        chapter_id: CHAPTER,
        added_by: MEMBER,
        storage_path: `${PREFIX}${U1}/a.jpg`,
        preview_storage_path: null,
        chat_attachment_id: null,
        width: null,
        height: null,
        thumbhash: null,
        created_at: '',
      });

      await service.removePhoto(ALBUM, CHAPTER, CREATOR, 'p1');

      expect(storage.deleteFiles).toHaveBeenCalledWith('photos', [
        `${PREFIX}${U1}/a.jpg`,
        `${PREFIX}${U1}/preview/preview.jpg`,
      ]);
    });

    it("removing a chat photo leaves chat's file alone", async () => {
      repo.deletePhoto.mockResolvedValue({
        id: 'p1',
        album_id: ALBUM,
        chapter_id: CHAPTER,
        added_by: MEMBER,
        storage_path: null,
        preview_storage_path: null,
        chat_attachment_id: 'att-1',
        width: null,
        height: null,
        thumbhash: null,
        created_at: '',
      });

      await service.removePhoto(ALBUM, CHAPTER, CREATOR, 'p1');

      expect(storage.deleteFiles).not.toHaveBeenCalled();
    });
  });

  describe('adding photos', () => {
    it('lets any member add, uploads first and then chat photos', async () => {
      repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);

      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        uploads: [
          {
            storage_path: `${PREFIX}${U1}/a.jpg`,
            preview_storage_path: `${PREFIX}${U1}/preview/preview.jpg`,
            width: 4,
            height: 3,
            thumbhash: HASH,
          },
        ],
        chat_attachment_ids: ['att-1'],
      });

      expect(repo.insertPhotos).toHaveBeenCalledWith(CHAPTER, ALBUM, MEMBER, [
        {
          storage_path: `${PREFIX}${U1}/a.jpg`,
          preview_storage_path: `${PREFIX}${U1}/preview/preview.jpg`,
          width: 4,
          height: 3,
          thumbhash: HASH,
        },
        { chat_attachment_id: 'att-1' },
      ]);
    });

    it('refuses a chat photo from a channel not open to the whole chapter', async () => {
      for (const channel of [
        { type: 'PRIVATE', who_can_see: null, is_audit_log: false },
        { type: 'ROLE_GATED', who_can_see: ['role:r1'], is_audit_log: false },
        { type: 'PUBLIC', who_can_see: null, is_audit_log: true },
      ]) {
        repo.findPullableAttachments.mockResolvedValue([
          pullable('att-1', { channel }),
        ]);

        await expect(
          service.addPhotos(ALBUM, CHAPTER, MEMBER, {
            chat_attachment_ids: ['att-1'],
          }),
        ).rejects.toThrow(ForbiddenException);
      }
      expect(repo.insertPhotos).not.toHaveBeenCalled();
    });

    it('refuses a chat attachment that is gone, deleted, not a photo or from another chapter', async () => {
      for (const found of [
        [],
        [pullable('att-1', { message_is_deleted: true })],
        [pullable('att-1', { content_type: 'application/pdf' })],
        [pullable('att-1', { external_url: 'https://cdn.example/x.png' })],
      ]) {
        repo.findPullableAttachments.mockResolvedValue(found);

        await expect(
          service.addPhotos(ALBUM, CHAPTER, MEMBER, {
            chat_attachment_ids: ['att-1'],
          }),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('skips a chat photo the album already holds', async () => {
      repo.findPullableAttachments.mockResolvedValue([
        pullable('att-1'),
        pullable('att-2'),
      ]);
      repo.findPulledAttachmentIds.mockResolvedValue(['att-1']);

      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        chat_attachment_ids: ['att-1', 'att-2'],
      });

      expect(repo.insertPhotos).toHaveBeenCalledWith(CHAPTER, ALBUM, MEMBER, [
        { chat_attachment_id: 'att-2' },
      ]);
    });

    it("refuses an upload path outside the chapter's photos folder or never uploaded", async () => {
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `chapters/other/photos/${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(BadRequestException);

      storage.listFiles.mockResolvedValue([]);
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repo.insertPhotos).not.toHaveBeenCalled();
    });

    it('drops a preview path that is not the one minted for that photo, and a malformed thumbhash', async () => {
      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        uploads: [
          {
            storage_path: `${PREFIX}${U1}/a.jpg`,
            preview_storage_path: `${PREFIX}${U2}/preview/preview.jpg`,
            thumbhash: '<script>',
          },
        ],
      });

      expect(repo.insertPhotos.mock.calls[0][3]).toEqual([
        {
          storage_path: `${PREFIX}${U1}/a.jpg`,
          preview_storage_path: null,
          width: null,
          height: null,
          thumbhash: null,
        },
      ]);
    });

    it("refuses another photo's preview copy claimed as an upload", async () => {
      storage.listFiles.mockResolvedValue([
        `${PREFIX}${U1}/preview/preview.jpg`,
      ]);

      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/preview/preview.jpg` }],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repo.insertPhotos).not.toHaveBeenCalled();
    });

    it('drops a thumbhash that matches the pattern but would crash a decoder (#3879)', async () => {
      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg`, thumbhash: 'AAAA' }],
      });

      expect(repo.insertPhotos.mock.calls[0][3]).toEqual([
        expect.objectContaining({ thumbhash: null }),
      ]);
    });

    it('refuses an add that would take the album past its cap', async () => {
      repo.countPhotos.mockResolvedValue(ALBUM_PHOTOS_MAX);

      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("strips each upload's location, its preview copy's too, before the rows are written (#6470)", async () => {
      storage.downloadFile = downloadsGeotaggedPhoto();

      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        uploads: [
          {
            storage_path: `${PREFIX}${U1}/a.jpg`,
            preview_storage_path: `${PREFIX}${U1}/preview/preview.jpg`,
          },
          { storage_path: `${PREFIX}${U2}/a.jpg` },
        ],
      });

      for (const path of [
        `${PREFIX}${U1}/a.jpg`,
        `${PREFIX}${U1}/preview/preview.jpg`,
        `${PREFIX}${U2}/a.jpg`,
      ]) {
        expect(storage.uploadFile).toHaveBeenCalledWith(
          'photos',
          path,
          CLEAN_PHOTO,
          'image/jpeg',
        );
      }
      expect(storage.uploadFile).toHaveBeenCalledTimes(3);
      expect(
        Math.max(...storage.uploadFile.mock.invocationCallOrder),
      ).toBeLessThan(repo.insertPhotos.mock.invocationCallOrder[0]);
    });

    it('rewrites no photo when the add is refused first (#6470)', async () => {
      storage.downloadFile = downloadsGeotaggedPhoto();
      repo.countPhotos.mockResolvedValue(ALBUM_PHOTOS_MAX);

      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('refuses an empty add, and says so when a racing write took a photo first', async () => {
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {}),
      ).rejects.toThrow(BadRequestException);

      repo.insertPhotos.mockResolvedValue('duplicate');
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('pulling from a channel', () => {
    it("lists an open channel's photos newest first, with a cursor on a full page", async () => {
      const rows = Array.from({ length: CHANNEL_PHOTOS_PAGE }, (_, i) => ({
        id: `att-${i}`,
        message_id: `msg-${i}`,
        bucket: 'chat',
        storage_path: `chat/${i}.jpg`,
        preview_storage_path: null,
        width: null,
        height: null,
        thumbhash: null,
        sender_id: CREATOR,
        created_at: `2026-11-01T00:00:${String(59 - i).padStart(2, '0')}Z`,
      }));
      repo.findChannelPhotos.mockResolvedValue(rows);

      const page = await service.listChannelPhotos(
        CHAPTER,
        MEMBER,
        'chan-1',
        null,
      );

      expect(repo.findChannelPhotos).toHaveBeenCalledWith(
        CHAPTER,
        'chan-1',
        null,
        CHANNEL_PHOTOS_PAGE,
        [BLOCKED],
      );
      expect(page.photos[0]).toMatchObject({
        attachment_id: 'att-0',
        message_id: 'msg-0',
      });
      expect(page.next_before).toBe(channelPhotosCursor(rows[rows.length - 1]));
    });

    it('pages by time and id, so photos sharing a time are not skipped', async () => {
      const id = '0a000000-0000-4000-8000-0000000000aa';
      const cursor = channelPhotosCursor({
        created_at: '2026-11-01T00:00:00.000Z',
        id,
      });

      await service.listChannelPhotos(
        CHAPTER,
        MEMBER,
        'chan-1',
        parseChannelPhotosCursor(cursor),
      );

      expect(repo.findChannelPhotos.mock.calls[0][2]).toEqual({
        created_at: '2026-11-01T00:00:00.000Z',
        id,
      });
      expect(() => parseChannelPhotosCursor('2026-11-01')).toThrow(
        BadRequestException,
      );
      expect(() => parseChannelPhotosCursor('not a time|' + id)).toThrow(
        BadRequestException,
      );
    });

    it('refuses a channel not open to the whole chapter, and 404s one the chapter lacks', async () => {
      repo.findChannel.mockResolvedValue({
        name: 'officers',
        type: 'PRIVATE',
        who_can_see: null,
        is_audit_log: false,
      });
      await expect(
        service.listChannelPhotos(CHAPTER, MEMBER, 'chan-1', null),
      ).rejects.toThrow(ForbiddenException);

      repo.findChannel.mockResolvedValue(null);
      await expect(
        service.listChannelPhotos(CHAPTER, MEMBER, 'chan-1', null),
      ).rejects.toThrow(NotFoundException);
      expect(repo.findChannelPhotos).not.toHaveBeenCalled();
    });
  });

  describe('upload URLs', () => {
    it('mints each under the chapter photos folder, with its preview beside it', async () => {
      const { tickets } = await service.requestUploadUrls(CHAPTER, [
        {
          filename: 'party.jpg',
          content_type: 'image/jpeg',
          with_preview: true,
        },
      ]);

      expect(tickets[0].storage_path.startsWith(PREFIX)).toBe(true);
      expect(tickets[0].preview_storage_path).toBe(
        `${tickets[0].storage_path.slice(0, tickets[0].storage_path.lastIndexOf('/'))}/preview/preview.jpg`,
      );
      expect(storage.getSignedUploadUrl).toHaveBeenCalledWith(
        'photos',
        tickets[0].storage_path,
        'image/jpeg',
      );
    });

    it('refuses a file that is not a photo', async () => {
      await expect(
        service.requestUploadUrls(CHAPTER, [
          { filename: 'notes.pdf', content_type: 'application/pdf' },
        ]),
      ).rejects.toThrow(BadRequestException);
      expect(storage.getSignedUploadUrl).not.toHaveBeenCalled();
    });
  });

  describe("a channel's album (#6438)", () => {
    it("caps the channel album in the database at the album's own cap", () => {
      // The trigger and set_channel_photo_album copy ALBUM_PHOTOS_MAX as a
      // literal; a change to the constant has to move them too.
      // 20261201175306 redefines both, so each file holds the pair.
      for (const file of [
        '20261201175116_channel_photo_albums.sql',
        '20261201175306_private_channel_photo_albums.sql',
      ]) {
        const sql = readFileSync(
          join(__dirname, '../../../../../supabase/migrations', file),
          'utf8',
        );
        const caps = [...sql.matchAll(/(?:< |greatest\()(\d+)/g)].map((m) =>
          Number(m[1]),
        );
        expect(caps).toEqual([ALBUM_PHOTOS_MAX, ALBUM_PHOTOS_MAX]);
      }
    });

    const CHANNEL = 'chan-1';

    it('reads the switch: off with no album, then on with its album', async () => {
      await expect(
        service.channelAlbum(CHAPTER, CREATOR, CHANNEL),
      ).resolves.toEqual({
        channel_id: CHANNEL,
        open: true,
        can_keep: true,
        following: false,
        album: null,
      });

      repo.findChannelAlbum.mockResolvedValue(
        album({ channel_id: CHANNEL, follows_channel: true, title: 'flicks' }),
      );
      await expect(
        service.channelAlbum(CHAPTER, CREATOR, CHANNEL),
      ).resolves.toEqual({
        channel_id: CHANNEL,
        open: true,
        can_keep: true,
        following: true,
        album: { id: ALBUM, title: 'flicks' },
      });
    });

    it('turns it on titled with the channel name, crediting the officer', async () => {
      repo.findChannelAlbum.mockResolvedValue(
        album({ channel_id: CHANNEL, follows_channel: true, title: 'flicks' }),
      );
      const view = await service.setChannelAlbum(
        CHAPTER,
        CREATOR,
        CHANNEL,
        true,
      );

      expect(repo.setChannelAlbum).toHaveBeenCalledWith(
        CHAPTER,
        CHANNEL,
        true,
        'flicks',
        CREATOR,
      );
      expect(view.following).toBe(true);
      expect(view.album).toEqual({ id: ALBUM, title: 'flicks' });
    });

    it('keeps an album for a private channel, which only its readers see (#6439 A)', async () => {
      repo.findChannel.mockResolvedValue({
        ...OPEN_CHANNEL,
        type: 'PRIVATE',
      });
      repo.findChannelAlbum.mockResolvedValue(
        album({ channel_id: CHANNEL, follows_channel: true, title: 'flicks' }),
      );
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).resolves.toMatchObject({
        open: false,
        can_keep: true,
        following: true,
      });
      expect(repo.setChannelAlbum).toHaveBeenCalledWith(
        CHAPTER,
        CHANNEL,
        true,
        'flicks',
        CREATOR,
      );
    });

    it('keeps one for a channel limited to some roles too', async () => {
      repo.findChannel.mockResolvedValue({
        ...OPEN_CHANNEL,
        who_can_see: ['tier:officers'],
      });
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).resolves.toMatchObject({ open: false, can_keep: true });
    });

    it('refuses on for a DM, a group DM or the audit log, but lets it go off', async () => {
      for (const channel of [
        { ...OPEN_CHANNEL, type: 'DM' },
        { ...OPEN_CHANNEL, type: 'GROUP_DM' },
        { ...OPEN_CHANNEL, is_audit_log: true },
      ]) {
        repo.findChannel.mockResolvedValue(channel);
        await expect(
          service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
        ).rejects.toThrow(ForbiddenException);
      }
      expect(repo.setChannelAlbum).not.toHaveBeenCalled();

      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, false),
      ).resolves.toMatchObject({ can_keep: false, following: false });
    });

    it("404s the switch, either way, to someone who can't read the channel", async () => {
      channelAccess.canRead.mockResolvedValue(false);
      await expect(
        service.channelAlbum(CHAPTER, CREATOR, CHANNEL),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, false),
      ).rejects.toThrow(NotFoundException);
      expect(repo.findChannelAlbum).not.toHaveBeenCalled();
      expect(repo.setChannelAlbum).not.toHaveBeenCalled();
      expect(channelAccess.canRead).toHaveBeenCalledWith(
        CHANNEL,
        CHAPTER,
        CREATOR,
      );
    });

    it('refuses when the channel closed between the read and the write', async () => {
      repo.setChannelAlbum.mockResolvedValue('closed');
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).rejects.toThrow(ForbiddenException);
    });

    it('404s a channel the chapter lacks', async () => {
      repo.findChannel.mockResolvedValue(null);
      await expect(
        service.channelAlbum(CHAPTER, CREATOR, CHANNEL),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).rejects.toThrow(NotFoundException);
    });

    it('titles the album within an album title, never blank', () => {
      expect(channelAlbumTitle('  flicks ')).toBe('flicks');
      expect(channelAlbumTitle('x'.repeat(120))).toHaveLength(80);
      expect(channelAlbumTitle('   ')).toBe('Channel photos');
      // An emoji straddling the cut is kept whole or left out, never split.
      const title = channelAlbumTitle(`${'x'.repeat(79)}📸📸`);
      expect(Array.from(title)).toHaveLength(80);
      expect(title.endsWith('📸')).toBe(true);
      expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    });
  });
});
