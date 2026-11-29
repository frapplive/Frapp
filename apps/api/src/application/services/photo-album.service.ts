import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ALBUM_ADD_MAX,
  ALBUM_PHOTOS_MAX,
  CHANNEL_PHOTOS_PAGE,
} from '@repo/validation';
import {
  PHOTO_ALBUM_REPOSITORY,
  type AlbumUploadObject,
  type IPhotoAlbumRepository,
  type NewAlbumPhoto,
  type PhotoAlbumChanges,
} from '#domain/repositories/photo-album.repository.interface';
import type {
  PhotoAlbum,
  VisibleAlbumPhoto,
} from '#domain/entities/photo-album.entity';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  chatPreviewPathFor,
  CHAT_PREVIEW_CONTENT_TYPE,
  PHOTOS_BUCKET,
} from '#domain/constants/storage';
import { SystemPermissions } from '#domain/constants/permissions';
import { isOpenToWholeChapter } from '#domain/utils/channel-access';
import { isUnsafeStoragePath } from '#domain/utils/storage-path';
import { RbacService } from './rbac.service';
import { ChatBlockService } from './chat-block.service';
import {
  assertUploadedPathUnder,
  assertUploadRequestAllowed,
  mintChapterUpload,
} from './chapter-upload';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** Signed-URL lifetime for an album photo, in seconds, as chat's. */
const PHOTO_URL_TTL_SECONDS = 60 * 60;

/** A ThumbHash as base64, as chat accepts it. A malformed one is dropped. */
const THUMBHASH_BASE64 = /^[A-Za-z0-9+/]{4,36}={0,2}$/;

/** The folder a chapter's album uploads are minted under. */
export function albumUploadPrefix(chapterId: string): string {
  return `chapters/${chapterId}/photos/`;
}

/** One photo's image, signed. */
export interface AlbumPhotoImage {
  url: string;
  preview_url: string | null;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
}

export interface AlbumSummaryView {
  id: string;
  title: string;
  photo_count: number;
  cover: AlbumPhotoImage | null;
  created_by: string | null;
  can_edit: boolean;
  created_at: string;
  updated_at: string;
}

export interface AlbumPhotoView extends AlbumPhotoImage {
  id: string;
  source: 'upload' | 'chat';
  added_by: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: string;
}

export interface AlbumView {
  id: string;
  title: string;
  cover_photo_id: string | null;
  cover_chosen: boolean;
  created_by: string | null;
  can_edit: boolean;
  photos: AlbumPhotoView[];
  created_at: string;
  updated_at: string;
}

export interface UploadedPhotoInput {
  storage_path: string;
  preview_storage_path?: string | null;
  width?: number | null;
  height?: number | null;
  thumbhash?: string | null;
}

interface StoredObject {
  bucket: string;
  storage_path: string;
}

const objectKey = (object: StoredObject) =>
  `${object.bucket} ${object.storage_path}`;

/**
 * Photos (#6263, `spec/behavior/photos.md`): chapter-wide albums of photos
 * uploaded into them or pulled from chat.
 *
 * Who may do what: any member reads every album, makes one and adds photos
 * (the controller's `members:view`); the album's creator, or a holder of
 * `albums:manage`, renames it, changes its cover, removes its photos and
 * deletes it ({@link assertCanEdit}).
 *
 * A pulled photo comes only from a channel the whole chapter can read
 * (`isOpenToWholeChapter`), checked on the pull; the database's reads apply
 * the same rule on every read, so a channel closed later stops showing its
 * photos, and a message deleted in chat leaves every album
 * (`20261129223009_photo_albums.sql`). Neither the reads nor the pull ever
 * hand out a photo by someone the reader blocked, as chat masks them.
 */
@Injectable()
export class PhotoAlbumService {
  private readonly logger = new Logger(PhotoAlbumService.name);

  constructor(
    @Inject(PHOTO_ALBUM_REPOSITORY)
    private readonly albums: IPhotoAlbumRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storage: IStorageProvider,
    private readonly rbac: RbacService,
    private readonly chatBlocks: ChatBlockService,
  ) {}

  // ── Reads ──────────────────────────────────────────────────────────────

