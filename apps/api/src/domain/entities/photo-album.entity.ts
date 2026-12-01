/**
 * Photos (#6263, `spec/behavior/photos.md`): chapter photo albums.
 * Migration `20261129223009_photo_albums.sql`; a channel's album,
 * `20261201175116` and `20261201060320` (#6438).
 */

/**
 * An album (`photo_albums`). Every member of the chapter sees it, except one
 * a channel keeps, which only the channel's readers see (#6439 A).
 */
export interface PhotoAlbum {
  id: string;
  chapter_id: string;
  title: string;
  /** The photo it shows as its cover; `null` is the first photo added. */
  cover_photo_id: string | null;
  created_by: string | null;
  /**
   * The channel this album keeps (#6438); stays set while `follows_channel`
   * is off, so turning it back on reuses this album.
   */
  channel_id: string | null;
  /** On: every image posted in `channel_id` joins the album as it's posted. */
  follows_channel: boolean;
  /**
   * Set when its channel was deleted while not open to the whole chapter:
   * the album then shows to nobody (`20261201060320`). Optional so a row
   * read before that migration still types.
   */
  channel_deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * One photo in an album (`photo_album_photos`): an upload (`storage_path` in
 * the `photos` bucket) or a photo pulled from chat (`chat_attachment_id`),
 * exactly one of the two.
 */
export interface PhotoAlbumPhoto {
  id: string;
  album_id: string;
  chapter_id: string;
  added_by: string | null;
  storage_path: string | null;
  preview_storage_path: string | null;
  chat_attachment_id: string | null;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  created_at: string;
}

/**
 * A photo as a member sees it (`visible_photo_album_photos`): an upload, or a
 * pulled photo whose message stands in a channel still open to the whole
 * chapter, resolved to the object it shows. `chat_attachment_id`,
 * `channel_id`, `message_id` and `sender_id` are set for a pulled photo only.
 */
export interface VisibleAlbumPhoto {
  id: string;
  album_id: string;
  added_by: string | null;
  created_at: string;
  bucket: string;
  storage_path: string;
  preview_storage_path: string | null;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  chat_attachment_id: string | null;
  channel_id: string | null;
  message_id: string | null;
  sender_id: string | null;
}

/**
 * An album with what the reader sees of it (`photo_album_summaries`): its
 * photo count and its cover (the chosen photo while it shows, else the first
 * one added; every `cover_*` is `null` for an album with nothing to show).
 */
export interface PhotoAlbumSummary {
  id: string;
  title: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  photo_count: number;
  cover_id: string | null;
  cover_bucket: string | null;
  cover_storage_path: string | null;
  cover_preview_storage_path: string | null;
  cover_width: number | null;
  cover_height: number | null;
  cover_thumbhash: string | null;
}

/** A photo posted in a channel, for "Add from a channel" (`channel_photo_attachments`). */
export interface ChannelPhotoAttachment {
  id: string;
  message_id: string;
  bucket: string;
  storage_path: string;
  preview_storage_path: string | null;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  sender_id: string | null;
  created_at: string;
}

/**
 * A chat attachment a member asked to pull into an album, with what decides
 * whether it may be: its channel's access fields and its message's state.
 */
export interface PullableChatAttachment {
  id: string;
  content_type: string | null;
  external_url: string | null;
  channel: {
    type: string;
    who_can_see: string[] | null;
    is_audit_log: boolean | null;
  };
  message_is_deleted: boolean;
}

/** A channel's own fields, for the open-to-the-chapter check and an album's title. */
export interface AlbumSourceChannel {
  name: string;
  type: string;
  who_can_see: string[] | null;
  is_audit_log: boolean | null;
}
