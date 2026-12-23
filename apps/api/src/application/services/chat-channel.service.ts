import { Inject, Injectable } from '@nestjs/common';
import { isDirectChannel } from '@repo/validation';
import { CHAT_CHANNEL_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatChannelRepository } from '#domain/repositories/chat.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { ChatAttachmentService } from './chat-attachment.service';
import { ChannelCacheService } from './channel-cache.service';
import { ChannelAccessListService } from './channel-access-list.service';
import {
  type CreateChannelInput,
  type UpdateChannelInput,
} from './chat-inputs';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

// `required_permissions` and `is_read_only` were how a page from before #3722
// said who could see and post. A page left open across the deploy may still
// send them; one that would change access is refused rather than ignored, so
// an officer never believes a channel is locked down when it isn't.
const LEGACY_ACCESS_FIELDS_MESSAGE =
  'Frapp was updated. Reload the page to choose who can see and post in this channel.';

// A DM or group DM belongs to its members (#3633), so `PATCH /v1/channels/:id`
// refuses every field of one.
const DIRECT_CHANNEL_SETTINGS_MESSAGE =
  'A DM or group DM has no channel settings to change';

/**
 * The chapter's channels as officers keep them: made, changed, deleted, and
 * who is in a private one. DMs and group DMs are {@link ChatConversationService}'s.
 */
@Injectable()
export class ChatChannelService {
  constructor(
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    private readonly channelAccess: ChannelAccessService,
    // Who can see and post (#3722): checks and fills in the two lists.
    private readonly accessLists: ChannelAccessListService,
    private readonly channelCache: ChannelCacheService,
    // Every read and write of the chat buckets goes through it (#1380).
    private readonly attachments: ChatAttachmentService,
  ) {}

  /**
   * Chapter-scoped resolve with no per-user ACL, for the `channels:manage`
   * mutations. An officer editing or deleting a channel is authorized by that
   * permission, not by membership of the channel itself, so this deliberately
   * does not run `canAccessChannel` — otherwise managing a PRIVATE channel you
   * are not in would start 403ing.
   */
  async requireChannelInChapter(
    id: string,
    chapterId: string,
  ): Promise<ChatChannel> {
    const channel = await this.channelRepo.findById(id, chapterId);
    if (!channel) throw new NotFoundError('Channel not found');
    return channel;
  }

  /**
   * @param userId the caller, passed positionally like every other policy input
   *   on the chat services, rather than as a field on `input`, whose members are all `chat_channels` columns.
   *   A PRIVATE channel seeds its `member_ids` with exactly this user (#1008).
   */
  async createChannel(
    input: CreateChannelInput,
    userId: string,
  ): Promise<ChatChannel> {
    if (input.type === 'DM' || input.type === 'GROUP_DM') {
      throw new InvalidInputError(
        'Use the DM endpoint to create direct messages',
      );
    }

    if (
      (input.required_permissions ?? []).length > 0 ||
      input.is_read_only === true
    ) {
      throw new InvalidInputError(LEGACY_ACCESS_FIELDS_MESSAGE);
    }

    await this.accessLists.assertCategoryInChapter(
      input.chapter_id,
      input.category_id,
    );

    // Who can see and post (#3722): the lists sent, else the category's.
    // Writes `type` and `is_read_only` to match, which the database checks.
    const access = await this.accessLists.forNewChannel(
      input.chapter_id,
      input.type,
      input.category_id ?? null,
      { who_can_see: input.who_can_see, who_can_post: input.who_can_post },
    );

    return this.channelRepo.create({
      chapter_id: input.chapter_id,
      name: input.name,
      description: input.description ?? null,
      ...access,
      category_id: input.category_id ?? null,
      display_locked: input.display_locked ?? false,
      // Recorded so the creator can set Always formal later without holding
      // `channels:manage` (#3787, `setDisplayLock`).
      created_by: userId,
      // Seed the creator so a PRIVATE channel is readable by at least one
      // person. `canAccessChannel` resolves PRIVATE as membership of this list
      // with **no `"*"` wildcard bypass**, so a row landing with `member_ids`
      // NULL is invisible to every user including its creator and a President.
      // Before #1302 there was no repair path, since `updateChannel` cannot
      // write this column, so such a channel was unreachable from every read
      // surface once #1001 filtered the list (#1008). `addPrivateChannelMember`
      // now repairs one, but only for an officer who already has its id.
      //
      // Only PRIVATE. PUBLIC and ROLE_GATED resolve access by chapter
      // membership and `who_can_see` respectively and never consult this column,
      // so populating it there would imply a membership that means nothing.
      // DM and GROUP_DM cannot reach here — they are rejected above and set
      // their own membership in `getOrCreateDm` / `createGroupDm`.
      member_ids: input.type === 'PRIVATE' ? [userId] : null,
    });
  }