  async list(chapterId: string, userId: string): Promise<AlbumSummaryView[]> {
    const [hidden, managesAll] = await Promise.all([
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
      this.managesAlbums(chapterId, userId),
    ]);
    const summaries = await this.albums.listSummaries(chapterId, hidden);
    const covers = summaries.flatMap((summary) =>
      summary.cover_bucket && summary.cover_storage_path
        ? [
            {
              bucket: summary.cover_bucket,
              storage_path: summary.cover_storage_path,
              preview_storage_path: summary.cover_preview_storage_path,
            },
          ]
        : [],
    );
    const urls = await this.sign(covers, { chapterId, read: 'albums' });

    return summaries.map((summary) => ({
      id: summary.id,
      title: summary.title,
      photo_count: summary.photo_count,
      cover:
        summary.cover_bucket && summary.cover_storage_path
          ? this.image(urls, {
              bucket: summary.cover_bucket,
              storage_path: summary.cover_storage_path,
              preview_storage_path: summary.cover_preview_storage_path,
              width: summary.cover_width,
              height: summary.cover_height,
              thumbhash: summary.cover_thumbhash,
            })
          : null,
      created_by: summary.created_by,
      can_edit: managesAll || summary.created_by === userId,
      created_at: summary.created_at,
      updated_at: summary.updated_at,
    }));
  }

  async get(
    albumId: string,
    chapterId: string,
    userId: string,
  ): Promise<AlbumView> {
    const album = await this.requireAlbum(albumId, chapterId);
    const [hidden, managesAll] = await Promise.all([
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
      this.managesAlbums(chapterId, userId),
    ]);
    const photos = await this.albums.findVisiblePhotos(
      chapterId,
      albumId,
      hidden,
    );
    return this.view(
      album,
      photos,
      managesAll || album.created_by === userId,
      chapterId,
    );
  }

  /** The chapter's channels a photo may be pulled from. */
  async listSourceChannels(
    chapterId: string,
  ): Promise<{ id: string; name: string }[]> {
    return this.albums.findOpenChannels(chapterId);
  }

  /** A page of one open channel's photos, newest first. */
  async listChannelPhotos(
    chapterId: string,
    userId: string,
    channelId: string,
    before: string | null,
  ) {
    const channel = await this.albums.findChannel(chapterId, channelId);
    if (!channel) throw new NotFoundException('Channel not found');
    if (!isOpenToWholeChapter(channel)) {
      throw new ForbiddenException(
        "Photos can only come from a channel the whole chapter can read",
      );
    }
    const hidden = await this.chatBlocks.listBlockedUserIds(chapterId, userId);
    const rows = await this.albums.findChannelPhotos(
      chapterId,
      channelId,
      before,
      CHANNEL_PHOTOS_PAGE,
      hidden,
    );
    const urls = await this.sign(rows, { chapterId, channelId });
    const photos = rows.flatMap((row) => {
      const image = this.image(urls, row);
      return image
        ? [
            {
              ...image,
              attachment_id: row.id,
              message_id: row.message_id,
              created_at: row.created_at,
            },
          ]
        : [];
    });
    return {
      photos,
      next_before:
        rows.length === CHANNEL_PHOTOS_PAGE
          ? rows[rows.length - 1].created_at
          : null,
    };
  }

  // ── Writes ─────────────────────────────────────────────────────────────

  async create(
    chapterId: string,
    userId: string,
    title: string,
  ): Promise<AlbumView> {
    const album = await this.albums.create({
      chapter_id: chapterId,
      title: title.trim(),
      created_by: userId,
    });
    return this.view(album, [], true, chapterId);
  }

  async update(
    albumId: string,
    chapterId: string,
    userId: string,
    input: { title?: string; cover_photo_id?: string | null },
  ): Promise<AlbumView> {
    const album = await this.requireAlbum(albumId, chapterId);
    await this.assertCanEdit(album, chapterId, userId);

    const changes: PhotoAlbumChanges = {};
    if (input.title !== undefined) changes.title = input.title.trim();
    if (input.cover_photo_id !== undefined) {
      if (input.cover_photo_id !== null) {
        const hidden = await this.chatBlocks.listBlockedUserIds(
          chapterId,
          userId,
        );
        const shown = await this.albums.findVisiblePhotos(
          chapterId,
          albumId,
          hidden,
        );
        if (!shown.some((photo) => photo.id === input.cover_photo_id)) {
          throw new BadRequestException('That photo is not in this album');
        }
      }
      changes.cover_photo_id = input.cover_photo_id;
    }
    if (Object.keys(changes).length > 0) {
      const updated = await this.albums.update(albumId, chapterId, changes);
      if (!updated) throw new NotFoundException('Album not found');
    }
    return this.get(albumId, chapterId, userId);
  }

