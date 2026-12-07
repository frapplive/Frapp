import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CHAT_MESSAGE_LINK_REPOSITORY } from '#domain/repositories/chat-message-link.repository.interface';
import type { IChatMessageLinkRepository } from '#domain/repositories/chat-message-link.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type {
  ChannelType,
  ChatChannel,
  ChatLinkMemberStateValue,
  ChatMessageLink,
} from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { ChatBlockService } from './chat-block.service';
import { displayNamesById } from './display-names';

/** How long a link shows on Activity, from when it was posted. */
export const ACTIVITY_LINK_WINDOW_DAYS = 30;
/** Rows the Links list carries, like every Activity list. */
const LINK_LIST_LIMIT = 25;
/**
 * How many of the newest showing links in the caller's channels are read
 * before their own, blocked and Done or Hidden ones are dropped. A member
 * would need 175 of those inside 30 days to lose a row to it.
 */
const LINK_SCAN_LIMIT = 200;
/**
 * Rows a channel's own Links list carries (#5809): its newest links, whatever
 * their age or the chapter-wide count.
 */
export const CHANNEL_LINK_LIMIT = 100;

/**
 * What the Activity read already knows about the caller in chat, read once
 * per request and shared with the polls section: chat's own channel list for
 * them (`ChatService.getChannels`, the access rule) and their block list.
 */
export interface ChatReads {
  channels: Pick<ChatChannel, 'id' | 'name' | 'type' | 'activity_excluded'>[];
  blockedUserIds: string[];
}

/** A sign-up link on the caller's Activity page. */
export interface ActivityLink {
  id: string;
  url: string;
  /** Lower-cased, without `www.`: what a row shows as where the link goes. */
  host: string;
  /**
   * The page's own name, read once in the background (#4187); null when it
   * had none worth showing or hasn't been read yet, and the row shows its
   * kind instead.
   */
  title: string | null;
  /** The chat message it was posted in, for "Open in chat". */
  message_id: string;
  /**
   * Set when that message is a thread reply, which the channel's timeline
   * doesn't show: "Open in chat" opens this thread instead.
   */
  thread_root_id: string | null;
  channel_id: string;
  /** The channel's name; a direct message's is server-generated, so use `channel_type`. */
  channel_name: string;
  channel_type: ChannelType;
  /** Null for an imported author with no Frapp account. */
  posted_by: string | null;
  /** Empty when the poster cannot be resolved. */
  posted_by_name: string;
  posted_at: string;
  /**
   * Whether the caller hasn't opened it since it was posted
   * (`spec/behavior/activity.md` § Unread). Set by `ActivityService`, which
   * reads every section's opens at once.
   */
  unread: boolean;
  /**
   * Until when the caller snoozed it, while the snooze lasts; `null` when it
   * isn't snoozed (`spec/behavior/activity.md` § Snooze). Always null in
   * `made_by_you`.
   */
  snoozed_until: string | null;
}

/**
 * A sign-up link in a channel's own Links list (#5809): every link still
 * showing in the channel, with the caller's Done or Hide on it.
 */
export interface ChannelLink extends ActivityLink {
  /** The caller's Done or Hide; null when they have marked neither. */
  state: ChatLinkMemberStateValue | null;
}

/**
 * Links on Activity (#3897, `spec/behavior/activity.md` § Links): the read
 * behind the Links section, each member's Done and Hide, and an officer's
 * remove for everyone.
 *
 * The channel access rule is chat's own: a link is listed only from a channel
 * in the caller's chat channel list (`ChatService.getChannels`, passed in as
 * {@link ChatReads}), and a state is set only on a link whose channel
 * {@link ChannelAccessService.assertChannelAccess} lets them read. The index
 * itself is written by database triggers on `chat_messages`, never here.
 */
@Injectable()
export class ActivityLinkService {
  constructor(
    private readonly channelAccess: ChannelAccessService,
    @Inject(CHAT_MESSAGE_LINK_REPOSITORY)
    private readonly linkRepo: IChatMessageLinkRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
    private readonly chatBlocks: ChatBlockService,
  ) {}

