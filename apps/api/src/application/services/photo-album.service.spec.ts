import {
  ALBUM_PAGE_MAX,
  ALBUM_PHOTOS_MAX,
  CHANNEL_PHOTOS_PAGE,
} from '@repo/validation';
import {
  PhotoAlbumService,
  albumUploadPrefix,
  channelAlbumTitle,
  parsePhotosCursor,
  photosCursor,
} from './photo-album.service';
import type { IPhotoAlbumRepository } from '#domain/repositories/photo-album.repository.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import type {
  PhotoAlbum,
  PhotoAlbumPhoto,
  PhotoAlbumSummary,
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
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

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

const OPEN_CHANNEL = {
  id: 'chan-open',
  name: 'flicks',
  type: 'PUBLIC',
  who_can_see: null,
  is_audit_log: false,
};
const LOCKED = 'chan-locked';
/** A channel only some of the chapter reads. */
const LOCKED_CHANNEL = {
  ...OPEN_CHANNEL,
  id: LOCKED,
  name: 'officers',
  type: 'PRIVATE',
};

function album(extra: Partial<PhotoAlbum> = {}): PhotoAlbum {
  return {
    id: ALBUM,
    chapter_id: CHAPTER,
    title: 'Formal',
    cover_photo_id: null,
    cover_focus_x: null,
    cover_focus_y: null,
    created_by: CREATOR,
    channel_id: null,
    follows_channel: false,
    limited_to_channel_id: null,
    channel_deleted_at: null,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...extra,
  };
}

/** The album as the database sums it up for a reader; empty unless told. */
function summary(extra: Partial<PhotoAlbumSummary> = {}): PhotoAlbumSummary {
  return {
    id: ALBUM,
    title: 'Formal',
    created_by: CREATOR,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    photo_count: 0,
    cover_id: null,
    cover_bucket: null,
    cover_storage_path: null,
    cover_preview_storage_path: null,
    cover_width: null,
    cover_height: null,
    cover_thumbhash: null,
    cover_chosen: false,
    cover_first: false,
    cover_focus_x: null,
    cover_focus_y: null,
    limited_to_id: null,
    limited_to_name: null,
    first_posted_at: null,
    last_posted_at: null,
    contributor_ids: [],
    contributor_count: 0,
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
    channel: OPEN_CHANNEL,
    message_is_deleted: false,
    ...extra,
  };
}