  async remove(
    albumId: string,
    chapterId: string,
    userId: string,
  ): Promise<void> {
    const album = await this.requireAlbum(albumId, chapterId);
    await this.assertCanEdit(album, chapterId, userId);
    const uploads = await this.albums.delete(albumId, chapterId);
    // The rows are gone, so the album is; the files are best effort.
    await this.deleteUploads(uploads, { albumId });
  }

  /**
   * Upload URLs for photos a member will add, under the chapter's `photos/`
   * folder, each with a URL for its smaller copy when asked.
   */
  async requestUploadUrls(
    chapterId: string,
    files: readonly {
      filename: string;
      content_type: string;
      size_bytes?: number;
      with_preview?: boolean;
    }[],
  ) {
    for (const file of files) {
      assertUploadRequestAllowed('image', {
        filename: file.filename,
        contentType: file.content_type,
        sizeBytes: file.size_bytes,
      });
    }
    const tickets = await Promise.all(
      files.map(async (file) => {
        const { signedUrl, storagePath } = await mintChapterUpload(
          this.storage,
          PHOTOS_BUCKET,
          albumUploadPrefix(chapterId),
          { filename: file.filename, contentType: file.content_type },
        );
        let preview: { url: string; path: string } | null = null;
        if (file.with_preview) {
          const path = chatPreviewPathFor(storagePath);
          try {
            preview = {
              url: await this.storage.getSignedUploadUrl(
                PHOTOS_BUCKET,
                path,
                CHAT_PREVIEW_CONTENT_TYPE,
              ),
              path,
            };
          } catch (error) {
            // Best effort, as in chat: the photo still uploads, and readers
            // draw the original.
            logThrowable(
              this.logger,
              'warn',
              'Could not mint an album photo preview upload; adding without one',
              error,
            );
          }
        }
        return {
          upload_url: signedUrl,
          storage_path: storagePath,
          preview_upload_url: preview?.url ?? null,
          preview_storage_path: preview?.path ?? null,
        };
      }),
    );
    return { tickets };
  }

  /**
   * Adds uploads and pulled chat photos, in that order, to the end of the
   * album. A chat photo already in it is skipped.
   */
  async addPhotos(
    albumId: string,
    chapterId: string,
    userId: string,
    input: {
      uploads?: UploadedPhotoInput[];
      chat_attachment_ids?: string[];
    },
  ): Promise<AlbumView> {
    await this.requireAlbum(albumId, chapterId);
    const uploads = input.uploads ?? [];
    const attachmentIds = [...new Set(input.chat_attachment_ids ?? [])];
    if (uploads.length + attachmentIds.length === 0) {
      throw new BadRequestException('Pick at least one photo to add');
    }
    if (uploads.length + attachmentIds.length > ALBUM_ADD_MAX) {
      throw new BadRequestException(
        `Add at most ${ALBUM_ADD_MAX} photos at a time`,
      );
    }

    const uploadRows = await this.checkedUploads(chapterId, uploads);
    const pulled = await this.checkedPulls(chapterId, albumId, attachmentIds);
    const rows: NewAlbumPhoto[] = [
      ...uploadRows,
      ...pulled.map((id) => ({ chat_attachment_id: id })),
    ];

    if (rows.length > 0) {
      const held = await this.albums.countPhotos(chapterId, albumId);
      if (held + rows.length > ALBUM_PHOTOS_MAX) {
        throw new BadRequestException(
          `An album holds at most ${ALBUM_PHOTOS_MAX} photos`,
        );
      }
      const inserted = await this.albums.insertPhotos(
        chapterId,
        albumId,
        userId,
        rows,
      );
      if (inserted === 'duplicate') {
        throw new BadRequestException(
          'One of these photos is already in an album; refresh and try again',
        );
      }
    }
    return this.get(albumId, chapterId, userId);
  }

