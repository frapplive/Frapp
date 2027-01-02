import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ALBUM_ADD_MAX,
  ALBUM_PAGE_MAX,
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
  PhotoAlbumSummary,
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
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/** Signed-URL lifetime for an album photo, in seconds, as chat's. */
const PHOTO_URL_TTL_SECONDS = 60 * 60;

/** Separates the two halves of a photos page cursor. */
const CURSOR_SEPARATOR = '|';
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The cursor for the page after `row`, in a channel's photos and in an
 * album's: its time and id together, since photos can share a time (a Discord
 * import's batch does).
 */
export function photosCursor(row: { created_at: string; id: string }): string {
  return `${row.created_at}${CURSOR_SEPARATOR}${row.id}`;
}

/** A cursor {@link photosCursor} made, or a 400. */
export function parsePhotosCursor(raw: string): {
  created_at: string;
  id: string;
} {
  const at = raw.lastIndexOf(CURSOR_SEPARATOR);
  const createdAt = raw.slice(0, at);
  const id = raw.slice(at + 1);
  if (
    !UUID.test(id) ||
    !TIMESTAMP.test(createdAt) ||
    Number.isNaN(Date.parse(createdAt))
  ) {
    throw new InvalidInputError('That is not a page cursor');
  }
  return { created_at: createdAt, id };
}

const CHANNEL_ALBUM_REFUSED =
  "A direct message or the audit log can't keep a photo album";

const ALBUM_CHANGED =
  'This album changed while you were adding. Check who can see it, then add the photos again.';

/**
 * Whether albums may hold a channel's photos, and so whether it can keep an
 * album (#6438): any channel a member reads by its lists or its members
 * (open, limited to some roles, or private), never a DM, a group DM or the
 * audit log. Its SQL twin is `chat_channel_can_keep_album`
 * (`20261226003208`).
 */
