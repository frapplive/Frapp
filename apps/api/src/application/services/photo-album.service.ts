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
  ALBUM_TITLE_MAX_LENGTH,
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
  AlbumSourceChannel,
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
import { ChannelAccessService } from './channel-access.service';
import {
  assertUploadedPathUnder,
  assertUploadRequestAllowed,
  mintChapterUpload,
  mintedUploadId,
} from './chapter-upload';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import {
  objectKey,
  signForcedDownloads,
  type StoredObject,
} from './signed-objects';
import { keptPhotoEdge, keptThumbhash } from './photo-metadata';
import { stripUploadedPhotosMetadata } from './uploaded-photo-metadata';

/** Signed-URL lifetime for an album photo, in seconds, as chat's. */
const PHOTO_URL_TTL_SECONDS = 60 * 60;

/** Separates the two halves of a "From a channel" page cursor. */
const CURSOR_SEPARATOR = '|';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The cursor for the page after `row`: its time and id together, since one
 * message's photos (and a Discord import's batch) share a time.
 */
export function channelPhotosCursor(row: {
  created_at: string;
  id: string;
}): string {
  return `${row.created_at}${CURSOR_SEPARATOR}${row.id}`;
}

/** A cursor {@link channelPhotosCursor} made, or a 400. */
export function parseChannelPhotosCursor(raw: string): {
  created_at: string;
  id: string;
} {
  const at = raw.lastIndexOf(CURSOR_SEPARATOR);
  const createdAt = raw.slice(0, at);
  const id = raw.slice(at + 1);
  if (at <= 0 || !UUID.test(id) || Number.isNaN(Date.parse(createdAt))) {
    throw new BadRequestException('before is not a page cursor');
  }
  return { created_at: createdAt, id };
}

const CHANNEL_ALBUM_REFUSED =
  "A direct message or the audit log can't keep a photo album";

/**
 * Whether a channel can keep a photo album (#6438): any channel a member
 * reads by its lists or its members (open, limited to some roles, or
 * private), never a DM, a group DM or the audit log. Its album's readers are
 * then exactly the channel's readers (#6439 A). The database repeats it in
 * `set_channel_photo_album` and the trigger (`20261201193846`).
 */
export function canKeepPhotoAlbum(
  channel: Pick<AlbumSourceChannel, 'type' | 'is_audit_log'>,
): boolean {
  return (
    (channel.type === 'PUBLIC' ||
      channel.type === 'ROLE_GATED' ||
      channel.type === 'PRIVATE') &&
    !channel.is_audit_log
  );
}

/** A channel album's first title: the channel's name, within an album title's length. */
export function channelAlbumTitle(channelName: string): string {
  const name = channelName.trim();
  // By code point, as the database's char_length counts, so an emoji at the
  // cut is kept whole or left out, never split into a lone surrogate.
  return Array.from(name.length > 0 ? name : 'Channel photos')
    .slice(0, ALBUM_TITLE_MAX_LENGTH)
    .join('');
}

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
  cover_photo_id: string | null;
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

/** A channel's "Keep a photo album" switch (#6438). */
export interface ChannelAlbumView {
  channel_id: string;
  open: boolean;
  can_keep: boolean;
  following: boolean;
  album: { id: string; title: string } | null;
}

export interface UploadedPhotoInput {
  storage_path: string;
  preview_storage_path?: string | null;
  width?: number | null;
  height?: number | null;
  thumbhash?: string | null;
}

/**
 * Who is reading: whose photos they don't see, whether they edit any album,
 * and which of the channels the chapter's albums keep they may read.
 */
interface Reader {
  hidden: string[];
  managesAll: boolean;
  readable: string[];
}