  async updateChannel(
    id: string,
    chapterId: string,
    input: UpdateChannelInput,
  ): Promise<ChatChannel> {
    const existing = await this.requireChannelInChapter(id, chapterId);
    // A DM or group DM belongs to its members, not the chapter's officers
    // (#3633): no field of it is a `channels:manage` setting. Refused whole,
    // which also covers the chapter default, Activity and the push default a
    // DM has no use for (the push worker defaults every DM to `all`).
    if (isDirectChannel(existing)) {
      throw new InvalidInputError(DIRECT_CHANNEL_SETTINGS_MESSAGE);
    }
    const {
      who_can_see: whoCanSee,
      who_can_post: whoCanPost,
      match_category_access: matchCategoryAccess,
      required_permissions: legacyPermissions,
      is_read_only: legacyReadOnly,
      ...data
    } = input;

    // The audit log (#3909) is the chapter's record of officer changes, so
    // its two defining settings are locked: everyone sees it and only Frapp
    // posts in it (`forChannelUpdate` refuses lists for it), and it keeps
    // its name, which members know it by. The flag (not the name) is what
    // the server keys on, so this is about members finding it, not about the
    // mirror. Description, group and push default stay editable.
    if (existing.is_audit_log) {
      if (legacyReadOnly === false) {
        throw new InvalidInputError(
          'The audit log channel is always read-only',
        );
      }
      if (data.name !== undefined && data.name !== existing.name) {
        throw new InvalidInputError("The audit log channel can't be renamed");
      }
    }

    if (
      legacyPermissions !== undefined ||
      (legacyReadOnly !== undefined && legacyReadOnly !== existing.is_read_only)
    ) {
      throw new InvalidInputError(LEGACY_ACCESS_FIELDS_MESSAGE);
    }

    await this.accessLists.assertCategoryInChapter(chapterId, data.category_id);

    // Who can see and post (#3722). Moving a channel to another category
    // keeps its lists; `match_category_access` copies the category's.
    const access = await this.accessLists.forChannelUpdate(
      chapterId,
      existing,
      {
        who_can_see: whoCanSee,
        who_can_post: whoCanPost,
        match_category_access: matchCategoryAccess,
        category_id: data.category_id,
      },
    );

    // Setting the default goes last, through its own transaction that also
    // unsets the old one, so a save refused above or failing in the update
    // below never leaves the chapter without the default it had.
    const { is_default: isDefault, ...rest } = data;
    const fields = { ...rest, ...access };
    const plain =
      isDefault === false ? { ...fields, is_default: false } : fields;
    let updated =
      Object.keys(plain).length > 0
        ? await this.channelRepo.update(id, chapterId, plain)
        : existing;
    if (isDefault === true && !existing.is_default) {
      updated = (await this.channelRepo.setDefault(id, chapterId)) ?? updated;
    }
    // `who_can_see` is a push-audience authorization input (see
    // `ChannelCacheService`), not display data — evict unconditionally rather
    // than only when that field is present in `data`, so a future field this
    // service starts accepting here can't silently reintroduce the staleness
    // window by omission (#988).
    this.channelCache.invalidate(id);
    return updated;
  }

  /**
   * Turns Always formal on or off (#3787, `spec/behavior/chat/README.md`
   * § Always formal). Allowed for a `channels:manage` holder, which the
   * controller resolves, and for the channel's creator while they can still
   * read it (the route itself needs only chapter membership, so a creator
   * without the permission can reach it). A DM or group DM has no creator in
   * this sense and no officer, so it is refused there.
   */
  async setDisplayLock(
    id: string,
    chapterId: string,
    userId: string,
    hasManagePermission: boolean,
    locked: boolean,
  ): Promise<ChatChannel> {
    // A `channels:manage` holder edits any channel in the chapter, as
    // `updateChannel` does. A creator without it must still be able to read
    // the channel: one removed from their own PRIVATE channel, or who lost a
    // channel's who-can-see list, is refused like any other member, and
    // never gets the row back. Authorization runs before the DM check, so the
    // 400 tells nobody without the right whether an id is a DM.
    const existing = hasManagePermission
      ? await this.requireChannelInChapter(id, chapterId)
      : await this.channelAccess.assertChannelAccess(id, chapterId, userId);
    const isCreator =
      existing.created_by !== null && existing.created_by === userId;
    if (!hasManagePermission && !isCreator) {
      throw new NotAllowedError(
        "Only the channel's creator or a member with channels:manage can set Always formal",
      );
    }
    if (isDirectChannel(existing)) {
      throw new InvalidInputError(
        "A DM or group DM can't be set to Always formal",
      );
    }
    if (existing.display_locked === locked) return existing;
    const updated = await this.channelRepo.update(id, chapterId, {
      display_locked: locked,
    });
    this.channelCache.invalidate(id);
    return updated;
  }

