import type {
  ChatLinkPreview,
  ChatLinkPreviewRow,
} from '../entities/chat.entity';

/**
 * A row the preview sweep reads the page of (#4806), with the video an
 * earlier read of it reached, if any (#7098).
 */
export type LinkPreviewCandidate = Pick<
  ChatLinkPreviewRow,
  'message_id' | 'chapter_id' | 'channel_id' | 'url' | 'attempts' | 'video_url'
>;

/** A row whose message or link went, with its image still to delete. */
export type GoneLinkPreview = Pick<
  ChatLinkPreviewRow,
  'message_id' | 'chapter_id' | 'image_path'
>;

/** A held image, with its message's sender, for signing. */
export interface LinkPreviewImageRow {
  message_id: string;
  image_path: string;
  sender_id: string | null;
}

/**
 * What a finish came to: whether it was stored, and the image an earlier
 * read of the message stored that this one replaced, to delete.
 */
export interface LinkPreviewFinish {
  stored: boolean;
  replacedImagePath: string | null;
}

/**
 * How many times the sweep tries a page before giving up on it. A definite
 * answer ends the row straight away, so only reads that broke on the way are
 * tried again.
 */
export const MAX_LINK_PREVIEW_ATTEMPTS = 3;

export const CHAT_LINK_PREVIEW_REPOSITORY = 'CHAT_LINK_PREVIEW_REPOSITORY';

/**
 * Chat link previews (#4806, `spec/behavior/chat/README.md` § Link previews
 * and embeds): the `chat_link_previews` bookkeeping and the card on
 * `chat_messages.link_preview`.
 *
 * Nothing here queues a row: the `chat_messages` triggers do, so every way a
 * message is written queues the same way. The sweep's reads and claim walk
 * every chapter's rows by design and return only ids, chapters, channels,
 * URLs, attempt counts, video addresses and object keys; every other method is scoped by
 * chapter.
 */
export interface IChatLinkPreviewRepository {
  /**
   * The sweep's work, across every chapter, newest first, at most `limit`:
   * `pending` rows created after `since`, never tried or last tried before
   * `retryBefore`, with at most {@link MAX_LINK_PREVIEW_ATTEMPTS} tries: a
   * row at the limit had its last try claimed and never finished, and the
   * sweep ends it as the plain link.
   */
  findPending(options: {
    since: string;
    retryBefore: string;
    limit: number;
  }): Promise<LinkPreviewCandidate[]>;
  /**
   * Claims a row for a read: raises its attempts by one and stamps
   * `checked_at`, only while the count is still the one the sweep read and
   * the row still waits for that URL. True when this call won it.
   */
  claim(row: LinkPreviewCandidate): Promise<boolean>;
  /**
   * Records the video address a claimed read reached (#7098), only while the
   * row still waits for that URL with that claim, so an end without a read
   * can still store the bare video card. `row` is the claimed row.
   */
  noteVideo(row: LinkPreviewCandidate, videoUrl: string): Promise<void>;
  /**
   * Stores a claimed read's answer: the card (null for none) and the image's
   * object key. Not stored when the message's link changed, it was deleted
   * or its preview removed, or another claim took the row since. `row` is
   * the claimed row, its `attempts` the count after the claim.
   */
  finish(
    row: LinkPreviewCandidate,
    preview: ChatLinkPreview | null,
    imagePath: string | null,
  ): Promise<LinkPreviewFinish>;
  /** Rows marked `gone`, oldest first, at most `limit`, across chapters. */
  findGone(limit: number): Promise<GoneLinkPreview[]>;
  /** Deletes a `gone` row once its image is gone. */
  deleteGone(chapterId: string, messageId: string): Promise<void>;
  /**
   * The rows of these messages in one channel that hold an image and are
   * `done`, for signing, each with its message's sender for the block list.
   */
  findImages(
    chapterId: string,
    channelId: string,
    messageIds: string[],
  ): Promise<LinkPreviewImageRow[]>;
  /**
   * The cards these messages show, by message id, for the links in a Frapp
   * Intelligence answer that cites them (#8555). A message with no card, or
   * deleted, is not in it.
   */
  findCards(
    chapterId: string,
    messageIds: string[],
  ): Promise<ReadonlyMap<string, ChatLinkPreview>>;
  /**
   * The sender's "Remove preview": clears the card and marks the row `gone`.
   * True when a card was cleared.
   */
  remove(chapterId: string, messageId: string): Promise<boolean>;
}