/** A photo row as removing it hands it back: pulled from chat unless told. */
function removedRow(extra: Partial<PhotoAlbumPhoto> = {}): PhotoAlbumPhoto {
  return {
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
    readableOrNotFound: jest.Mock;
    filterAccessibleChannelIds: jest.Mock;
  };
  let service: PhotoAlbumService;

  beforeEach(() => {
    repo = {
      listSummaries: jest.fn().mockResolvedValue([summary()]),
      findById: jest.fn().mockResolvedValue(album()),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue(album()),
      delete: jest.fn().mockResolvedValue([]),
      findPhotoPage: jest.fn().mockResolvedValue([]),
      showsPhoto: jest.fn().mockResolvedValue(true),
      findAlbumChannelIds: jest.fn().mockResolvedValue([]),
      countPhotos: jest.fn().mockResolvedValue(0),
      findPulledAttachmentIds: jest.fn().mockResolvedValue([]),
      findUploadPathsIn: jest.fn().mockResolvedValue([]),
      addPhotos: jest.fn().mockResolvedValue('added'),
      deletePhoto: jest.fn(),
      findPullableAttachments: jest.fn().mockResolvedValue([]),
      findSourceChannels: jest.fn().mockResolvedValue([]),
      findChannelAlbum: jest.fn().mockResolvedValue(null),
      setChannelAlbum: jest.fn().mockResolvedValue('set'),
      findChannelPhotos: jest.fn().mockResolvedValue([]),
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
      readableOrNotFound: jest.fn().mockResolvedValue(OPEN_CHANNEL),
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

  /** From here on, chat answers that the reader reads only these channels. */
  const readsOnly = (...channelIds: string[]) => {
    channelAccess.filterAccessibleChannelIds.mockImplementation(
      async (_chapter: string, _user: string, ids: string[]) =>
        new Set(ids.filter((id) => channelIds.includes(id))),
    );
  };

  describe('reading', () => {
    it("lists albums with a signed cover, hiding the reader's blocked members", async () => {
      repo.listSummaries.mockResolvedValue([
        summary({
          photo_count: 3,
          cover_id: 'p1',
          cover_bucket: 'chat',
          cover_storage_path: 'chat/p1.jpg',
          cover_preview_storage_path: 'chat/preview/preview.jpg',
          cover_width: 4,
          cover_height: 3,
        }),
      ]);

      const [listed] = await service.list(CHAPTER, MEMBER);

      expect(repo.listSummaries).toHaveBeenCalledWith(CHAPTER, [BLOCKED], []);
      expect(listed.cover).toEqual({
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
      expect(listed.cover_photo_id).toBe('p1');
      expect(listed.can_edit).toBe(false);
    });

    it('lets the creator, and an albums:manage holder, edit', async () => {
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

      expect(repo.findPhotoPage).toHaveBeenCalledWith(
        CHAPTER,
        ALBUM,
        [BLOCKED],
        [],
        null,
        ALBUM_PAGE_MAX,
      );
      // Its count, cover and people leave them out too.
      expect(repo.listSummaries).toHaveBeenCalledWith(
        CHAPTER,
        [BLOCKED],
        [],
        ALBUM,
      );
    });

    describe('access follows the channel (#6439 A)', () => {
      const OTHER = 'chan-other';

      it('passes the channels behind the albums that the reader reads to every read', async () => {
        repo.findAlbumChannelIds.mockImplementation(
          async (_chapter, albumId) => (albumId ? [LOCKED] : [LOCKED, OTHER]),
        );
        repo.findById.mockResolvedValue(album({ channel_id: LOCKED }));
        readsOnly(LOCKED);

        await service.list(CHAPTER, MEMBER);
        await service.get(ALBUM, CHAPTER, MEMBER);

        // Archived or not: an archived channel's photos are still its readers'.
        expect(channelAccess.filterAccessibleChannelIds.mock.calls).toEqual([
          [CHAPTER, MEMBER, [LOCKED, OTHER], { includeArchived: true }],
          [CHAPTER, MEMBER, [LOCKED], { includeArchived: true }],
        ]);
        expect(repo.listSummaries.mock.calls).toEqual([
          [CHAPTER, [BLOCKED], [LOCKED]],
          [CHAPTER, [BLOCKED], [LOCKED], ALBUM],
        ]);
        expect(repo.findPhotoPage.mock.calls[0].slice(0, 4)).toEqual([
          CHAPTER,
          ALBUM,
          [BLOCKED],
          [LOCKED],
        ]);
      });

      it("opens an album everyone sees that holds photos from a channel the reader can't read, without that channel", async () => {
        repo.findAlbumChannelIds.mockResolvedValue([LOCKED, OTHER]);
        readsOnly(OTHER);

        await expect(
          service.get(ALBUM, CHAPTER, MEMBER),
        ).resolves.toMatchObject({ id: ALBUM });
        expect(repo.findPhotoPage.mock.calls[0][3]).toEqual([OTHER]);
      });

      describe.each([
        ['keeps', { channel_id: LOCKED }],
        ['limits', { limited_to_channel_id: LOCKED }],
      ])('an album a locked channel %s', (_ties, tie) => {
        beforeEach(() => {
          repo.findAlbumChannelIds.mockResolvedValue([LOCKED]);
          repo.findById.mockResolvedValue(album(tie));
        });

        it("404s on every route to someone who can't read the channel, its maker and an officer too", async () => {
          readsOnly();
          rbac.memberHasAnyPermission.mockResolvedValue(true);
          repo.findById.mockResolvedValue(
            album({ ...tie, created_by: MEMBER }),
          );
          repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);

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
            await expect(attempt).rejects.toThrow(
              new NotFoundError('Album not found'),
            );
          }
          expect(repo.findPhotoPage).not.toHaveBeenCalled();
          expect(repo.update).not.toHaveBeenCalled();
          expect(repo.delete).not.toHaveBeenCalled();
          expect(repo.addPhotos).not.toHaveBeenCalled();
          expect(repo.deletePhoto).not.toHaveBeenCalled();
        });

        it('opens for a member of the channel, and closes on their next request once taken out of it', async () => {
          readsOnly(LOCKED);
          await expect(
            service.get(ALBUM, CHAPTER, MEMBER),
          ).resolves.toMatchObject({ id: ALBUM });

          readsOnly();
          await expect(service.get(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
            NotFoundError,
          );
        });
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
          NotFoundError,
        );
        await expect(service.remove(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
          NotFoundError,
        );
        expect(repo.delete).not.toHaveBeenCalled();
      });
    });

    it('answers every edit with the album as the reader sees it, without their blocked members', async () => {
      repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);

      await service.update(ALBUM, CHAPTER, CREATOR, { title: 'Spring' });
      await service.addPhotos(ALBUM, CHAPTER, CREATOR, {
        chat_attachment_ids: ['att-1'],
      });
      repo.deletePhoto.mockResolvedValue(removedRow());
      await service.removePhoto(ALBUM, CHAPTER, CREATOR, 'p1');

      const firstPage = [CHAPTER, ALBUM, [BLOCKED], [], null, ALBUM_PAGE_MAX];
      expect(repo.findPhotoPage.mock.calls).toEqual([
        firstPage,
        firstPage,
        firstPage,
      ]);
      const summed = [CHAPTER, [BLOCKED], [], ALBUM];
      expect(repo.listSummaries.mock.calls).toEqual([summed, summed, summed]);
    });

    it('answers 404 for an album the chapter does not have', async () => {
      repo.findById.mockResolvedValue(null);

      await expect(service.get(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
        NotFoundError,
      );
    });

    it('answers 404 when the album went, or closed to the reader, between its two reads', async () => {
      repo.listSummaries.mockResolvedValue([]);

      await expect(service.get(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
        NotFoundError,
      );
    });

    it('opens on its cover, held where it was set, with its days, its people and its lock', async () => {
      // Which photo covers it, and whether that was chosen, is the database's
      // answer (`photo_album_summaries`, driven by the PGlite tier), and so is
      // how many of its people are named.
      const people = [MEMBER, CREATOR, 'u-3', 'u-4', 'u-5', 'u-6'];
      repo.listSummaries.mockResolvedValue([
        summary({
          photo_count: 12,
          cover_id: 'p2',
          cover_bucket: 'photos',
          cover_storage_path: `${PREFIX}${U2}/a.jpg`,
          cover_chosen: true,
          cover_first: true,
          // The left edge: a zero is a place, not "none set".
          cover_focus_x: 0,
          cover_focus_y: 20,
          limited_to_id: LOCKED,
          limited_to_name: 'officers',
          first_posted_at: '2026-10-02T00:00:00Z',
          last_posted_at: '2026-10-04T00:00:00Z',
          contributor_ids: people,
          contributor_count: 7,
        }),
      ]);
      // The cover isn't on this page, and is signed all the same.
      repo.findPhotoPage.mockResolvedValue([shown('p1')]);

      const view = await service.get(ALBUM, CHAPTER, MEMBER);

      expect(view).toMatchObject({
        photo_count: 12,
        cover: { url: `https://signed/photos/${PREFIX}${U2}/a.jpg` },
        cover_photo_id: 'p2',
        cover_chosen: true,
        cover_first: true,
        cover_focus: { x: 0, y: 20 },
        limited_to: { id: LOCKED, name: 'officers' },
        first_posted_at: '2026-10-02T00:00:00Z',
        last_posted_at: '2026-10-04T00:00:00Z',
        contributors: { user_ids: people, count: 7 },
      });
      expect(view.photos.map((photo) => photo.id)).toEqual(['p1']);
    });

    it('says when an album has no cover, no place set for it and no lock', async () => {
      await expect(service.get(ALBUM, CHAPTER, MEMBER)).resolves.toMatchObject({
        cover: null,
        cover_photo_id: null,
        cover_chosen: false,
        cover_first: false,
        cover_focus: null,
        limited_to: null,
        first_posted_at: null,
        last_posted_at: null,
        contributors: { user_ids: [], count: 0 },
      });
    });

    it('pages: reads after the cursor it was given, and hands on one only from a full page', async () => {
      const last = shown(U2, {
        created_at: '2026-11-03T10:00:00.123456+00:00',
      });
      repo.findPhotoPage.mockResolvedValue([shown(U1), last]);

      const full = await service.get(ALBUM, CHAPTER, MEMBER, { limit: 2 });
      const after = parsePhotosCursor(full.next_after ?? '');
      expect(after).toEqual({ created_at: last.created_at, id: U2 });

      repo.findPhotoPage.mockResolvedValue([shown('p3')]);
      const short = await service.get(ALBUM, CHAPTER, MEMBER, {
        after,
        limit: 2,
      });

      expect(
        repo.findPhotoPage.mock.calls.map((call) => call.slice(4)),
      ).toEqual([
        [null, 2],
        [after, 2],
      ]);
      expect(short.next_after).toBeNull();
    });

    it("pages past a photo whose file can't be signed, so the rest still load", async () => {
      repo.findPhotoPage.mockResolvedValue([
        shown(U1),
        shown(U2, { bucket: 'chat', preview_storage_path: null }),
      ]);
      storage.getSignedDownloadUrls.mockImplementation(
        async (bucket: string, paths: string[]) =>
          bucket === 'chat'
            ? {}
            : Object.fromEntries(paths.map((path) => [path, `u:${path}`])),
      );

      const view = await service.get(ALBUM, CHAPTER, MEMBER, { limit: 2 });

      expect(view.photos.map((photo) => photo.id)).toEqual([U1]);
      expect(parsePhotosCursor(view.next_after ?? '').id).toBe(U2);
    });

    it("says a member's next photos can limit the album only while it is theirs, empty and tied to no channel", async () => {
      const canLimit = async (userId: string) =>
        (await service.get(ALBUM, CHAPTER, userId)).can_limit;
      repo.findAlbumChannelIds.mockResolvedValue([LOCKED]);

      expect(await canLimit(CREATOR)).toBe(true);
      expect(await canLimit(MEMBER)).toBe(false);

      repo.findById.mockResolvedValue(album({ limited_to_channel_id: LOCKED }));
      expect(await canLimit(CREATOR)).toBe(false);
      repo.findById.mockResolvedValue(album({ channel_id: LOCKED }));
      expect(await canLimit(CREATOR)).toBe(false);

      // Every row counts, shown to its maker or not: the database refuses a
      // limit on any photo at all.
      repo.findById.mockResolvedValue(album());
      repo.countPhotos.mockResolvedValue(1);
      expect(await canLimit(CREATOR)).toBe(false);
      expect(repo.countPhotos).toHaveBeenCalledWith(CHAPTER, ALBUM);
    });

    it('marks pulled photos as chat and leaves out one whose file cannot be signed', async () => {
      repo.findPhotoPage.mockResolvedValue([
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

  it('makes an empty album, titled without its outer spaces, that its maker can edit and limit', async () => {
    repo.create.mockResolvedValue(album({ title: 'Spring' }));

    await expect(
      service.create(CHAPTER, CREATOR, '  Spring  '),
    ).resolves.toMatchObject({
      id: ALBUM,
      title: 'Spring',
      photo_count: 0,
      can_edit: true,
      can_limit: true,
      limited_to: null,
      photos: [],
      next_after: null,
    });
    expect(repo.create).toHaveBeenCalledWith({
      chapter_id: CHAPTER,
      title: 'Spring',
      created_by: CREATOR,
    });
  });

  describe('who may change an album', () => {
    it('refuses a member who neither made it nor holds albums:manage', async () => {
      await expect(
        service.update(ALBUM, CHAPTER, MEMBER, { title: 'Mine now' }),
      ).rejects.toThrow(NotAllowedError);
      await expect(service.remove(ALBUM, CHAPTER, MEMBER)).rejects.toThrow(
        NotAllowedError,
      );
      await expect(
        service.removePhoto(ALBUM, CHAPTER, MEMBER, 'p1'),
      ).rejects.toThrow(NotAllowedError);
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
      repo.findAlbumChannelIds.mockResolvedValue([LOCKED]);
      repo.showsPhoto.mockImplementation(
        async (_chapter, _album, photoId) => photoId === 'p1',
      );

      await expect(
        service.update(ALBUM, CHAPTER, CREATOR, { cover_photo_id: 'other' }),
      ).rejects.toThrow(InvalidInputError);
      expect(repo.update).not.toHaveBeenCalled();

      await service.update(ALBUM, CHAPTER, CREATOR, { cover_photo_id: 'p1' });
      await service.update(ALBUM, CHAPTER, CREATOR, { cover_photo_id: null });

      // Asked as the one choosing it sees the album.
      expect(repo.showsPhoto).toHaveBeenLastCalledWith(
        CHAPTER,
        ALBUM,
        'p1',
        [BLOCKED],
        [LOCKED],
      );
      expect(
        repo.update.mock.calls.map((call) => call[2].cover_photo_id),
      ).toEqual(['p1', null]);
    });

    it('holds a new cover where it was set, in whole percent, and never where the last one was', async () => {
      repo.findById.mockResolvedValue(
        album({ cover_photo_id: 'p1', cover_focus_x: 10, cover_focus_y: 90 }),
      );
      const written = async (
        input: Parameters<PhotoAlbumService['update']>[3],
      ) => {
        await service.update(ALBUM, CHAPTER, CREATOR, input);
        return repo.update.mock.lastCall?.[2];
      };

      expect(
        await written({
          cover_photo_id: 'p2',
          cover_focus: { x: 33.4, y: 66.5 },
        }),
      ).toEqual({ cover_photo_id: 'p2', cover_focus_x: 33, cover_focus_y: 67 });

      const middle = { cover_focus_x: null, cover_focus_y: null };
      expect(await written({ cover_photo_id: 'p3' })).toEqual({
        cover_photo_id: 'p3',
        ...middle,
      });
      // With no cover chosen there is nothing for a place to belong to.
      expect(
        await written({ cover_photo_id: null, cover_focus: { x: 5, y: 5 } }),
      ).toEqual({ cover_photo_id: null, ...middle });
    });

    it('refuses a place for the cover without the cover it belongs to', async () => {
      for (const cover_focus of [{ x: 50, y: 50 }, null]) {
        await expect(
          service.update(ALBUM, CHAPTER, CREATOR, {
            title: 'Spring',
            cover_focus,
          }),
        ).rejects.toThrow(InvalidInputError);
      }
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('removing an uploaded photo deletes its file and its preview', async () => {
      repo.deletePhoto.mockResolvedValue(
        removedRow({
          storage_path: `${PREFIX}${U1}/a.jpg`,
          chat_attachment_id: null,
        }),
      );

      await service.removePhoto(ALBUM, CHAPTER, CREATOR, 'p1');

      expect(storage.deleteFiles).toHaveBeenCalledWith('photos', [
        `${PREFIX}${U1}/a.jpg`,
        `${PREFIX}${U1}/preview/preview.jpg`,
      ]);
    });

    it("removing a chat photo leaves chat's file alone", async () => {
      repo.deletePhoto.mockResolvedValue(removedRow());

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

      expect(repo.addPhotos).toHaveBeenCalledWith(
        CHAPTER,
        ALBUM,
        MEMBER,
        [
          {
            storage_path: `${PREFIX}${U1}/a.jpg`,
            preview_storage_path: `${PREFIX}${U1}/preview/preview.jpg`,
            width: 4,
            height: 3,
            thumbhash: HASH,
          },
          { chat_attachment_id: 'att-1' },
        ],
        {
          max: ALBUM_PHOTOS_MAX,
          lockedChannelId: null,
          toldChannelId: undefined,
        },
      );
    });

    it('takes a photo from a locked channel its member reads', async () => {
      readsOnly(LOCKED);
      repo.findPullableAttachments.mockResolvedValue([
        pullable('att-1', { channel: LOCKED_CHANNEL }),
      ]);

      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        chat_attachment_ids: ['att-1'],
      });

      expect(channelAccess.filterAccessibleChannelIds).toHaveBeenCalledWith(
        CHAPTER,
        MEMBER,
        [LOCKED],
        { includeArchived: true },
      );
      expect(repo.addPhotos.mock.calls[0][3]).toEqual([
        { chat_attachment_id: 'att-1' },
      ]);
    });

    it("answers for a photo in a channel the member can't read as for one that's gone", async () => {
      readsOnly(OPEN_CHANNEL.id);
      const refusal = () =>
        service
          .addPhotos(ALBUM, CHAPTER, MEMBER, {
            chat_attachment_ids: ['att-open', 'att-1'],
          })
          .then(
            () => null,
            (error: unknown) => error,
          );

      repo.findPullableAttachments.mockResolvedValue([pullable('att-open')]);
      const gone = await refusal();
      repo.findPullableAttachments.mockResolvedValue([
        pullable('att-open'),
        pullable('att-1', { channel: LOCKED_CHANNEL }),
      ]);
      const unreadable = await refusal();

      expect(gone).toBeInstanceOf(InvalidInputError);
      expect(unreadable).toEqual(gone);
      expect(unreadable).toBeInstanceOf(InvalidInputError);
      expect(repo.addPhotos).not.toHaveBeenCalled();
    });

    it('refuses a photo from a DM, a group DM or the audit log, though its member reads it', async () => {
      for (const channel of [
        { ...LOCKED_CHANNEL, type: 'DM' },
        { ...LOCKED_CHANNEL, type: 'GROUP_DM' },
        { ...OPEN_CHANNEL, is_audit_log: true },
      ]) {
        repo.findPullableAttachments.mockResolvedValue([
          pullable('att-1', { channel }),
        ]);

        await expect(
          service.addPhotos(ALBUM, CHAPTER, MEMBER, {
            chat_attachment_ids: ['att-1'],
          }),
        ).rejects.toThrow(InvalidInputError);
      }
      expect(repo.addPhotos).not.toHaveBeenCalled();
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
        ).rejects.toThrow(InvalidInputError);
      }
      expect(repo.addPhotos).not.toHaveBeenCalled();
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

      expect(repo.addPhotos.mock.calls[0][3]).toEqual([
        { chat_attachment_id: 'att-2' },
      ]);
    });

    it('answers with the album, writing nothing, when it already holds them all', async () => {
      repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);
      repo.findPulledAttachmentIds.mockResolvedValue(['att-1']);

      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          chat_attachment_ids: ['att-1'],
        }),
      ).resolves.toMatchObject({ id: ALBUM });
      expect(repo.addPhotos).not.toHaveBeenCalled();
    });

    it('skips one it already holds though its message was deleted since', async () => {
      repo.findPullableAttachments.mockResolvedValue([
        pullable('att-1', { message_is_deleted: true }),
        pullable('att-2'),
      ]);
      repo.findPulledAttachmentIds.mockResolvedValue(['att-1']);

      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        chat_attachment_ids: ['att-1', 'att-2'],
      });

      expect(repo.addPhotos.mock.calls[0][3]).toEqual([
        { chat_attachment_id: 'att-2' },
      ]);
    });

    it("says one it holds is gone to a member who can't read its channel", async () => {
      repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);
      repo.findPulledAttachmentIds.mockResolvedValue(['att-1']);
      channelAccess.filterAccessibleChannelIds.mockResolvedValue(new Set());

      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          chat_attachment_ids: ['att-1'],
        }),
      ).rejects.toThrow('no longer in chat');
    });

    it('skips an upload the album already holds, and answers with the album when that is all of them (#9488)', async () => {
      const uploads = [U1, U2].map((id) => ({
        storage_path: `${PREFIX}${id}/a.jpg`,
      }));
      repo.findUploadPathsIn.mockResolvedValue([uploads[0].storage_path]);

      await service.addPhotos(ALBUM, CHAPTER, MEMBER, { uploads });

      expect(repo.addPhotos.mock.calls.map((call) => call[3])).toEqual([
        [expect.objectContaining(uploads[1])],
      ]);

      repo.findUploadPathsIn.mockResolvedValue(
        uploads.map((upload) => upload.storage_path),
      );
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, { uploads }),
      ).resolves.toMatchObject({ id: ALBUM });
      expect(repo.addPhotos).toHaveBeenCalledTimes(1);
    });

    describe('sent again while the first was still being worked on (#9488)', () => {
      const uploads = [{ storage_path: `${PREFIX}${U1}/a.jpg` }];
      /** What the first has filed by the time this one's write is refused. */
      const filedMeanwhile = (
        paths: string[],
        pulled: string[],
        refusal: 'duplicate' | 'full' = 'duplicate',
      ) => {
        repo.addPhotos.mockImplementationOnce(async () => {
          repo.findUploadPathsIn.mockResolvedValue(paths);
          repo.findPulledAttachmentIds.mockResolvedValue(pulled);
          return refusal;
        });
      };

      beforeEach(() => {
        repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);
      });

      // 'full' near the cap, where both adds together would pass it.
      it.each(['duplicate', 'full'] as const)(
        "answers with the album when the first filed them all ('%s')",
        async (refusal) => {
          filedMeanwhile([uploads[0].storage_path], ['att-1'], refusal);

          await expect(
            service.addPhotos(ALBUM, CHAPTER, MEMBER, {
              uploads,
              chat_attachment_ids: ['att-1'],
            }),
          ).resolves.toMatchObject({ id: ALBUM });
          expect(repo.addPhotos).toHaveBeenCalledTimes(1);
        },
      );

      it('adds only what the first did not file', async () => {
        filedMeanwhile([uploads[0].storage_path], []);

        await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads,
          chat_attachment_ids: ['att-1'],
        });

        expect(repo.addPhotos).toHaveBeenCalledTimes(2);
        expect(repo.addPhotos.mock.calls[1][3]).toEqual([
          { chat_attachment_id: 'att-1' },
        ]);
      });
    });

    it("refuses an upload path outside the chapter's photos folder or never uploaded", async () => {
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `chapters/other/photos/${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(InvalidInputError);

      storage.listFiles.mockResolvedValue([]);
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg` }],
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(repo.addPhotos).not.toHaveBeenCalled();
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

      expect(repo.addPhotos.mock.calls[0][3]).toEqual([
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
      ).rejects.toThrow(InvalidInputError);
      expect(repo.addPhotos).not.toHaveBeenCalled();
    });

    it('drops a thumbhash that matches the pattern but would crash a decoder (#3879)', async () => {
      await service.addPhotos(ALBUM, CHAPTER, MEMBER, {
        uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg`, thumbhash: 'AAAA' }],
      });

      expect(repo.addPhotos.mock.calls[0][3]).toEqual([
        expect.objectContaining({ thumbhash: null }),
      ]);
    });

    it.each([
      ['gone', NotFoundError, 'Album not found'],
      ['changed', ConflictError, 'This album changed while you were adding'],
      ['full', InvalidInputError, `at most ${ALBUM_PHOTOS_MAX} photos`],
      ['duplicate', InvalidInputError, 'already in an album'],
    ] as const)(
      "says why when the write answers '%s'",
      async (outcome, error, message) => {
        repo.addPhotos.mockResolvedValue(outcome);

        const add = service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [{ storage_path: `${PREFIX}${U1}/a.jpg` }],
        });

        await expect(add).rejects.toThrow(error);
        await expect(add).rejects.toThrow(message);
        expect(repo.findPhotoPage).not.toHaveBeenCalled();
      },
    );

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
      ).toBeLessThan(repo.addPhotos.mock.invocationCallOrder[0]);
    });

    it('refuses an add of nothing', async () => {
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {}),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        service.addPhotos(ALBUM, CHAPTER, MEMBER, {
          uploads: [],
          chat_attachment_ids: [],
          limited_to_channel_id: LOCKED,
        }),
      ).rejects.toThrow(InvalidInputError);
      expect(repo.addPhotos).not.toHaveBeenCalled();
    });
  });

  describe("a new album's first photos can limit it to a locked channel's readers", () => {
    const fromLocked = (id: string) =>
      pullable(id, { channel: LOCKED_CHANNEL });
    const UPLOADS = [{ storage_path: `${PREFIX}${U1}/a.jpg` }];
    /** The locked channel each write so far said its photos come from. */
    const lockedFrom = () =>
      repo.addPhotos.mock.calls.map((call) => call[4].lockedChannelId);

    beforeEach(() => {
      repo.findPullableAttachments.mockResolvedValue([fromLocked('att-1')]);
    });

    it("limits its maker's album, with the uploads that came along, and answers as its reader", async () => {
      // The write ties the album to the channel, as the database does.
      repo.addPhotos.mockImplementation(async () => {
        repo.findById.mockResolvedValue(
          album({ limited_to_channel_id: LOCKED }),
        );
        repo.findAlbumChannelIds.mockResolvedValue([LOCKED]);
        repo.countPhotos.mockResolvedValue(2);
        return 'added';
      });

      const view = await service.addPhotos(ALBUM, CHAPTER, CREATOR, {
        uploads: UPLOADS,
        chat_attachment_ids: ['att-1'],
        limited_to_channel_id: LOCKED,
      });

      // One write carries both and their channel, so the upload is never in an
      // album the whole chapter sees.
      expect(repo.addPhotos).toHaveBeenCalledTimes(1);
      expect(repo.addPhotos.mock.calls[0][3]).toHaveLength(2);
      expect(lockedFrom()).toEqual([LOCKED]);
      // Read with the channel the photos brought, which the album didn't name
      // before the write.
      expect(repo.findPhotoPage.mock.calls[0][3]).toEqual([LOCKED]);
      expect(repo.listSummaries.mock.calls[0][2]).toEqual([LOCKED]);
      expect(view.can_limit).toBe(false);
    });

    it("limits it though the maker's app didn't say so", async () => {
      await service.addPhotos(ALBUM, CHAPTER, CREATOR, {
        chat_attachment_ids: ['att-1'],
      });
      expect(lockedFrom()).toEqual([LOCKED]);
    });

    it('limits it when an open photo is picked first, and to the first locked channel of two', async () => {
      const second = { ...LOCKED_CHANNEL, id: 'chan-second' };
      // The database answers in any order; the pick's order decides.
      repo.findPullableAttachments.mockResolvedValue([
        pullable('att-3', { channel: second }),
        fromLocked('att-2'),
        pullable('att-1'),
      ]);

      await service.addPhotos(ALBUM, CHAPTER, CREATOR, {
        chat_attachment_ids: ['att-1', 'att-2', 'att-3'],
      });
      expect(lockedFrom()).toEqual([LOCKED]);
    });

    it('leaves it to the whole chapter when no photo is from a locked channel', async () => {
      repo.findPullableAttachments.mockResolvedValue([pullable('att-1')]);

      await service.addPhotos(ALBUM, CHAPTER, CREATOR, {
        uploads: UPLOADS,
        chat_attachment_ids: ['att-1'],
      });
      expect(lockedFrom()).toEqual([null]);
    });

    it('hands the write what the member was told, for it to refuse when that is not so', async () => {
      repo.addPhotos.mockResolvedValue('changed');
      const add = (told: { limited_to_channel_id?: string | null }) =>
        service.addPhotos(ALBUM, CHAPTER, CREATOR, {
          chat_attachment_ids: ['att-1'],
          ...told,
        });

      await expect(add({ limited_to_channel_id: LOCKED })).rejects.toThrow(
        ConflictError,
      );
      await expect(add({ limited_to_channel_id: null })).rejects.toThrow(
        ConflictError,
      );
      await expect(add({})).rejects.toThrow(ConflictError);

      expect(
        repo.addPhotos.mock.calls.map((call) => call[4].toldChannelId),
      ).toEqual([LOCKED, null, undefined]);
    });

    it('answers with the album when an add is sent again, its first answer lost', async () => {
      repo.findById.mockResolvedValue(album({ limited_to_channel_id: LOCKED }));
      repo.findAlbumChannelIds.mockResolvedValue([LOCKED]);
      repo.countPhotos.mockResolvedValue(1);
      repo.findPulledAttachmentIds.mockResolvedValue(['att-1']);

      await expect(
        service.addPhotos(ALBUM, CHAPTER, CREATOR, {
          chat_attachment_ids: ['att-1'],
          limited_to_channel_id: LOCKED,
        }),
      ).resolves.toMatchObject({ id: ALBUM });
      expect(repo.addPhotos).not.toHaveBeenCalled();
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
      expect(page.next_before).toBe(photosCursor(rows[rows.length - 1]));
    });

    it('pages by time and id, so photos sharing a time are not skipped', async () => {
      const id = '0a000000-0000-4000-8000-0000000000aa';
      const cursor = photosCursor({
        created_at: '2026-11-01T00:00:00.000Z',
        id,
      });

      await service.listChannelPhotos(
        CHAPTER,
        MEMBER,
        'chan-1',
        parsePhotosCursor(cursor),
      );

      expect(repo.findChannelPhotos.mock.calls[0][2]).toEqual({
        created_at: '2026-11-01T00:00:00.000Z',
        id,
      });
      expect(() => parsePhotosCursor('2026-11-01')).toThrow(InvalidInputError);
      expect(() => parsePhotosCursor('not a time|' + id)).toThrow(
        InvalidInputError,
      );
    });

    it("lists a locked channel's photos to someone who reads it, and 404s it to anyone else", async () => {
      channelAccess.readableOrNotFound.mockResolvedValue(LOCKED_CHANNEL);
      repo.findChannelPhotos.mockResolvedValue([
        {
          id: 'att-1',
          message_id: 'msg-1',
          bucket: 'chat',
          storage_path: 'chat/1.jpg',
          preview_storage_path: null,
          width: null,
          height: null,
          thumbhash: null,
          sender_id: CREATOR,
          created_at: '2026-11-01T00:00:00Z',
        },
      ]);
      await expect(
        service.listChannelPhotos(CHAPTER, MEMBER, LOCKED, null),
      ).resolves.toMatchObject({
        photos: [{ attachment_id: 'att-1' }],
        next_before: null,
      });
      expect(channelAccess.readableOrNotFound).toHaveBeenCalledWith(
        LOCKED,
        CHAPTER,
        MEMBER,
      );

      repo.findChannelPhotos.mockClear();
      channelAccess.readableOrNotFound.mockRejectedValue(
        new NotFoundError('Channel not found'),
      );
      await expect(
        service.listChannelPhotos(CHAPTER, MEMBER, LOCKED, null),
      ).rejects.toThrow(NotFoundError);
      expect(repo.findChannelPhotos).not.toHaveBeenCalled();
    });

    it('refuses to list a DM, a group DM or the audit log', async () => {
      for (const channel of [
        { ...LOCKED_CHANNEL, type: 'DM' },
        { ...LOCKED_CHANNEL, type: 'GROUP_DM' },
        { ...OPEN_CHANNEL, is_audit_log: true },
      ]) {
        channelAccess.readableOrNotFound.mockResolvedValue(channel);
        await expect(
          service.listChannelPhotos(CHAPTER, MEMBER, channel.id, null),
        ).rejects.toThrow(NotAllowedError);
      }
      expect(repo.findChannelPhotos).not.toHaveBeenCalled();
    });

    it('offers only the channels the member reads, saying which are locked, and never the audit log', async () => {
      const gated = {
        ...OPEN_CHANNEL,
        id: 'chan-gated',
        name: 'seniors',
        type: 'ROLE_GATED',
        who_can_see: ['role:r1'],
      };
      const audit = { ...OPEN_CHANNEL, id: 'chan-audit', is_audit_log: true };
      const unread = { ...LOCKED_CHANNEL, id: 'chan-unread', name: 'exec' };
      repo.findSourceChannels.mockResolvedValue([
        audit,
        unread,
        OPEN_CHANNEL,
        LOCKED_CHANNEL,
        gated,
      ]);
      readsOnly(OPEN_CHANNEL.id, LOCKED, gated.id, audit.id);

      await expect(
        service.listSourceChannels(CHAPTER, MEMBER),
      ).resolves.toEqual([
        { id: OPEN_CHANNEL.id, name: 'flicks', locked: false },
        { id: LOCKED, name: 'officers', locked: true },
        { id: gated.id, name: 'seniors', locked: true },
      ]);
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
      ).rejects.toThrow(InvalidInputError);
      expect(storage.getSignedUploadUrl).not.toHaveBeenCalled();
    });
  });

  describe("a channel's album (#6438)", () => {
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
      channelAccess.readableOrNotFound.mockResolvedValue({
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
      channelAccess.readableOrNotFound.mockResolvedValue({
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
        channelAccess.readableOrNotFound.mockResolvedValue(channel);
        await expect(
          service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
        ).rejects.toThrow(NotAllowedError);
      }
      expect(repo.setChannelAlbum).not.toHaveBeenCalled();

      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, false),
      ).resolves.toMatchObject({ can_keep: false, following: false });
    });

    it("404s the switch, either way, to someone who can't read the channel", async () => {
      channelAccess.readableOrNotFound.mockRejectedValue(
        new NotFoundError('Channel not found'),
      );
      await expect(
        service.channelAlbum(CHAPTER, CREATOR, CHANNEL),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, false),
      ).rejects.toThrow(NotFoundError);
      expect(repo.findChannelAlbum).not.toHaveBeenCalled();
      expect(repo.setChannelAlbum).not.toHaveBeenCalled();
      // Every call, since each names the three ids itself.
      const asked = [CHANNEL, CHAPTER, CREATOR];
      expect(channelAccess.readableOrNotFound.mock.calls).toEqual([
        asked,
        asked,
        asked,
      ]);
    });

    it('refuses when the channel closed between the read and the write', async () => {
      repo.setChannelAlbum.mockResolvedValue('closed');
      await expect(
        service.setChannelAlbum(CHAPTER, CREATOR, CHANNEL, true),
      ).rejects.toThrow(NotAllowedError);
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