/**
 * Photos (#6263, `spec/behavior/photos.md`): chapter-wide albums of photos
 * uploaded into them or pulled from chat.
 *
 * Who may do what: any member reads every album, makes one and adds photos
 * (the controller's `members:view`); the album's creator, or a holder of
 * `albums:manage`, renames it, changes its cover, removes its photos and
 * deletes it ({@link assertCanEdit}).
 *
 * Except an album a channel keeps (#6438): only the channel's readers see
 * it or touch it, decided by chat's own predicate
 * (`ChannelAccessService.filterAccessibleChannelIds`) on every request, so
 * someone taken out of the channel loses the album on their next request
 * (#6439 A; signed URLs already handed out still expire on their own hour).
 * To anyone else it doesn't exist: listed nowhere, and 404 by id.
 *
 * A pull by hand takes a photo only from a channel the whole chapter can read
 * (`isOpenToWholeChapter`). The database's reads apply the same rule on every
 * read, through its SQL twin `chat_channel_open_to_chapter`
 * (`20261203105420`), so a channel closed later stops showing its photos in
 * other albums; only its own album keeps showing them, to its readers
 * (`20261201193846`). A message deleted in chat leaves every album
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
    private readonly channelAccess: ChannelAccessService,
  ) {}

  // ── Reads ──────────────────────────────────────────────────────────────

  async list(chapterId: string, userId: string): Promise<AlbumSummaryView[]> {
    const { hidden, managesAll, readable } = await this.reader(
      chapterId,
      userId,
    );
    const summaries = await this.albums.listSummaries(
      chapterId,
      hidden,
      readable,
    );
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
      cover_photo_id: summary.cover_id,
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
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
    return this.assemble(album, chapterId, userId, reader);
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
    before: { created_at: string; id: string } | null,
  ) {
    const channel = await this.albums.findChannel(chapterId, channelId);
    if (!channel) throw new NotFoundException('Channel not found');
    if (!isOpenToWholeChapter(channel)) {
      throw new ForbiddenException(
        'Photos can only come from a channel the whole chapter can read',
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
          ? channelPhotosCursor(rows[rows.length - 1])
          : null,
    };
  }

  /**
   * The channel's album switch (#6438): whether it can be on, is, and its
   * album. Only for someone who reads the channel, since the album's title
   * and existence are the channel's to show.
   */
  async channelAlbum(
    chapterId: string,
    userId: string,
    channelId: string,
  ): Promise<ChannelAlbumView> {
    const channel = await this.readableChannel(chapterId, userId, channelId);
    const album = await this.albums.findChannelAlbum(chapterId, channelId);
    return this.channelAlbumView(channelId, channel, album);
  }

  // ── Writes ─────────────────────────────────────────────────────────────

  /**
   * Turns a channel's "Keep a photo album" on or off (#6438); the controller
   * holds it to `channels:manage`, and the officer must read the channel
   * (404 otherwise, as for any channel they can't see). On is refused for a
   * DM, a group DM and the audit log ({@link canKeepPhotoAlbum}); off is
   * always allowed. The album is made the first time, titled with the
   * channel's name, and its readers are the channel's (#6439 A).
   */
  async setChannelAlbum(
    chapterId: string,
    userId: string,
    channelId: string,
    following: boolean,
  ): Promise<ChannelAlbumView> {
    const channel = await this.readableChannel(chapterId, userId, channelId);
    if (following && !canKeepPhotoAlbum(channel)) {
      throw new ForbiddenException(CHANNEL_ALBUM_REFUSED);
    }
    const result = await this.albums.setChannelAlbum(
      chapterId,
      channelId,
      following,
      channelAlbumTitle(channel.name),
      userId,
    );
    // The database refused the channel (its own copy of the rule).
    if (result === 'closed')
      throw new ForbiddenException(CHANNEL_ALBUM_REFUSED);
    const album = await this.albums.findChannelAlbum(chapterId, channelId);
    return this.channelAlbumView(channelId, channel, album);
  }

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
    return this.assemble(album, chapterId, userId, {
      hidden: [],
      managesAll: false,
      readable: [],
      photos: [],
    });
  }

  async update(
    albumId: string,
    chapterId: string,
    userId: string,
    input: { title?: string; cover_photo_id?: string | null },
  ): Promise<AlbumView> {
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
    this.assertCanEdit(album, userId, reader);
    const photos = await this.albums.findVisiblePhotos(
      chapterId,
      albumId,
      reader.hidden,
      reader.readable,
    );

    const changes: PhotoAlbumChanges = {};
    if (typeof input.title === 'string') changes.title = input.title.trim();
    if (input.cover_photo_id !== undefined) {
      if (
        input.cover_photo_id !== null &&
        !photos.some((photo) => photo.id === input.cover_photo_id)
      ) {
        throw new BadRequestException('That photo is not in this album');
      }
      changes.cover_photo_id = input.cover_photo_id;
    }
    let current = album;
    if (Object.keys(changes).length > 0) {
      const updated = await this.albums.update(albumId, chapterId, changes);
      if (!updated) throw new NotFoundException('Album not found');
      current = updated;
    }
    return this.assemble(current, chapterId, userId, { ...reader, photos });
  }

  async remove(
    albumId: string,
    chapterId: string,
    userId: string,
  ): Promise<void> {
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
    this.assertCanEdit(album, userId, reader);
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
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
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
      // Last before the rows, so no member is handed a link to a photo that
      // still says where it was taken (#6470); a few at a time, since an add
      // carries up to fifty. A path another album already files is refused by
      // the insert below, after its object lost its metadata here: the only
      // write a refused add can make, and it changes no pixel.
      await stripUploadedPhotosMetadata(
        this.storage,
        PHOTOS_BUCKET,
        uploadRows.flatMap((row) =>
          'storage_path' in row
            ? [
                row.storage_path,
                ...(row.preview_storage_path ? [row.preview_storage_path] : []),
              ]
            : [],
        ),
      );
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
    return this.assemble(album, chapterId, userId, reader);
  }

  async removePhoto(
    albumId: string,
    chapterId: string,
    userId: string,
    photoId: string,
  ): Promise<AlbumView> {
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
    this.assertCanEdit(album, userId, reader);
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
    return this.assemble(album, chapterId, userId, reader);
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private channelAlbumView(
    channelId: string,
    channel: AlbumSourceChannel,
    album: PhotoAlbum | null,
  ): ChannelAlbumView {
    return {
      channel_id: channelId,
      open: isOpenToWholeChapter(channel),
      can_keep: canKeepPhotoAlbum(channel),
      following: album?.follows_channel === true,
      album: album ? { id: album.id, title: album.title } : null,
    };
  }

  /**
   * The album and its reader, or a 404 when there's no such album, it is
   * one a channel keeps and the reader doesn't read that channel, or its
   * channel was deleted while not open (`channel_deleted_at`, shown to
   * nobody): an album they can't see is one they can't learn exists
   * (#6439 A). Only the album's own channel is checked, since it is the only
   * one that decides what this album shows.
   */
  private async readableAlbum(
    albumId: string,
    chapterId: string,
    userId: string,
  ): Promise<{ album: PhotoAlbum; reader: Reader }> {
    const album = await this.albums.findById(albumId, chapterId);
    if (!album || album.channel_deleted_at) {
      throw new NotFoundException('Album not found');
    }
    const reader = await this.reader(
      chapterId,
      userId,
      album.channel_id === null ? [] : [album.channel_id],
    );
    if (
      album.channel_id !== null &&
      !reader.readable.includes(album.channel_id)
    ) {
      throw new NotFoundException('Album not found');
    }
    return { album, reader };
  }

  /** The channel, or a 404 when there's none or the reader can't read it. */
  private async readableChannel(
    chapterId: string,
    userId: string,
    channelId: string,
  ): Promise<AlbumSourceChannel> {
    const [channel, reads] = await Promise.all([
      this.albums.findChannel(chapterId, channelId),
      this.channelAccess.canRead(channelId, chapterId, userId),
    ]);
    if (!channel || !reads) throw new NotFoundException('Channel not found');
    return channel;
  }

  /**
   * What every read needs to know about the reader, read once. `readable`
   * runs `linked` (by default every channel the chapter's albums keep)
   * through chat's own read predicate; the database shows a linked album
   * only for a channel in it (or one open to the whole chapter). Membership
   * is read fresh each time, never cached, so a member taken out of a
   * channel loses its album on their next request.
   */
  private async reader(
    chapterId: string,
    userId: string,
    linked?: readonly string[],
  ): Promise<Reader> {
    const [hidden, managesAll, readable] = await Promise.all([
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
      this.rbac.memberHasAnyPermission(chapterId, userId, [
        SystemPermissions.ALBUMS_MANAGE,
      ]),
      this.readableLinkedChannels(chapterId, userId, linked),
    ]);
    return { hidden, managesAll, readable };
  }

  private async readableLinkedChannels(
    chapterId: string,
    userId: string,
    only?: readonly string[],
  ): Promise<string[]> {
    const linked = only
      ? [...only]
      : await this.albums.findLinkedChannelIds(chapterId);
    if (linked.length === 0) return [];
    // Archived or not: an archived group DM can't keep an album anyway, and
    // the question here is "may they read it", not "is it in their list".
    const readable = await this.channelAccess.filterAccessibleChannelIds(
      chapterId,
      userId,
      linked,
      { includeArchived: true },
    );
    return [...readable];
  }

  /** The album's creator, or a holder of `albums:manage` (or `*`). */
  private assertCanEdit(
    album: PhotoAlbum,
    userId: string,
    reader: Reader,
  ): void {
    if (album.created_by === userId || reader.managesAll) return;
    throw new ForbiddenException(
      "Only the album's creator or an officer can change it",
    );
  }

  /**
   * The album as `userId` sees it. `photos` is passed when the caller already
   * read them (an edit that checked the cover against them).
   */
  private async assemble(
    album: PhotoAlbum,
    chapterId: string,
    userId: string,
    reader: Reader & { photos?: readonly VisibleAlbumPhoto[] },
  ): Promise<AlbumView> {
    const photos =
      reader.photos ??
      (await this.albums.findVisiblePhotos(
        chapterId,
        album.id,
        reader.hidden,
        reader.readable,
      ));
    return this.view(
      album,
      photos,
      reader.managesAll || album.created_by === userId,
      chapterId,
    );
  }

  /**
   * Upload claims, each checked as the service-hours proof flow checks one:
   * under the chapter's `photos/` folder and really uploaded. The path must
   * also have the exact shape a ticket mints, `<prefix><upload id>/<file>`:
   * a preview copy (`<upload id>/preview/preview.jpg`) sits under the same
   * prefix and exists, and claiming another photo's preview as an original
   * would let removing it delete a file another album shows. A preview path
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
    const prefix = albumUploadPrefix(chapterId);
    for (const path of paths) {
      if (mintedUploadId(prefix, path) === null) {
        throw new BadRequestException(
          "storage_path must be a path from this chapter's album upload URLs",
        );
      }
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
      const width = keptPhotoEdge(upload.width);
      const height = keptPhotoEdge(upload.height);
      // A lone width or height says nothing about the shape; both or none.
      const sized = width !== null && height !== null;
      return {
        storage_path: path,
        preview_storage_path: preview,
        width: sized ? width : null,
        height: sized ? height : null,
        thumbhash: keptThumbhash(upload.thumbhash),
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
          'Photos can only come from a channel the whole chapter can read',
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

  /** Signs each photo and its preview through the one signing path. */
  private sign(
    photos: readonly (StoredObject & { preview_storage_path: string | null })[],
    context: Record<string, unknown>,
  ): Promise<Map<string, string>> {
    return signForcedDownloads(
      this.storage,
      photos.flatMap((photo) =>
        photo.preview_storage_path
          ? [
              photo,
              {
                bucket: photo.bucket,
                storage_path: photo.preview_storage_path,
              },
            ]
          : [photo],
      ),
      PHOTO_URL_TTL_SECONDS,
      this.logger,
      context,
      { many: 'album photos', one: 'album photo' },
    );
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
