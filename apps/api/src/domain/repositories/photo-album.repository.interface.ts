import type {
  AddPhotosOutcome,
  AlbumSourceChannel,
  ChannelPhotoAttachment,
  PhotoAlbum,
  PhotoAlbumPhoto,
  PhotoAlbumSummary,
  PullableChatAttachment,
  VisibleAlbumPhoto,
} from '../entities/photo-album.entity';

export const PHOTO_ALBUM_REPOSITORY = 'PHOTO_ALBUM_REPOSITORY';

/** What an album edit may change. */
export type PhotoAlbumChanges = Partial<
  Pick<
    PhotoAlbum,
    'title' | 'cover_photo_id' | 'cover_focus_x' | 'cover_focus_y'
  >
>;

/** A photo row to add: an upload or a pulled chat photo. */
export type NewAlbumPhoto =
  | {
      storage_path: string;
      preview_storage_path: string | null;
      width: number | null;
      height: number | null;
      thumbhash: string | null;
    }
  | { chat_attachment_id: string };

/** An uploaded object an album held, to delete once its row is gone. */
export interface AlbumUploadObject {
  storage_path: string;
  preview_storage_path: string | null;
}

export interface AddPhotosOptions {
  max: number;
  /** The first locked channel the photos come from. */
  lockedChannelId: string | null;
  /**
   * The locked channel whose readers the member was told see the album; null
   * for the whole chapter, and undefined when they were told nothing.
   */
  toldChannelId: string | null | undefined;
}

/** `photo_albums` and `photo_album_photos` (#6263). */
export interface IPhotoAlbumRepository {
  /**
   * Every album the reader sees, newest first, or just `albumId`, with what
   * they see of it: photos whose author is not in `hiddenUserIds`, from the
   * channels open to the chapter and those in `readableChannelIds`.
   */
  listSummaries(
    chapterId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
    albumId?: string,
  ): Promise<PhotoAlbumSummary[]>;
  findById(id: string, chapterId: string): Promise<PhotoAlbum | null>;
  create(data: {
    chapter_id: string;
    title: string;
    created_by: string;
  }): Promise<PhotoAlbum>;
  /** `null` when the chapter has no such album. */
  update(
    id: string,
    chapterId: string,
    changes: PhotoAlbumChanges,
  ): Promise<PhotoAlbum | null>;
  /**
   * Deletes the album and its photo rows. Resolves to the uploaded objects it
   * held, for the caller to delete; a pulled photo's object is chat's.
   */
  delete(id: string, chapterId: string): Promise<AlbumUploadObject[]>;
  /**
   * A page of the album's photos the reader sees, after the `after` row (its
   * time and id) when given: newest first in an album a channel keeps, else
   * in the order they were added.
   */
  findPhotoPage(
    chapterId: string,
    albumId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
    after: { created_at: string; id: string } | null,
    limit: number,
  ): Promise<VisibleAlbumPhoto[]>;
  /** Whether the reader sees this photo in the album. */
  showsPhoto(
    chapterId: string,
    albumId: string,
    photoId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
  ): Promise<boolean>;
  /**
   * The channels that decide what a reader sees of the chapter's albums, or
   * of `albumId`: those an album keeps or is limited to, and those its photos
   * were posted in. The caller checks which of them the reader may read.
   */
  findAlbumChannelIds(chapterId: string, albumId?: string): Promise<string[]>;
  /** Every photo row the album holds, shown or not. */
  countPhotos(chapterId: string, albumId: string): Promise<number>;
  /** Which of these chat attachments the album already holds. */
  findPulledAttachmentIds(
    chapterId: string,
    albumId: string,
    attachmentIds: readonly string[],
  ): Promise<string[]>;
  /** Which of these uploads, by storage path, the album already holds. */
  findUploadPathsIn(
    chapterId: string,
    albumId: string,
    paths: readonly string[],
  ): Promise<string[]>;
  /**
   * Adds photos in the order given, and limits the album to
   * `lockedChannelId`'s readers in the same write when they are its maker's
   * first. Nothing is written unless it answers `'added'`: `'gone'` (no such
   * album), `'changed'` (who would see it isn't `toldChannelId`'s readers),
   * `'full'` (past `max`, for an album no channel keeps), or `'duplicate'`
   * (one is already filed: an object in another album, or a photo this album
   * was given by a racing write).
   */
  addPhotos(
    chapterId: string,
    albumId: string,
    addedBy: string,
    photos: readonly NewAlbumPhoto[],
    options: AddPhotosOptions,
  ): Promise<AddPhotosOutcome | 'duplicate'>;
  /** Removes one photo; resolves to the row removed, or `null`. */
  deletePhoto(
    chapterId: string,
    albumId: string,
    photoId: string,
  ): Promise<PhotoAlbumPhoto | null>;
  /**
   * The chapter's chat attachments among `ids`, with what decides whether a
   * member may pull them into an album. An id from another chapter is left out.
   */
  findPullableAttachments(
    chapterId: string,
    ids: readonly string[],
  ): Promise<PullableChatAttachment[]>;
  /** The chapter's channels but its direct conversations, by name. */
  findSourceChannels(
    chapterId: string,
  ): Promise<(AlbumSourceChannel & { id: string })[]>;
  /** The album made for this channel (#6438), on or off; `null` when none. */
  findChannelAlbum(
    chapterId: string,
    channelId: string,
  ): Promise<PhotoAlbum | null>;
  /**
   * Turns the channel's album on (reusing it or making one titled `title`,
   * then adding the channel's photos once) or off. Resolves `'closed'` when
   * the channel can't keep one.
   */
  setChannelAlbum(
    chapterId: string,
    channelId: string,
    follow: boolean,
    title: string,
    userId: string,
  ): Promise<'set' | 'closed'>;
  /**
   * The channel's photos, newest first, after the `before` row (its time
   * and id) when given.
   */
  findChannelPhotos(
    chapterId: string,
    channelId: string,
    before: { created_at: string; id: string } | null,
    limit: number,
    hiddenUserIds: readonly string[],
  ): Promise<ChannelPhotoAttachment[]>;
}