  async removePhoto(
    albumId: string,
    chapterId: string,
    userId: string,
    photoId: string,
  ): Promise<AlbumView> {
    const album = await this.requireAlbum(albumId, chapterId);
    await this.assertCanEdit(album, chapterId, userId);
    const removed = await this.albums.deletePhoto(chapterId, albumId, photoId);
    if (!removed) throw new NotFoundException('Photo not found');
    if (removed.storage_path) {
      await this.deleteUploads(
        [
          {
            storage_path: removed.storage_path,
            preview_storage_path: removed.preview_storage_path,
          },
        ],
        { albumId, photoId },
      );
    }
    return this.get(albumId, chapterId, userId);
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private async requireAlbum(
    albumId: string,
    chapterId: string,
  ): Promise<PhotoAlbum> {
    const album = await this.albums.findById(albumId, chapterId);
    if (!album) throw new NotFoundException('Album not found');
    return album;
  }

  private managesAlbums(chapterId: string, userId: string): Promise<boolean> {
    return this.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.ALBUMS_MANAGE,
    ]);
  }

  /** The album's creator, or a holder of `albums:manage` (or `*`). */
  private async assertCanEdit(
    album: PhotoAlbum,
    chapterId: string,
    userId: string,
  ): Promise<void> {
    if (album.created_by === userId) return;
    if (await this.managesAlbums(chapterId, userId)) return;
    throw new ForbiddenException(
      "Only the album's creator or an officer can change it",
    );
  }

  /**
   * Upload claims, each checked as the service-hours proof flow checks one:
   * under the chapter's `photos/` folder and really uploaded. A preview path
   * is kept only when it is the one the ticket minted for that photo.
   */
  private async checkedUploads(
    chapterId: string,
    uploads: readonly UploadedPhotoInput[],
  ): Promise<NewAlbumPhoto[]> {
    const paths = uploads.map((upload) => upload.storage_path.trim());
    if (new Set(paths).size !== paths.length) {
      throw new BadRequestException('The same photo is listed twice');
    }
    await Promise.all(
      paths.map((path) =>
        assertUploadedPathUnder(
          this.storage,
          PHOTOS_BUCKET,
          albumUploadPrefix(chapterId),
          path,
          {
            field: 'storage_path',
            outsidePrefix:
              "storage_path must be a path from this chapter's album upload URLs",
            missing: 'storage_path does not reference an uploaded photo',
          },
        ),
      ),
    );
    return uploads.map((upload, index) => {
      const path = paths[index];
      const preview =
        upload.preview_storage_path &&
        upload.preview_storage_path === chatPreviewPathFor(path) &&
        !isUnsafeStoragePath(upload.preview_storage_path)
          ? upload.preview_storage_path
          : null;
      const sized =
        upload.width != null && upload.height != null
          ? { width: upload.width, height: upload.height }
          : { width: null, height: null };
      return {
        storage_path: path,
        preview_storage_path: preview,
        ...sized,
        thumbhash:
          upload.thumbhash && THUMBHASH_BASE64.test(upload.thumbhash)
            ? upload.thumbhash
            : null,
      };
    });
  }

  /**
   * The chat photos to pull, after the checks: each is a photo in this
   * chapter, its message stands, and its channel is open to the whole
   * chapter. The ones the album already holds are dropped.
   */
  private async checkedPulls(
    chapterId: string,
    albumId: string,
    attachmentIds: readonly string[],
  ): Promise<string[]> {
    if (attachmentIds.length === 0) return [];
    const [found, held] = await Promise.all([
      this.albums.findPullableAttachments(chapterId, attachmentIds),
      this.albums.findPulledAttachmentIds(chapterId, albumId, attachmentIds),
    ]);
    const byId = new Map(found.map((row) => [row.id, row]));
    for (const id of attachmentIds) {
      const row = byId.get(id);
      if (
        !row ||
        row.message_is_deleted ||
        row.external_url !== null ||
        !row.content_type?.startsWith('image/')
      ) {
        throw new BadRequestException('That photo is no longer in chat');
      }
      if (!isOpenToWholeChapter(row.channel)) {
        throw new ForbiddenException(
          "Photos can only come from a channel the whole chapter can read",
        );
      }
    }
    const already = new Set(held);
    return attachmentIds.filter((id) => !already.has(id));
  }

  private async view(
    album: PhotoAlbum,
    photos: readonly VisibleAlbumPhoto[],
    canEdit: boolean,
    chapterId: string,
  ): Promise<AlbumView> {
    const urls = await this.sign(photos, { chapterId, albumId: album.id });
    const views = photos.flatMap((photo): AlbumPhotoView[] => {
      const image = this.image(urls, photo);
      if (!image) return [];
      return [
        {
          ...image,
          id: photo.id,
          source: photo.chat_attachment_id ? 'chat' : 'upload',
          added_by: photo.added_by,
          channel_id: photo.channel_id,
          message_id: photo.message_id,
          created_at: photo.created_at,
        },
      ];
    });
    const chosen =
      album.cover_photo_id !== null &&
      views.some((photo) => photo.id === album.cover_photo_id);
    return {
      id: album.id,
      title: album.title,
      cover_photo_id: chosen ? album.cover_photo_id : (views[0]?.id ?? null),
      cover_chosen: chosen,
      created_by: album.created_by,
      can_edit: canEdit,
      photos: views,
      created_at: album.created_at,
      updated_at: album.updated_at,
    };
  }

  /** A photo's image from signed `urls`, or `null` when its original isn't signed. */
  private image(
    urls: ReadonlyMap<string, string>,
    photo: StoredObject & {
      preview_storage_path: string | null;
      width: number | null;
      height: number | null;
      thumbhash: string | null;
    },
  ): AlbumPhotoImage | null {
    const url = urls.get(objectKey(photo));
    if (!url) return null;
    return {
      url,
      preview_url: photo.preview_storage_path
        ? (urls.get(
            objectKey({
              bucket: photo.bucket,
              storage_path: photo.preview_storage_path,
            }),
          ) ?? null)
        : null,
      width: photo.width,
      height: photo.height,
      thumbhash: photo.thumbhash,
    };
  }

  /**
   * Signs each photo and its preview, one provider call per bucket. Forced
   * download, as chat's are: a signed upload can't pin a content type, so a
   * URL opened directly must not render what was declared an image as a
   * page; an image element ignores the disposition. A bucket that can't be
   * signed is logged and its photos left out.
   */
  private async sign(
    photos: readonly (StoredObject & { preview_storage_path: string | null })[],
    context: Record<string, unknown>,
  ): Promise<Map<string, string>> {
    const byBucket = new Map<string, Set<string>>();
    for (const photo of photos) {
      const paths = byBucket.get(photo.bucket) ?? new Set<string>();
      paths.add(photo.storage_path);
      if (photo.preview_storage_path) paths.add(photo.preview_storage_path);
      byBucket.set(photo.bucket, paths);
    }
    const urls = new Map<string, string>();
    await Promise.all(
      [...byBucket].map(async ([bucket, paths]) => {
        try {
          const signed = await this.storage.getSignedDownloadUrls(
            bucket,
            [...paths],
            PHOTO_URL_TTL_SECONDS,
            true,
          );
          for (const [path, url] of Object.entries(signed)) {
            if (url) urls.set(objectKey({ bucket, storage_path: path }), url);
          }
        } catch (error) {
          logThrowable(
            this.logger,
            'warn',
            `Could not sign album photos ${JSON.stringify({ ...context, bucket })}; leaving them out`,
            error,
          );
        }
      }),
    );
    return urls;
  }

  /** Deletes uploaded objects and their previews; failures are logged. */
  private async deleteUploads(
    uploads: readonly AlbumUploadObject[],
    context: Record<string, unknown>,
  ): Promise<void> {
    const paths = uploads.flatMap((upload) => [
      upload.storage_path,
      chatPreviewPathFor(upload.storage_path),
    ]);
    if (paths.length === 0) return;
    try {
      await this.storage.deleteFiles(PHOTOS_BUCKET, [...new Set(paths)]);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not delete album photo files ${JSON.stringify(context)}; leaving orphans`,
        error,
      );
    }
  }
}