  async deleteChannel(id: string, chapterId: string): Promise<void> {
    const existing = await this.requireChannelInChapter(id, chapterId);
    // The audit log (#3909) is the chapter's record of officer changes, and
    // the mirror has nowhere else to post. Refused like a rename; DMs and
    // group DMs belong to their members, so no officer deletes one (#3633).
    if (existing.is_audit_log) {
      throw new InvalidInputError("The audit log channel can't be deleted");
    }
    if (isDirectChannel(existing)) {
      throw new InvalidInputError("A DM or group DM can't be deleted");
    }
    // The delete cascades to the channel's scheduled messages, so their
    // uploads are read first and discarded once the rows are gone (#5017).
    const scheduled = await this.attachments.scheduledUploadsIn({
      chapterId,
      channelId: id,
    });
    await this.channelRepo.delete(id, chapterId);
    // A deleted channel's stale row must not outlive it in the push worker's
    // cache — see `updateChannel`'s note on `ChannelCacheService`.
    this.channelCache.invalidate(id);
    await this.attachments.discardCascadedUploads(scheduled, 'channel-deleted');
  }

  /**
   * `POST /v1/channels/:id/members` (#1302): add a chapter member to a PRIVATE
   * channel. Until this route the creator seed was the whole of PRIVATE
   * membership (#1008). The rules are in `spec/behavior/chat/README.md`
   * § Channels.
   *
   * Authorized by `channels:manage` at the controller, not by membership of
   * the channel, exactly like `updateChannel` and `deleteChannel`
   * ({@link requireChannelInChapter}): an officer can add members to a
   * private channel they cannot read, themselves included.
   *
   * `member_ids` is a bare `uuid[]` with no foreign key, so nothing at the
   * database stops a foreign id landing in it. The chapter check here is the
   * only one. `MemberService.remove` takes a departing member off every
   * PRIVATE channel, so a re-invite doesn't bring their old access back.
   * The check here is not atomic with the write: a member removed from the
   * chapter at the same moment as this add can still end up listed. That id
   * admits nobody while they are out of the chapter (`canAccessChannel`
   * requires chapter membership first), and it survives only if both writes
   * race each other.
   *
   * Idempotent: adding someone already listed succeeds and changes nothing.
   */
  async addPrivateChannelMember(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel> {
    await this.requirePrivateChannel(channelId, chapterId);

    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) {
      throw new InvalidInputError(
        'Only a member of this chapter can be added to one of its channels',
      );
    }

    const updated = await this.channelRepo.addPrivateChannelMember(
      channelId,
      chapterId,
      userId,
    );
    // Deleted between the check above and the RPC.
    if (!updated) throw new NotFoundError('Channel not found');
    // `member_ids` decides who is pushed this channel's messages
    // (`ChannelCacheService`), so the worker must not keep the old list.
    this.channelCache.invalidate(channelId);
    return updated;
  }

  /**
   * `DELETE /v1/channels/:id/members/:userId` (#1302): remove someone from a
   * PRIVATE channel. Authorized like {@link addPrivateChannelMember}.
   *
   * No chapter-membership check on the target, so an id that should never
   * have been listed, or whose member has left the chapter, can always be
   * cleaned out: it admits nobody, so removing it takes no reader away.
   * Idempotent for someone not listed, including on a NULL or empty list.
   *
   * **Removing the last current chapter member listed is refused (409).** A
   * PRIVATE channel nobody in the chapter can read drops out of every
   * access-filtered list, officers' included, which is #1008's defect by
   * another route. The RPC counts chapter members rather than array entries,
   * since an id whose member has left admits nobody, and holds the guard in
   * its `WHERE`, so two concurrent removals of the last two members cannot
   * both pass it. A caller who wants the channel gone deletes it.
   */
  async removePrivateChannelMember(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel> {
    await this.requirePrivateChannel(channelId, chapterId);

    const updated = await this.channelRepo.removePrivateChannelMember(
      channelId,
      chapterId,
      userId,
    );
    if (!updated) {
      // The RPC matches nothing either because the channel went away after
      // the check above, or because this removal would take away the last
      // current chapter member listed. Re-read to tell the two apart; a type
      // never changes.
      const stillThere = await this.channelRepo.findById(channelId, chapterId);
      if (!stillThere) throw new NotFoundError('Channel not found');
      throw new ConflictError(
        'A private channel must keep at least one member of the chapter. Delete the channel instead.',
      );
    }
    this.channelCache.invalidate(channelId);
    return updated;
  }

  /**
   * {@link requireChannelInChapter}, narrowed to PRIVATE. DM and Group DM
   * membership is fixed at creation apart from leaving, and PUBLIC and
   * ROLE_GATED channels never consult `member_ids`.
   */
  private async requirePrivateChannel(
    channelId: string,
    chapterId: string,
  ): Promise<ChatChannel> {
    const channel = await this.requireChannelInChapter(channelId, chapterId);
    if (channel.type !== 'PRIVATE') {
      throw new InvalidInputError(
        'Only a private channel has members that can be added or removed',
      );
    }
    return channel;
  }
}