function canKeepPhotoAlbum(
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

/** An album's cover as a stored photo, or `null` when it has none. */
function coverImage(summary: PhotoAlbumSummary) {
  return summary.cover_bucket && summary.cover_storage_path
    ? {
        bucket: summary.cover_bucket,
        storage_path: summary.cover_storage_path,
        preview_storage_path: summary.cover_preview_storage_path,
        width: summary.cover_width,
        height: summary.cover_height,
        thumbhash: summary.cover_thumbhash,
      }
    : null;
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

/** A channel, named. */
export interface ChannelRef {
  id: string;
  name: string;
}

/** The point of a cover to hold in view when it is cropped, in percent. */
export interface CoverFocus {
  x: number;
  y: number;
}

export interface AlbumSummaryView {
  id: string;
  title: string;
  photo_count: number;
  cover: AlbumPhotoImage | null;
  cover_photo_id: string | null;
  cover_focus: CoverFocus | null;
  cover_first: boolean;
  limited_to: ChannelRef | null;
  created_by: string | null;
  can_edit: boolean;
  created_at: string;
  updated_at: string;
}

interface AlbumPhotoView extends AlbumPhotoImage {
  id: string;
  source: 'upload' | 'chat';
  added_by: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: string;
}

export interface AlbumView extends AlbumSummaryView {
  cover_chosen: boolean;
  can_limit: boolean;
  first_posted_at: string | null;
  last_posted_at: string | null;
  contributors: { user_ids: string[]; count: number };
  photos: AlbumPhotoView[];
  next_after: string | null;
}

/** A page of an album: after a photo's cursor, and how many photos. */
export interface AlbumPageAsk {
  after?: { created_at: string; id: string } | null;
  limit?: number;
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
 * and which of the channels behind the chapter's albums they may read.
 */
interface Reader {
  hidden: string[];
  managesAll: boolean;
  readable: string[];
}

/**
 * Photos (#6263, `spec/behavior/photos.md`): the chapter's albums, of photos
 * uploaded into them or pulled from chat.
 *
 * Who may do what: any member reads every album but a locked one, makes one
 * and adds photos (the controller's `members:view`); the album's creator, or
 * a holder of `albums:manage`, renames it, changes its cover, removes its
 * photos and deletes it ({@link assertCanEdit}).
 *
 * Access follows the channel, decided by chat's own predicate
 * (`ChannelAccessService.filterAccessibleChannelIds`) on every request, so
 * someone taken out of a channel loses its albums and photos on their next
 * request (#6439 A; signed URLs already handed out still expire on their own
 * hour):
 *
 * - an album a channel keeps (#6438), or one limited to a locked channel, is
 *   there only for that channel's readers. To anyone else it doesn't exist:
 *   listed nowhere, and 404 by id;
 * - a photo pulled from a channel shows, in whatever album it sits, only to
 *   that channel's readers, and only they can pull it.
 *
 * The database applies both on every read (`20261226003208`), from the
 * channels this service passes as readable and those open to the whole
 * chapter (`isOpenToWholeChapter`, its SQL twin
 * `chat_channel_open_to_chapter`). A message deleted in chat leaves every
 * album. Neither the reads nor the pull ever hand out a photo by someone the
 * reader blocked, as chat masks them.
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
    const urls = await this.sign(
      summaries.flatMap((summary) => coverImage(summary) ?? []),
      { chapterId, read: 'albums' },
    );
    return summaries.map((summary) =>
      this.summaryView(
        summary,
        urls,
        managesAll || summary.created_by === userId,
      ),
    );
  }

  async get(
    albumId: string,
    chapterId: string,
    userId: string,
    page: AlbumPageAsk = {},
  ): Promise<AlbumView> {
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
    return this.assemble(album, chapterId, userId, reader, page);
  }

  /** The channels this member may pull photos from: every one they read. */
  async listSourceChannels(
    chapterId: string,
    userId: string,
  ): Promise<(ChannelRef & { locked: boolean })[]> {
    const channels = (await this.albums.findSourceChannels(chapterId)).filter(
      canKeepPhotoAlbum,
    );
    const readable = await this.readableAmong(
      chapterId,
      userId,
      channels.map((channel) => channel.id),
    );
    return channels
      .filter((channel) => readable.has(channel.id))
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        locked: !isOpenToWholeChapter(channel),
      }));
  }

  /** A page of the photos of a channel this member reads, newest first. */
  async listChannelPhotos(
    chapterId: string,
    userId: string,
    channelId: string,
    before: { created_at: string; id: string } | null,
  ) {
    const channel = await this.channelAccess.readableOrNotFound(
      channelId,
      chapterId,
      userId,
    );
    if (!canKeepPhotoAlbum(channel)) {
      throw new NotAllowedError(
        "Photos in a direct message or the audit log can't go in an album",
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
          ? photosCursor(rows[rows.length - 1])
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
    const channel = await this.channelAccess.readableOrNotFound(
      channelId,
      chapterId,
      userId,
    );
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
    const channel = await this.channelAccess.readableOrNotFound(
      channelId,
      chapterId,
      userId,
    );
    if (following && !canKeepPhotoAlbum(channel)) {
      throw new NotAllowedError(CHANNEL_ALBUM_REFUSED);
    }
    const result = await this.albums.setChannelAlbum(
      chapterId,
      channelId,
      following,
      channelAlbumTitle(channel.name),
      userId,
    );
    // The database refused the channel (its own copy of the rule).
    if (result === 'closed') throw new NotAllowedError(CHANNEL_ALBUM_REFUSED);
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
    // Nobody else has seen it yet, so there is nothing more to read.
    return {
      id: album.id,
      title: album.title,
      photo_count: 0,
      cover: null,
      cover_photo_id: null,
      cover_focus: null,
      cover_first: false,
      cover_chosen: false,
      limited_to: null,
      created_by: album.created_by,
      can_edit: true,
      can_limit: true,
      first_posted_at: null,
      last_posted_at: null,
      contributors: { user_ids: [], count: 0 },
      photos: [],
      next_after: null,
      created_at: album.created_at,
      updated_at: album.updated_at,
    };
  }

  async update(
    albumId: string,
    chapterId: string,
    userId: string,
    input: {
      title?: string;
      cover_photo_id?: string | null;
      cover_focus?: CoverFocus | null;
    },
  ): Promise<AlbumView> {
    const { album, reader } = await this.readableAlbum(
      albumId,
      chapterId,
      userId,
    );
    this.assertCanEdit(album, userId, reader);

    const changes: PhotoAlbumChanges = {};
    if (typeof input.title === 'string') changes.title = input.title.trim();
    if (input.cover_photo_id !== undefined) {
      if (
        input.cover_photo_id !== null &&
        !(await this.albums.showsPhoto(
          chapterId,
          albumId,
          input.cover_photo_id,
          reader.hidden,
          reader.readable,
        ))
      ) {
        throw new InvalidInputError('That photo is not in this album');
      }
      // Where it is held belongs to the photo: a new cover, or none chosen,
      // never keeps the last one's.
      const focus = input.cover_photo_id === null ? null : input.cover_focus;
      changes.cover_photo_id = input.cover_photo_id;
      changes.cover_focus_x = focus ? Math.round(focus.x) : null;
      changes.cover_focus_y = focus ? Math.round(focus.y) : null;
    } else if (input.cover_focus !== undefined) {
      throw new InvalidInputError('Send cover_focus with its cover_photo_id');
    }
    let current = album;
    if (Object.keys(changes).length > 0) {
      const updated = await this.albums.update(albumId, chapterId, changes);
      if (!updated) throw new NotFoundError('Album not found');
      current = updated;
    }
    return this.assemble(current, chapterId, userId, reader);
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
   * album. One already in it is skipped, so an app whose answer was lost can
   * send the same add again.
   *
   * An empty album whose maker's first photos come from a locked channel is
   * limited to that channel's readers in the same write, so what is uploaded
   * to it, now or later, stays with the same people. `limited_to_channel_id`
   * is the locked channel whose readers the member was told see the album, and
   * null when they were told of none: if that isn't who would see it, nothing
   * is added. An app from before locked channels had albums leaves it out.
   */
  async addPhotos(
    albumId: string,
    chapterId: string,
    userId: string,
    input: {
      uploads?: UploadedPhotoInput[];
      chat_attachment_ids?: string[];
      limited_to_channel_id?: string | null;
    },
  ): Promise<AlbumView> {
    await this.readableAlbum(albumId, chapterId, userId);
    const uploads = input.uploads ?? [];
    const attachmentIds = [...new Set(input.chat_attachment_ids ?? [])];
    if (uploads.length + attachmentIds.length === 0) {
      throw new InvalidInputError('Pick at least one photo to add');
    }
    if (uploads.length + attachmentIds.length > ALBUM_ADD_MAX) {
      throw new InvalidInputError(
        `Add at most ${ALBUM_ADD_MAX} photos at a time`,
      );
    }

    const uploadRows = await this.checkedUploads(chapterId, albumId, uploads);
    const pulled = await this.checkedPulls(
      chapterId,
      albumId,
      userId,
      attachmentIds,
    );
    const rows: NewAlbumPhoto[] = [
      ...uploadRows,
      ...pulled.ids.map((id) => ({ chat_attachment_id: id })),
    ];

    if (rows.length > 0) {
      // Last before the rows, so no member is handed a link to a photo that
      // still says where it was taken (#6470); a few at a time, since an add
      // carries up to fifty. An add refused below (a path another album
      // already files, a full album) is refused after its objects lost their
      // metadata here: the only write it can make, and it changes no pixel.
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
      const write = (photos: readonly NewAlbumPhoto[]) =>
        this.albums.addPhotos(chapterId, albumId, userId, photos, {
          max: ALBUM_PHOTOS_MAX,
          lockedChannelId: pulled.lockedChannelId,
          toldChannelId: input.limited_to_channel_id,
        });
      let outcome = await write(rows);
      if (outcome === 'duplicate' || outcome === 'full') {
        // The same add, sent again while the first was still being worked on,
        // finds the first's photos here only now. Near the cap the database
        // counts them twice before it sees that they are the same.
        const rest = await this.notYetIn(chapterId, albumId, rows);
        if (rest.length === 0) outcome = 'added';
        else if (rest.length < rows.length) outcome = await write(rest);
      }
      switch (outcome) {
        case 'added':
          break;
        case 'gone':
          throw new NotFoundError('Album not found');
        case 'changed':
          throw new ConflictError(ALBUM_CHANGED);
        case 'full':
          throw new InvalidInputError(
            `An album holds at most ${ALBUM_PHOTOS_MAX} photos`,
          );
        case 'duplicate':
          throw new InvalidInputError(
            'One of these photos is already in an album; refresh and try again',
          );
      }
    }
    // Read again: the photos added can bring channels, and a limit, that the
    // album didn't have when it was read above.
    const after = await this.readableAlbum(albumId, chapterId, userId);
    return this.assemble(after.album, chapterId, userId, after.reader);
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
    if (!removed) throw new NotFoundError('Photo not found');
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
   * The album and its reader, or a 404 when there's no such album, it is tied
   * to a channel the reader doesn't read, or that channel was deleted while
   * not open (`channel_deleted_at`, shown to nobody): an album they can't see
   * is one they can't learn exists (#6439 A).
   */
  private async readableAlbum(
    albumId: string,
    chapterId: string,
    userId: string,
  ): Promise<{ album: PhotoAlbum; reader: Reader }> {
    const [album, reader] = await Promise.all([
      this.albums.findById(albumId, chapterId),
      this.reader(chapterId, userId, albumId),
    ]);
    const tiedTo = album && (album.channel_id ?? album.limited_to_channel_id);
    if (
      !album ||
      album.channel_deleted_at ||
      (tiedTo && !reader.readable.includes(tiedTo))
    ) {
      throw new NotFoundError('Album not found');
    }
    return { album, reader };
  }

  /**
   * What every read needs to know about the reader, read once. `readable`
   * runs the channels behind the chapter's albums, or behind `albumId` alone,
   * through chat's own read predicate; the database shows an album or a photo
   * only from a channel in it (or one open to the whole chapter). Membership
   * is read fresh each time, never cached, so a member taken out of a channel
   * loses its photos on their next request.
   */
  private async reader(
    chapterId: string,
    userId: string,
    albumId?: string,
  ): Promise<Reader> {
    const [hidden, managesAll, readable] = await Promise.all([
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
      this.rbac.memberHasAnyPermission(chapterId, userId, [
        SystemPermissions.ALBUMS_MANAGE,
      ]),
      this.albums
        .findAlbumChannelIds(chapterId, albumId)
        .then((ids) => this.readableAmong(chapterId, userId, ids)),
    ]);
    return { hidden, managesAll, readable: [...readable] };
  }

  /**
   * Which of these channels the member may read. Archived or not: the
   * question is "may they read it", not "is it in their list".
   */
  private readableAmong(
    chapterId: string,
    userId: string,
    channelIds: string[],
  ): Promise<ReadonlySet<string>> {
    return this.channelAccess.filterAccessibleChannelIds(
      chapterId,
      userId,
      channelIds,
      { includeArchived: true },
    );
  }

  /**
   * Whether this member's next photos can limit the album to a channel: it is
   * theirs, holds nothing yet, and no channel decides who sees it already. This
   * is for drawing the screen: the database decides it as it writes
   * (`add_photo_album_photos`).
   */
  private async canLimit(album: PhotoAlbum, userId: string): Promise<boolean> {
    return (
      album.created_by === userId &&
      album.channel_id === null &&
      album.limited_to_channel_id === null &&
      (await this.albums.countPhotos(album.chapter_id, album.id)) === 0
    );
  }

  /** The album's creator, or a holder of `albums:manage` (or `*`). */
  private assertCanEdit(
    album: PhotoAlbum,
    userId: string,
    reader: Reader,
  ): void {
    if (album.created_by === userId || reader.managesAll) return;
    throw new NotAllowedError(
      "Only the album's creator or an officer can change it",
    );
  }

  /** The album as `userId` sees it, with one page of its photos. */
  private async assemble(
    album: PhotoAlbum,
    chapterId: string,
    userId: string,
    reader: Reader,
    page: AlbumPageAsk = {},
  ): Promise<AlbumView> {
    const limit = page.limit ?? ALBUM_PAGE_MAX;
    const [[summary], rows, canLimit] = await Promise.all([
      this.albums.listSummaries(
        chapterId,
        reader.hidden,
        reader.readable,
        album.id,
      ),
      this.albums.findPhotoPage(
        chapterId,
        album.id,
        reader.hidden,
        reader.readable,
        page.after ?? null,
        limit,
      ),
      this.canLimit(album, userId),
    ]);
    // Deleted, or closed to this member, since it was found.
    if (!summary) throw new NotFoundError('Album not found');
    const cover = coverImage(summary);
    const urls = await this.sign(cover ? [cover, ...rows] : rows, {
      chapterId,
      albumId: album.id,
    });
    return {
      ...this.summaryView(
        summary,
        urls,
        reader.managesAll || album.created_by === userId,
      ),
      cover_chosen: summary.cover_chosen,
      can_limit: canLimit,
      first_posted_at: summary.first_posted_at,
      last_posted_at: summary.last_posted_at,
      contributors: {
        user_ids: summary.contributor_ids,
        count: summary.contributor_count,
      },
      photos: rows.flatMap((photo) => this.photoView(urls, photo) ?? []),
      next_after:
        rows.length === limit ? photosCursor(rows[rows.length - 1]) : null,
    };
  }

  /**
   * Upload claims, each checked as the service-hours proof flow checks one:
   * under the chapter's `photos/` folder and really uploaded. The path must
   * also have the exact shape a ticket mints, `<prefix><upload id>/<file>`:
   * a preview copy (`<upload id>/preview/preview.jpg`) sits under the same
   * prefix and exists, and claiming another photo's preview as an original
   * would let removing it delete a file another album shows. A preview path
   * is kept only when it is the one the ticket minted for that photo. The ones
   * the album already holds are dropped.
   */
  private async checkedUploads(
    chapterId: string,
    albumId: string,
    uploads: readonly UploadedPhotoInput[],
  ): Promise<NewAlbumPhoto[]> {
    const paths = uploads.map((upload) => upload.storage_path.trim());
    if (new Set(paths).size !== paths.length) {
      throw new InvalidInputError('The same photo is listed twice');
    }
    const prefix = albumUploadPrefix(chapterId);
    for (const path of paths) {
      if (mintedUploadId(prefix, path) === null) {
        throw new InvalidInputError(
          "storage_path must be a path from this chapter's album upload URLs",
        );
      }
    }
    const held = new Set(
      await this.albums.findUploadPathsIn(chapterId, albumId, paths),
    );
    const fresh = uploads.flatMap((upload, index) =>
      held.has(paths[index]) ? [] : [{ upload, path: paths[index] }],
    );
    await Promise.all(
      fresh.map(({ path }) =>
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
    return fresh.map(({ upload, path }) => {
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

  /** Of `rows`, the ones the album doesn't hold. */
  private async notYetIn(
    chapterId: string,
    albumId: string,
    rows: readonly NewAlbumPhoto[],
  ): Promise<NewAlbumPhoto[]> {
    const held = new Set(
      (
        await Promise.all([
          this.albums.findUploadPathsIn(
            chapterId,
            albumId,
            rows.flatMap((row) =>
              'storage_path' in row ? [row.storage_path] : [],
            ),
          ),
          this.albums.findPulledAttachmentIds(
            chapterId,
            albumId,
            rows.flatMap((row) =>
              'chat_attachment_id' in row ? [row.chat_attachment_id] : [],
            ),
          ),
        ])
      ).flat(),
    );
    return rows.filter(
      (row) =>
        !held.has(
          'storage_path' in row ? row.storage_path : row.chat_attachment_id,
        ),
    );
  }

  /**
   * The chat photos to pull, after the checks: each is a photo in this
   * chapter, its message stands, and it is in a channel this member reads and
   * albums may hold. The ones the album already holds are dropped first,
   * so an add sent again isn't refused for a message deleted since. A photo in a channel they can't read answers as one that's gone, held or
   * not, so an id can't be used to learn what is there. `lockedChannelId` is
   * the channel of the first one from a locked channel, for the album to be
   * limited to.
   */
  private async checkedPulls(
    chapterId: string,
    albumId: string,
    userId: string,
    attachmentIds: readonly string[],
  ): Promise<{ ids: string[]; lockedChannelId: string | null }> {
    if (attachmentIds.length === 0) return { ids: [], lockedChannelId: null };
    const [found, held] = await Promise.all([
      this.albums.findPullableAttachments(chapterId, attachmentIds),
      this.albums.findPulledAttachmentIds(chapterId, albumId, attachmentIds),
    ]);
    const readable = await this.readableAmong(chapterId, userId, [
      ...new Set(found.map((row) => row.channel.id)),
    ]);
    const byId = new Map(found.map((row) => [row.id, row]));
    const already = new Set(
      held.filter((id) => readable.has(byId.get(id)?.channel.id ?? '')),
    );
    const ids = attachmentIds.filter((id) => !already.has(id));
    let lockedChannelId: string | null = null;
    for (const id of ids) {
      const row = byId.get(id);
      if (
        !row ||
        row.message_is_deleted ||
        row.external_url !== null ||
        !row.content_type?.startsWith('image/') ||
        !canKeepPhotoAlbum(row.channel) ||
        !readable.has(row.channel.id)
      ) {
        throw new InvalidInputError('That photo is no longer in chat');
      }
      if (!isOpenToWholeChapter(row.channel)) {
        lockedChannelId ??= row.channel.id;
      }
    }
    return { ids, lockedChannelId };
  }

  private summaryView(
    summary: PhotoAlbumSummary,
    urls: ReadonlyMap<string, string>,
    canEdit: boolean,
  ): AlbumSummaryView {
    const cover = coverImage(summary);
    return {
      id: summary.id,
      title: summary.title,
      photo_count: summary.photo_count,
      cover: cover ? this.image(urls, cover) : null,
      cover_photo_id: summary.cover_id,
      cover_focus:
        summary.cover_focus_x !== null && summary.cover_focus_y !== null
          ? { x: summary.cover_focus_x, y: summary.cover_focus_y }
          : null,
      cover_first: summary.cover_first,
      limited_to:
        summary.limited_to_id !== null
          ? { id: summary.limited_to_id, name: summary.limited_to_name ?? '' }
          : null,
      created_by: summary.created_by,
      can_edit: canEdit,
      created_at: summary.created_at,
      updated_at: summary.updated_at,
    };
  }

  /** One photo, or nothing when its original isn't signed. */
  private photoView(
    urls: ReadonlyMap<string, string>,
    photo: VisibleAlbumPhoto,
  ): AlbumPhotoView | null {
    const image = this.image(urls, photo);
    return (
      image && {
        ...image,
        id: photo.id,
        source: photo.chat_attachment_id ? 'chat' : 'upload',
        added_by: photo.added_by,
        channel_id: photo.channel_id,
        message_id: photo.message_id,
        created_at: photo.created_at,
      }
    );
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
