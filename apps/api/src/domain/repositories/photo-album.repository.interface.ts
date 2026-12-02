import type {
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
  Pick<PhotoAlbum, 'title' | 'cover_photo_id'>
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

/** `photo_albums` and `photo_album_photos` (#6263). */
export interface IPhotoAlbumRepository {
  /**
   * Every album of the chapter, newest first, with the photos the reader
   * sees: those whose author is not in `hiddenUserIds`.
   */
  listSummaries(
    chapterId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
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
  /** The album's photos the reader sees, in the order they were added. */
  findVisiblePhotos(
    chapterId: string,
    albumId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
  ): Promise<VisibleAlbumPhoto[]>;
  /**
   * The channels the chapter's albums keep (#6438), for deciding which of
   * them the reader may read: an album linked to a channel shows only to its
   * readers (#6439 A).
   */
  findLinkedChannelIds(chapterId: string): Promise<string[]>;
  /** Every photo row the album holds, shown or not, for the size cap. */
  countPhotos(chapterId: string, albumId: string): Promise<number>;
  /** Which of these chat attachments the album already holds. */
  findPulledAttachmentIds(
    chapterId: string,
    albumId: string,
    attachmentIds: readonly string[],
  ): Promise<string[]>;
  /**
   * Adds photos in the order given. Refused with `'duplicate'` when one is
   * already there (an object in another album, or a chat photo added by a
   * racing write).
   */
  insertPhotos(
    chapterId: string,
    albumId: string,
    addedBy: string,
    photos: readonly NewAlbumPhoto[],
  ): Promise<PhotoAlbumPhoto[] | 'duplicate'>;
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
  /** The chapter's channels open to the whole chapter, by name. */
  findOpenChannels(chapterId: string): Promise<{ id: string; name: string }[]>;
  /**
   * One channel's own fields, for the open-to-the-chapter check; `null` when
   * the chapter has no such channel.
   */
  findChannel(
    chapterId: string,
    channelId: string,
  ): Promise<AlbumSourceChannel | null>;
  /** The album made for this channel (#6438), on or off; `null` when none. */
  findChannelAlbum(
    chapterId: string,
    channelId: string,
  ): Promise<PhotoAlbum | null>;
  /**
   * Turns the channel's album on (reusing it or making one titled `title`,
   * then adding the channel's photos once) or off. Resolves `'closed'` when
   * the channel isn't open to the whole chapter.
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
