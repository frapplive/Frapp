import { Inject, Injectable } from '@nestjs/common';
import {
  CHAT_CATEGORY_REPOSITORY,
  CHAT_CHANNEL_REPOSITORY,
  type IChatCategoryRepository,
  type IChatChannelRepository,
} from '#domain/repositories/chat.repository.interface';
import type {
  ChatChannel,
  ChatChannelCategory,
} from '#domain/entities/chat.entity';
import { ChannelAccessListService } from './channel-access-list.service';
import { ChannelAccessService } from './channel-access.service';
import { ChannelCacheService } from './channel-cache.service';
import { NotFoundError } from '#domain/errors/domain-error';

export interface CreateCategoryInput {
  chapter_id: string;
  name: string;
  display_order?: number;
  /** `null` or left out: everyone in the chapter (#3722). */
  who_can_see?: string[] | null;
  /** `null` or left out: everyone who can see. */
  who_can_post?: string[] | null;
}

export interface UpdateCategoryInput {
  name?: string;
  display_order?: number;
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
}

/**
 * The channels that follow a category (#7906): the ones a change to its
 * lists moves. Names only for the channels the caller can read; the rest
 * are a count, since a channel's name is itself something its who-can-see
 * list keeps from people outside it.
 */
export interface CategoryFollowers {
  channels: { id: string; name: string }[];
  hidden_count: number;
}

/**
 * Two access lists are the same list the way `is not distinct from` compares
 * `text[]` in `set_chat_category_access`: both null, or the same entries in
 * the same order.
 */
function sameAccessList(
  a: string[] | null | undefined,
  b: string[] | null | undefined,
): boolean {
  const left = a ?? null;
  const right = b ?? null;
  if (left === null || right === null) return left === right;
  return (
    left.length === right.length &&
    left.every((entry, index) => entry === right[index])
  );
}

/**
 * The TypeScript twin of `set_chat_category_access`'s `where` clause
 * (supabase/migrations/20261111233000_chat_channel_access_lists.sql): a
 * channel follows its category while it is in it, is a PUBLIC or
 * ROLE_GATED channel other than the audit log, and its lists equal the
 * category's. `findInCategoryTakingLists` already narrows the read to the
 * first three; they are checked again here so this function is the whole
 * rule on its own. Change one and the other changes with it.
 */
function followsCategory(
  channel: ChatChannel,
  category: ChatChannelCategory,
): boolean {
  return (
    channel.chapter_id === category.chapter_id &&
    channel.category_id === category.id &&
    (channel.type === 'PUBLIC' || channel.type === 'ROLE_GATED') &&
    !channel.is_audit_log &&
    sameAccessList(channel.who_can_see, category.who_can_see) &&
    sameAccessList(channel.who_can_post, category.who_can_post)
  );
}

/**
 * A chapter's channel categories: the sidebar's officer-managed groupings.
 *
 * Split out of `ChatService` (#1380). It reads and writes only
 * `chat_channel_categories`, and nothing on the chat hot path calls it. The
 * routes' `channels:manage` gate lives on the controller; the chapter scoping
 * lives here, in every lookup.
 *
 * A category also answers who can see and who can post (#3722) for the
 * channels in it that match it: a new channel copies its lists, and a change
 * to them reaches every channel that still matched the old ones, the way a
 * Discord channel synced to its category follows it.
 */
@Injectable()
export class ChatCategoryService {
  constructor(
    @Inject(CHAT_CATEGORY_REPOSITORY)
    private readonly categoryRepo: IChatCategoryRepository,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    private readonly accessLists: ChannelAccessListService,
    private readonly channelCache: ChannelCacheService,
    private readonly channelAccess: ChannelAccessService,
  ) {}

  async getCategories(chapterId: string): Promise<ChatChannelCategory[]> {
    return this.categoryRepo.findByChapter(chapterId);
  }