  /**
   * The caller's links, newest first, at most 25: posted in the last 30 days
   * in a channel they can read that is not left out of Activity, not removed
   * by an officer, not their own, not from a member they blocked, and not
   * marked Done or Hidden by them.
   */
  async listFor(
    chapterId: string,
    userId: string,
    now: number,
    { channels, blockedUserIds }: ChatReads,
  ): Promise<ActivityLink[]> {
    const feeding = new Map(
      channels
        .filter((channel) => channel.activity_excluded !== true)
        .map((channel) => [channel.id, channel]),
    );
    const since = new Date(
      now - ACTIVITY_LINK_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    const showing = await this.linkRepo.findShowing(chapterId, {
      since,
      channelIds: [...feeding.keys()],
      limit: LINK_SCAN_LIMIT,
    });
    const blocked = new Set(blockedUserIds);
    const candidates = showing.filter(
      (link) =>
        feeding.has(link.channel_id) &&
        link.posted_by !== userId &&
        !(link.posted_by && blocked.has(link.posted_by)),
    );
    const states = await this.linkRepo.findStates(
      chapterId,
      userId,
      candidates.map((link) => link.id),
    );
    const settled = new Set(states.map((state) => state.link_id));
    const listed = candidates
      .filter((link) => !settled.has(link.id))
      .slice(0, LINK_LIST_LIMIT);

    const names = await displayNamesById(
      this.userRepo,
      listed.flatMap((link) => (link.posted_by ? [link.posted_by] : [])),
    );
    return listed.flatMap((link) => {
      const channel = feeding.get(link.channel_id);
      if (!channel) return [];
      return {
        id: link.id,
        url: link.url,
        host: link.host,
        title: link.title ?? null,
        message_id: link.message_id,
        thread_root_id: link.thread_root_id ?? null,
        channel_id: link.channel_id,
        channel_name: channel.name,
        channel_type: channel.type,
        posted_by: link.posted_by,
        posted_by_name: link.posted_by ? (names.get(link.posted_by) ?? '') : '',
        posted_at: link.posted_at,
        unread: false,
        snoozed_until: null,
      };
    });
  }

  /**
   * One channel's Links (#5809, `spec/behavior/activity.md` § Links): every
   * link still showing in it, newest first, at most {@link CHANNEL_LINK_LIMIT}.
   * Unlike {@link listFor}, which is a to-do list, it keeps the caller's own
   * links, the ones they marked Done or Hidden (with that state), links of any
   * age, and links in a channel left out of Activity; it still leaves out
   * links an officer removed and links from members the caller blocked, as
   * chat masks their messages. A channel the caller can't read answers as
   * missing, as chat's own reads do.
   */
  async listForChannel(
    chapterId: string,
    userId: string,
    channelId: string,
  ): Promise<ChannelLink[]> {
    const channel = await this.readableChannel(chapterId, userId, channelId);
    const [showing, blockedUserIds] = await Promise.all([
      this.linkRepo.findShowing(chapterId, {
        channelIds: [channel.id],
        limit: CHANNEL_LINK_LIMIT,
      }),
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
    ]);
    const blocked = new Set(blockedUserIds);
    const listed = showing.filter(
      (link) => !(link.posted_by && blocked.has(link.posted_by)),
    );
    if (listed.length === 0) return [];
    const ids = listed.map((link) => link.id);
    const [states, names] = await Promise.all([
      this.linkRepo.findStates(chapterId, userId, ids),
      displayNamesById(
        this.userRepo,
        listed.flatMap((link) => (link.posted_by ? [link.posted_by] : [])),
      ),
    ]);
    const stateOf = new Map(states.map((row) => [row.link_id, row.state]));
    return listed.map((link) => {
      const state = stateOf.get(link.id) ?? null;
      return {
        id: link.id,
        url: link.url,
        host: link.host,
        title: link.title ?? null,
        message_id: link.message_id,
        thread_root_id: link.thread_root_id ?? null,
        channel_id: link.channel_id,
        channel_name: channel.name,
        channel_type: channel.type,
        posted_by: link.posted_by,
        posted_by_name: link.posted_by ? (names.get(link.posted_by) ?? '') : '',
        posted_at: link.posted_at,
        // Unread and snoozes are Activity's (`ActivityService`); a client
        // takes a row's dot from Activity's own read.
        unread: false,
        snoozed_until: null,
        state,
      };
    });
  }

  /** Marks a link Done or Hidden for the caller. Idempotent. */
  async setState(
    chapterId: string,
    userId: string,
    linkId: string,
    state: ChatLinkMemberStateValue,
  ): Promise<void> {
    await this.requireReadableLink(chapterId, userId, linkId);
    await this.linkRepo.setState(chapterId, linkId, userId, state);
  }

  /** Clears the caller's Done or Hide, so the link shows again. Idempotent. */
  async clearState(
    chapterId: string,
    userId: string,
    linkId: string,
  ): Promise<void> {
    await this.requireReadableLink(chapterId, userId, linkId);
    await this.linkRepo.clearState(chapterId, linkId, userId);
  }

  /**
   * An officer's remove for everyone (`removedBy` set), or its undo (`null`).
   * The route requires `channels:manage`, and like chat's other
   * `channels:manage` actions this is chapter-scoped, not gated on reading
   * the channel.
   */
  async setRemoved(
    chapterId: string,
    linkId: string,
    removedBy: string | null,
  ): Promise<void> {
    const updated = await this.linkRepo.setRemoved(
      chapterId,
      linkId,
      removedBy,
    );
    if (!updated) throw new NotFoundException('Link not found');
  }

  /**
   * A channel the caller can read. One they can't answers as missing, so the
   * route can't be used to learn which channels exist.
   */
  private async readableChannel(
    chapterId: string,
    userId: string,
    channelId: string,
  ): Promise<ChatChannel> {
    try {
      return await this.channelAccess.assertChannelAccess(
        channelId,
        chapterId,
        userId,
        'read',
      );
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw new NotFoundException('Channel not found');
      }
      throw error;
    }
  }

  /**
   * A link in the chapter whose channel the caller can read. A link they
   * can't read answers as missing, so the route can't be used to learn which
   * links exist in channels they can't see.
   */
  private async requireReadableLink(
    chapterId: string,
    userId: string,
    linkId: string,
  ): Promise<ChatMessageLink> {
    const link = await this.linkRepo.findById(chapterId, linkId);
    if (!link) throw new NotFoundException('Link not found');
    try {
      await this.channelAccess.assertChannelAccess(
        link.channel_id,
        chapterId,
        userId,
        'read',
      );
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw new NotFoundException('Link not found');
      }
      throw error;
    }
    return link;
  }
}
