import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
  CHANNEL_READ_RECEIPT_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  IChatChannelRepository,
  IChatMessageRepository,
  IChannelReadReceiptRepository,
} from '#domain/repositories/chat.repository.interface';
import type {
  ChatChannel,
  ChatChannelListItem,
  ChatChannelView,
  ChannelUnreadCount,
  ChannelLatestMessage,
} from '#domain/entities/chat.entity';
import {
  PHOTO_ALBUM_REPOSITORY,
  type IPhotoAlbumRepository,
} from '#domain/repositories/photo-album.repository.interface';
import { ChannelAccessService } from './channel-access.service';
import { ChatEventNamesService } from './chat-event-names.service';
import { withMentionsRead } from './chat-push-preview';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * The channels a member can open, and what their channel list shows beside
 * each: hidden or not, unread counts, the latest message. It writes nothing.
 */
@Injectable()
export class ChatChannelListService {
  private readonly logger = new Logger(ChatChannelListService.name);

  constructor(
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(CHANNEL_READ_RECEIPT_REPOSITORY)
    private readonly readReceiptRepo: IChannelReadReceiptRepository,
    @Inject(PHOTO_ALBUM_REPOSITORY)
    private readonly photoAlbumRepo: IPhotoAlbumRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly eventNames: ChatEventNamesService,
  ) {}

  // ── Channels ─────────────────────────────────────────────────────────

  /**
   * The chapter's channels, reduced to the ones this caller may read.
   *
   * The filter is load-bearing, not defensive. A channel row carries `name`,
   * `description`, `who_can_see` and `member_ids`, and a DM is
   * server-named `dm-<userA>-<userB>` — so the pair in a direct message is
   * disclosed twice over by a single unfiltered row. Returning the chapter's
   * full list to everyone holding `members:view` would publish the chapter's
   * entire private and direct-message graph, which is a strictly larger leak
   * than the unread counts already filter for.
   */
  async getChannels(
    chapterId: string,
    userId: string,
  ): Promise<ChatChannelView[]> {
    const accessible = await this.accessibleChannels(chapterId, userId);
    return this.channelAccess.withPostCapability(chapterId, userId, accessible);
  }

  /**
   * `GET /v1/channels`: {@link getChannels} plus whether this caller has hidden
   * each row from their own list (#2303), and the photo album each channel
   * keeps, for its menu's "Photo album".
   *
   * Its own method rather than fields `getChannels` always computes, because
   * `getChannels` has callers that only need which channels the caller can
   * read (the Activity page placing its poll cards), and each lookup is a
   * round trip they would pay for and throw away. Both run beside the
   * post-capability projection, not after it, so they add no latency to the
   * list.
   */
  async getChannelList(
    chapterId: string,
    userId: string,
  ): Promise<ChatChannelListItem[]> {
    const accessible = await this.accessibleChannels(chapterId, userId);
    const [views, hidden, albums] = await Promise.all([
      this.channelAccess.withPostCapability(chapterId, userId, accessible),
      // Only a caller with a DM in the list can have hidden anything.
      accessible.some((channel) => channel.type === 'DM')
        ? this.findHiddenChannelIds(chapterId, userId)
        : Promise.resolve(new Set<string>()),
      this.findAlbumIds(chapterId),
    ]);
    return views.map((view) => ({
      ...view,
      hidden: hidden.has(view.id),
      ...(albums && { photo_album_id: albums.get(view.id) ?? null }),
    }));
  }