  async createCategory(
    input: CreateCategoryInput,
  ): Promise<ChatChannelCategory> {
    const lists = await this.accessLists.normalize(input.chapter_id, {
      who_can_see: input.who_can_see,
      who_can_post: input.who_can_post,
    });
    return this.categoryRepo.create({
      chapter_id: input.chapter_id,
      name: input.name,
      display_order: input.display_order ?? 0,
      who_can_see: lists.who_can_see ?? null,
      who_can_post: lists.who_can_post ?? null,
    });
  }

  /**
   * Categories are chapter-scoped, so a caller holding `channels:manage` in
   * their own chapter must not be able to reach another chapter's category by
   * UUID. Mirrors the channel pattern: resolve within the active chapter first
   * (404 when it does not belong there), then mutate through a chapter-scoped
   * repository call so the filter is enforced at the query too.
   */
  async getCategory(
    id: string,
    chapterId: string,
  ): Promise<ChatChannelCategory> {
    const category = await this.categoryRepo.findById(id, chapterId);
    if (!category) throw new NotFoundError('Category not found');
    return category;
  }

  /**
   * Name and order are a plain update. A change to either list goes through
   * `setAccess`, which moves the matching channels with it in one
   * transaction, and those channels leave the channel cache, since who can
   * see one decides who its pushes reach.
   */
  async updateCategory(
    id: string,
    chapterId: string,
    data: UpdateCategoryInput,
  ): Promise<ChatChannelCategory> {
    const existing = await this.getCategory(id, chapterId);
    const { who_can_see: whoCanSee, who_can_post: whoCanPost, ...plain } = data;
    const sendsLists = whoCanSee !== undefined || whoCanPost !== undefined;
    // Checked before anything is written, so a refused list leaves a rename
    // in the same request unsaved too.
    const lists = sendsLists
      ? await this.accessLists.normalize(chapterId, {
          who_can_see: whoCanSee,
          who_can_post: whoCanPost,
        })
      : null;
    let updated =
      Object.keys(plain).length > 0
        ? await this.categoryRepo.update(id, chapterId, plain)
        : existing;
    if (lists) {
      const nextSee =
        lists.who_can_see !== undefined
          ? lists.who_can_see
          : (existing.who_can_see ?? null);
      const nextPost =
        lists.who_can_post !== undefined
          ? lists.who_can_post
          : (existing.who_can_post ?? null);
      const followed = await this.categoryRepo.setAccess(
        chapterId,
        id,
        nextSee,
        nextPost,
      );
      for (const channelId of followed) this.channelCache.invalidate(channelId);
      updated = { ...updated, who_can_see: nextSee, who_can_post: nextPost };
    }
    return updated;
  }

  /**
   * The channels a change to this category's lists would move (#7906), all
   * of them, including the ones the caller can't read: `GET /v1/channels`
   * lists only what the caller reads, and `channels:manage` doesn't widen a
   * who-can-see list, so a client building this from that list shows an
   * officer outside the category's roles fewer channels than the save
   * moves. Read with the service role, narrowed in the query to the
   * category's channels that take lists and matched on the lists by
   * {@link followsCategory}; the caller's read check then decides which of
   * them they see by name. They come back in the channel list's order.
   */
  async getFollowers(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<CategoryFollowers> {
    const category = await this.getCategory(id, chapterId);
    const channels = await this.channelRepo.findInCategoryTakingLists(
      chapterId,
      id,
    );
    const following = channels.filter((channel) =>
      followsCategory(channel, category),
    );
    if (following.length === 0) return { channels: [], hidden_count: 0 };
    const readable = await this.channelAccess.filterAccessibleChannels(
      chapterId,
      userId,
      following,
    );
    const readableIds = new Set(readable.map((channel) => channel.id));
    return {
      channels: following
        .filter((channel) => readableIds.has(channel.id))
        .map((channel) => ({ id: channel.id, name: channel.name })),
      hidden_count: following.filter((channel) => !readableIds.has(channel.id))
        .length,
    };
  }

  async deleteCategory(id: string, chapterId: string): Promise<void> {
    await this.getCategory(id, chapterId);
    await this.categoryRepo.delete(id, chapterId);
  }
}