  private async accessibleChannels(
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel[]> {
    const channels = await this.channelRepo.findByChapter(chapterId);
    return this.channelAccess.filterAccessibleChannels(
      chapterId,
      userId,
      channels,
    );
  }

  /**
   * The DMs this caller hid (#2303), or none when the lookup fails.
   *
   * Failing open is deliberate, and it is the only direction that is safe
   * here. This read sits on the chat home screen of every member with a DM,
   * and a hide is a list preference, not an access rule: a thread shown that
   * the member had put away costs them a long press, while a thrown error
   * costs them the whole channel list. It also keeps the list working against
   * a database the `get_hidden_channel_ids` migration has not reached — an
   * API-only deploy, or that migration rolled back.
   */
  private async findHiddenChannelIds(
    chapterId: string,
    userId: string,
  ): Promise<Set<string>> {
    try {
      return await this.readReceiptRepo.findHiddenChannelIds(chapterId, userId);
    } catch (error) {
      // `warning`: failing open is the design (above), but a read that keeps
      // failing would leave every member's hides ignored with nothing but a
      // log line to show for it (#4096).
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-hidden-channels-read',
        message: `Could not read hidden channels for chapter ${chapterId}; showing them all`,
        error,
      });
      return new Set();
    }
  }

  /**
   * The album each of the chapter's channels keeps, by channel. An album's
   * readers are its channel's, so a row the caller sees may name it. `null`
   * when the lookup fails: a menu row short is better than no channel list,
   * and "keeps none" would offer to make an album the channel already has.
   */
  private async findAlbumIds(
    chapterId: string,
  ): Promise<Map<string, string> | null> {
    try {
      const albums = await this.photoAlbumRepo.findChannelAlbumIds(chapterId);
      return new Map(albums.map((album) => [album.channel_id, album.id]));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-channel-albums-read',
        message: `Could not read the channels' photo albums for chapter ${chapterId}; listing the channels without them`,
        error,
      });
      return null;
    }
  }

  /**
   * Route-facing single-channel read: 404 outside the caller's chapter, 403 for
   * one inside it they cannot see. Mutations use
   * {@link ChatChannelService.requireChannelInChapter} instead — see the note there.
   */
  async getChannel(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannelView> {
    const channel = await this.channelAccess.assertChannelAccess(
      id,
      chapterId,
      userId,
    );
    const [withCapability] = await this.channelAccess.withPostCapability(
      chapterId,
      userId,
      [channel],
    );
    return withCapability;
  }

  /**
   * Unread and mention tallies per channel, for the channel list's badges.
   *
   * The RPC deliberately returns a row for every channel in the chapter,
   * including ones the caller cannot see, so that the access rules live in
   * exactly one place instead of being restated in SQL where they could drift.
   * Filtering here is therefore load-bearing, not defensive: an unread count is
   * enough on its own to reveal that a DM between two other members exists and
   * is active. `filterAccessibleChannelIds` is the same batch predicate the
   * chapter-wide poll list uses for that reason.
   */
  async getUnreadCounts(
    chapterId: string,
    userId: string,
  ): Promise<ChannelUnreadCount[]> {
    const rows = await this.readReceiptRepo.getUnreadCounts(chapterId, userId);
    if (rows.length === 0) return [];

    // No "has a DM" guard on the hidden lookup, unlike `getChannelList`: this
    // read never loads channel types (`filterAccessibleChannelIds` returns
    // ids), so a guard would have to wait for the access check and serialize
    // the two on the most-polled chat read. The RPC is cheap for a member who
    // hid nothing: it starts from their own receipts with `hidden_at` set.
    const [accessible, hidden] = await Promise.all([
      this.channelAccess.filterAccessibleChannelIds(
        chapterId,
        userId,
        rows.map((row) => row.channel_id),
      ),
      this.findHiddenChannelIds(chapterId, userId),
    ]);
    // A DM the caller hid (#2303) has no row on screen to open, so a count on
    // it would light the app badge with nothing to clear it from. The hide
    // marks the thread read, and anything that makes it unread again also
    // brings it back, with one exception: a member the caller has blocked
    // can still post into it (a block withholds, it never refuses), and that
    // count is exactly the one that must not surface here. A missing row
    // reads as fully read on both clients.
    return rows.filter(
      (row) => accessible.has(row.channel_id) && !hidden.has(row.channel_id),
    );
  }

  /**
   * Each readable channel's latest message, for Chat home's row previews.
   *
   * Filtered exactly as `getUnreadCounts` is, and for the same reason: the RPC
   * answers for every channel in the chapter, and a preview would reveal far
   * more than a count does about a DM between two other members. A DM the
   * caller hid has no row to preview, so it is left out too.
   *
   * The records a message mentions are put in words here, for this caller: an
   * event they may see by its name, any other as "an event". The answer is one
   * member's, and every client only previews it.
   */
  async getLatestMessages(
    chapterId: string,
    userId: string,
  ): Promise<ChannelLatestMessage[]> {
    const rows = await this.messageRepo.findLatestPerChannel(chapterId, userId);
    if (rows.length === 0) return [];
    const [accessible, hidden] = await Promise.all([
      this.channelAccess.filterAccessibleChannelIds(
        chapterId,
        userId,
        rows.map((row) => row.channel_id),
      ),
      this.findHiddenChannelIds(chapterId, userId),
    ]);
    const shown = rows.filter(
      (row) => accessible.has(row.channel_id) && !hidden.has(row.channel_id),
    );
    const events = await this.eventNames.forMember(shown, chapterId, userId);
    return shown.map((row) => ({
      ...row,
      content: withMentionsRead(row.content, events),
      ...(row.forwarded_from
        ? {
            forwarded_from: {
              ...row.forwarded_from,
              content: withMentionsRead(row.forwarded_from.content, events),
            },
          }
        : {}),
    }));
  }
}
