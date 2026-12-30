import { Inject, Injectable } from '@nestjs/common';
import {
  ARCHIVED_CHANNEL_REFUSAL,
  AUDIT_LOG_READ_ONLY_REFUSAL,
  auditLogAllowsChange,
  CHAT_MUTED_CODE,
  CHAT_MUTED_REFUSAL,
  CHAT_TIMED_OUT_CODE,
  CHAT_TIMED_OUT_REFUSAL,
  chatMuteApplies,
  chatTimeoutApplies,
  EVERYONE_MEMBER_LIST_HEADING,
  isChatTimeoutActive,
  type ChatMessageChange,
} from '@repo/validation';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  IChatChannelRepository,
  IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import type { IChatMuteRepository } from '#domain/repositories/chat-mute.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import type {
  ChatChannel,
  ChatChannelView,
  ChatMessage,
  OpenedChannel,
  SharedChannel,
  SharedChannelRow,
} from '#domain/entities/chat.entity';
import type { ChatMessageReportView } from '#domain/entities/chat-moderation.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  canAccessChannel,
  channelShows,
  EMPTY_ACCESS_HOLDER,
  listsNameGroups,
  messageBegan,
  sharedChannelRefusal,
  TIMEOUT_REFUSES,
} from '#domain/utils/channel-access';
import type {
  ChannelAccessOperation,
  ChannelOperation,
} from '#domain/utils/channel-access';
import { RbacService, type ChapterMemberAccess } from './rbac.service';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/**
 * The refusal for any write in the audit log (`#chapter-audit`, #3909):
 * `@repo/validation`'s sentence, which its member copy keys on.
 */
const AUDIT_LOG_READ_ONLY_MESSAGE = AUDIT_LOG_READ_ONLY_REFUSAL;

/**
 * What a message is authorized for (`ChannelAccessService.assertMessageAccess`):
 * a channel operation, or a named change to a message already there, which
 * authorizes as a `modify` and then meets the audit log's rule for that
 * change and that line ({@link auditLogAllowsChange}). A bare `modify` is not
 * accepted, so every change says which it is.
 */
export type MessageOperation =
  Exclude<ChannelOperation, 'modify'> | ChatMessageChange | 'react';

/**
 * Whether a check also takes a conversation between chapters
 * (`spec/behavior/chat/between-chapters.md`). Without it one answers 404, so
 * a route nobody taught about them refuses. What such a check answers says
 * which of its ids are the council's and which the caller's own chapter's
 * ({@link OpenedChannel}).
 */
export interface BetweenOption {
  between?: boolean;
}

/**
 * The coded 403 for a write a timeout refuses (#6006). The message is the
 * member-facing sentence; the clients key on the code and read until when
 * from `GET /v1/chat/timeout`.
 */
function chatTimedOutRefusal(): NotAllowedError {
  return new NotAllowedError({
    code: CHAT_TIMED_OUT_CODE,
    message: CHAT_TIMED_OUT_REFUSAL,
  });
}

/**
 * The coded 403 for a write a mute refuses (#6334). The clients key on the
 * code and name the channel from what they already show.
 */
function chatMutedRefusal(): NotAllowedError {
  return new NotAllowedError({
    code: CHAT_MUTED_CODE,
    message: CHAT_MUTED_REFUSAL,
  });
}

const MESSAGE_CHANGES: ReadonlySet<string> = new Set<ChatMessageChange>([
  'delete',
  'pin',
  'unpin',
  'flag',
  'unflag',
]);

function isMessageChange(
  operation: ChannelAccessOperation | MessageOperation,
): operation is ChatMessageChange {
  return MESSAGE_CHANGES.has(operation);
}

/** The channel operation a message operation authorizes as. */
function channelOperationOf(
  operation: ChannelAccessOperation | MessageOperation,
): ChannelAccessOperation {
  return isMessageChange(operation) ? 'modify' : operation;
}

/**
 * Refuse a change the audit log doesn't take on this line: a new pin or flag
 * on any line, or a delete of one of Frapp's entries. Taking a pin or flag
 * off, and deleting a line a member wrote there before the channel became
 * read-only, go on to the caller's own rule.
 */
function assertAuditLogTakes(
  channel: Pick<ChatChannel, 'is_audit_log'>,
  message: Pick<ChatMessage, 'kind' | 'sender_id'>,
  operation: MessageOperation,
): void {
  if (
    channel.is_audit_log &&
    isMessageChange(operation) &&
    !auditLogAllowsChange(operation, message)
  ) {
    throw new NotAllowedError(AUDIT_LOG_READ_ONLY_MESSAGE);
  }
}

/**
 * The projection `canAccessChannel` decides on. Spelled once so the single-read
 * path and the batch path cannot drift: adding a gating field to the predicate
 * and wiring it into only one call site would let the list admit a channel the
 * single read denies, which is precisely the asymmetry #1001 was.
 */
/** What {@link toPredicateChannel} reads off a channel row. */
export type ChannelAccessFields = Pick<
  ChatChannel,
  | 'id'
  | 'member_ids'
  | 'who_can_see'
  | 'who_can_post'
  | 'archived_at'
  | 'is_audit_log'
> & {
  /** Any stored type: the predicate refuses one that isn't a chapter's own. */
  type: string;
};

function toPredicateChannel(channel: Omit<ChannelAccessFields, 'id'>) {
  return {
    type: channel.type,
    member_ids: channel.member_ids,
    who_can_see: channel.who_can_see ?? null,
    who_can_post: channel.who_can_post ?? null,
    archived_at: channel.archived_at,
    is_audit_log: channel.is_audit_log ?? null,
  };
}

/**
 * Whether a chapter member reads a channel: the one composition every reader
 * list uses ({@link ChannelAccessService.listChannelMembers},
 * {@link ChannelAccessService.readersOf}, the push worker's audience, and
 * through `readersOf` the `@` mentions a channel offers and stores, #6783), so
 * they cannot drift. `member` is one entry of
 * `RbacService.getChapterMemberAccess`; a member it doesn't list reads nothing.
 */
export function canReadAs(
  channel: Pick<
    ChannelAccessFields,
    'type' | 'member_ids' | 'who_can_see' | 'who_can_post'
  >,
  member: Pick<ChapterMemberAccess, 'user_id' | 'channel_access'>,
): boolean {
  return canAccessChannel({
    channel,
    userId: member.user_id,
    isChapterMember: true,
    holder: member.channel_access,
    operation: 'read',
  });
}

/** One reader of a channel, from {@link ChannelAccessService.listChannelMembers}. */
export interface ChannelMemberEntry {
  user_id: string;
  /**
   * Where the member's highest-ranked role sits in the chapter's roles in
   * rank order (tier, then the role's order in its tier), 0 for the top;
   * lower ranks higher, `null` when they hold none.
   */
  role_rank: number | null;
  /** That role's id, the key the list groups readers under; `null` with `role_rank`. */
  role_id: string | null;
  /**
   * The group's heading: that role's name, or "Members" for the Everyone
   * role (#4191); `null` with `role_rank`. Kept for app builds that group
   * by role; current builds group by tier.
   */
  role_name: string | null;
  /**
   * The member's title: their highest-ranked office's name (`officeTitle`,
   * #7635), or `null` when they hold no office.
   */
  title: string | null;
  /** The highest tier any of their roles is in, the group the list files them under; `null` for none. */
  tier_id: string | null;
  /** That tier's name, the group's heading; `null` with `tier_id`. */
  tier_name: string | null;
  /** That tier's position (1 is the top tier); `null` with `tier_id`. */
  tier_rank: number | null;
}

/**
 * An officer's authority over **exactly one** reported message — the report row
 * as a capability (#2311, option 1; `spec/behavior/chat/README.md` § Report and
 * block).
 *
 * `channels:manage` does not reach a direct conversation: `canAccessChannel`
 * admits a DM only to the two members in `member_ids`, with no wildcard bypass,
 * because no officer may open a member's private thread. That left a reported
 * DM message irremovable. The owner's decision was the narrowest expansion that
 * closes it: an OPEN report in the officer's chapter lets a `channels:manage`
 * holder remove the one message it names — not its siblings, not the thread,
 * and nothing once the report is resolved.
 *
 * **Why a type rather than a boolean flag.** The grant is passed *through*
 * {@link ChannelAccessService.assertMessageAccess} rather than forking a second
 * authorization path beside it (the issue's own implementation note), and the
 * thing it carries is a message id, not a mode. A bare `bypass: true` would be
 * one argument away from opening every message in every DM; a grant can only
 * ever match the message its report names, and the check that it does lives in
 * the predicate, not at the call site.
 *
 * **Only constructible from an open report** ({@link fromOpenReport}). The
 * private constructor is a structural nudge, not a security boundary — TypeScript
 * privacy is erased at runtime — but it means every grant in this codebase is
 * built by the one function that checks status and `message_id`, from a row a
 * chapter-scoped read just returned.
 *
 * **What it deliberately cannot do:** authorize a `'post'` (an edit, an upload
 * URL) — {@link ChannelAccessService.assertMessageAccess} refuses one — or reach
 * a channel read at all: `assertChannelAccess`, `getMessages` and every list
 * surface take no grant, so "a report about a DM does not open the DM to
 * officers" stays true by construction. Today one method accepts it,
 * `ChatEditService.deleteReportedMessage`.
 */
export class ReportedMessageGrant {
  private constructor(
    readonly reportId: string,
    /** Null when no chapter owns the channel: two people at different ones. */
    readonly chapterId: string | null,
    readonly messageId: string,
    /** For Frapp's team, who are in none of the chapters. */
    readonly fromFrapp: boolean,
  ) {}

  /**
   * Mint the grant from a report the caller has just read **within their own
   * chapter**, and not about themselves
   * (`IChatMessageReportRepository.findById(id, chapterId, reviewerUserId)`).
   *
   * 409 rather than 404 for both refusals: the report exists and the caller may
   * see it (it is in their queue); what conflicts is its state. A resolved report
   * grants nothing — the capability is an *open* report — and a report whose
   * message was hard-deleted (`message_id` SET NULL, e.g. a channel delete) has
   * nothing left to remove. (A message that is only soft-deleted still mints a
   * grant: the removal is idempotent on it — `ChatReportService.removeReportedMessage`.)
   *
   * `tenant` is the chapter whose channel the message is in. That is the
   * report's own chapter, except on a report to Frapp, which has none: there it
   * is the council, or null between two people, and the grant is Frapp's.
   */
  static fromOpenReport(
    report: ChatMessageReportView,
    tenant: string | null,
  ): ReportedMessageGrant {
    if (report.status !== 'open') {
      throw new ConflictError('This report is no longer open');
    }
    if (!report.message_id) {
      throw new ConflictError('The reported message no longer exists');
    }
    const fromFrapp = report.to === 'frapp';
    return new ReportedMessageGrant(
      report.id,
      fromFrapp ? tenant : report.chapter_id,
      report.message_id,
      fromFrapp,
    );
  }
}

/**
 * The first half of the grant arm of `ChannelAccessService.assertMessageAccess`:
 * what a grant may be used for, decided from the grant and the arguments alone.
 *
 * - **`'read'` or `'delete'` only.** A report authorizes removing content,
 *   never authoring it or changing it any other way: an edit or an upload URL
 *   is a `'post'`, a pin or flag is the channel's business, and a grant
 *   carries none of them. The removal still meets the audit log's rule.
 * - **The grant names this message, in this chapter.** The report was read
 *   chapter-scoped and its `message_id` fresh, so a mismatch is a caller
 *   pointing a real grant at a sibling message, or at another chapter —
 *   refused as the same 403 the channel predicate would give.
 */
function assertGrantNames(
  grant: ReportedMessageGrant,
  messageId: string,
  chapterId: string | null,
  operation: MessageOperation,
): void {
  if (operation !== 'read' && operation !== 'delete') {
    throw new NotAllowedError('A report does not grant write access');
  }
  if (grant.chapterId !== chapterId || grant.messageId !== messageId) {
    throw new NotAllowedError('You do not have access to this channel');
  }
}

/**
 * Single source of truth for chat channel-level authorization. The chat hot
 * path (every chat service that reads, sends or changes a message, `ChatReactionService` for reactions
 * and card votes) and the poll surface (`PollService`) authorize through this
 * service so they cannot drift: every read / send / vote is
 * decided by the shared `canAccessChannel` predicate against the same
 * channel + membership + held-roles lookups.
 *
 * Channel-level visibility (PUBLIC / PRIVATE / ROLE_GATED / DM / GROUP_DM) is
 * decided by `canAccessChannel`, which the retired Edge Functions also reused.
 */
@Injectable()
export class ChannelAccessService {
  constructor(
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    private readonly rbac: RbacService,
    @Inject(CHAT_MUTE_REPOSITORY)
    private readonly muteRepo: IChatMuteRepository,
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly sharedRepo: ISharedConversationRepository,
  ) {}

  /**
   * Resolve a channel within the caller's chapter and assert the caller may
   * `read` or `post` to it. A channel in another chapter resolves to a 404
   * (the chapter scope holds); a channel the caller cannot see/post to
   * resolves to a 403. Returns the channel so callers can reuse it.
   *
   * With `between`, a conversation between chapters resolves too, for someone
   * who speaks for `chapterId` in it ({@link openShared}).
   */
  assertChannelAccess(
    channelId: string,
    chapterId: string,
    userId: string,
    access?: ChannelAccessOperation,
  ): Promise<ChatChannel>;
  assertChannelAccess(
    channelId: string,
    chapterId: string,
    userId: string,
    access: ChannelAccessOperation,
    options: BetweenOption,
  ): Promise<OpenedChannel>;
  assertChannelAccess(
    channelId: string,
    chapterId: string,
    userId: string,
    access: ChannelAccessOperation = 'read',
    options: BetweenOption = {},
  ): Promise<OpenedChannel> {
    return this.open(channelId, chapterId, userId, access, options);
  }

  private async open(
    channelId: string,
    chapterId: string,
    userId: string,
    asked: ChannelAccessOperation | MessageOperation,
    { between }: BetweenOption,
  ): Promise<OpenedChannel> {
    const channel = await this.channelRepo.findById(channelId, chapterId);
    if (!channel) {
      if (between) return this.openShared(channelId, chapterId, userId, asked);
      throw new NotFoundError('Channel not found');
    }
    const access = channelOperationOf(asked);
    const operation: ChannelOperation = access === 'react' ? 'read' : access;

    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    const isChapterMember = Boolean(member);

    // What the caller holds (roles, tiers, `*`, `members:view`):
    // every channel needs it, since `members:view` decides every read
    // (#5643). Reuses the member row already fetched above.
    const predicateChannel = toPredicateChannel(channel);
    const holder = isChapterMember
      ? await this.rbac.getChannelAccessHolder(
          chapterId,
          member,
          listsNameGroups(predicateChannel),
        )
      : EMPTY_ACCESS_HOLDER;

    const allowed = canAccessChannel({
      channel: predicateChannel,
      userId,
      isChapterMember,
      holder,
      operation,
    });

    if (!allowed) {
      // A reader refused a write in the audit log or an archived conversation
      // is told why (#5388). Anyone who can't read it gets the generic
      // answer, as for any other channel. The audit log comes first, as in
      // `canAccessChannel`.
      if (
        (channel.is_audit_log || channel.archived_at) &&
        operation !== 'read' &&
        canAccessChannel({
          channel: predicateChannel,
          userId,
          isChapterMember,
          holder,
          operation: 'read',
        })
      ) {
        throw new NotAllowedError(
          channel.is_audit_log
            ? AUDIT_LOG_READ_ONLY_MESSAGE
            : ARCHIVED_CHANNEL_REFUSAL,
        );
      }
      throw new NotAllowedError('You do not have access to this channel');
    }

    // A timeout (#6006) refuses what the channel would otherwise take: after
    // the predicate, so a member who can't see a channel still reads as
    // having no access to it. Off the member row read above, so the hot path
    // pays nothing for it.
    if (
      TIMEOUT_REFUSES.has(access) &&
      chatTimeoutApplies(channel) &&
      isChatTimeoutActive(member?.chat_timeout_until)
    ) {
      throw chatTimedOutRefusal();
    }

    // A mute (#6334) refuses the same writes, in this channel or in every
    // channel. One read, only on a write from a member in a channel a mute
    // can reach: reads, and every DM, pay nothing.
    // Never on a `*` holder: nobody may mute the President, so a mute left
    // from before they held it (a transfer of the presidency) can't hold.
    if (
      member &&
      !holder.wildcard &&
      TIMEOUT_REFUSES.has(access) &&
      chatMuteApplies(channel) &&
      (await this.muteRepo.findApplying(chapterId, channel.id, member.id))
    ) {
      throw chatMutedRefusal();
    }

    return channel;
  }

  /**
   * A conversation between chapters, for someone with a place in it who speaks
   * for `chapterId`. The place is the whole read rule and the database works
   * it out, so no permission opens one, `*` included, and anyone without a
   * place gets the 404 of a channel that isn't there. The chapter's timeouts
   * and mutes don't reach here: it isn't that chapter's channel.
   */
  private async openShared(
    channelId: string,
    chapterId: string,
    userId: string,
    operation: ChannelAccessOperation | MessageOperation,
  ): Promise<SharedChannel> {
    const [found] = await this.sharedRepo.findSeats(userId, chapterId, [
      channelId,
    ]);
    if (!found) throw new NotFoundError('Channel not found');
    const refusal = sharedChannelRefusal(
      found.channel,
      operation,
      found.stopped,
    );
    if (refusal) throw refusal;
    return found.channel;
  }

  /**
   * The channel when `userId` reads it in this chapter, by the same check as
   * {@link assertChannelAccess}: `null` where that answers 403 or 404. For a
   * caller that must not name a channel to someone who can't see it (chat
   * mutes, #6334; where a link was posted, #8555).
   */
  readable(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null> {
    return this.nullWithoutAccess(
      this.assertChannelAccess(channelId, chapterId, userId),
    );
  }

  private async nullWithoutAccess<T>(opening: Promise<T>): Promise<T | null> {
    try {
      return await opening;
    } catch (error) {
      if (error instanceof NotAllowedError || error instanceof NotFoundError) {
        return null;
      }
      throw error;
    }
  }

  /**
   * The channel when `userId` reads it, and otherwise a 404 saying `missing`:
   * a channel they can't read answers exactly as one that doesn't exist, so a
   * route can't be used to learn which channels there are. `missing` names
   * what was asked for, when that is something in the channel (a link).
   */
  async readableOrNotFound(
    channelId: string,
    chapterId: string,
    userId: string,
    missing = 'Channel not found',
  ): Promise<ChatChannel> {
    const channel = await this.readable(channelId, chapterId, userId);
    if (!channel) throw new NotFoundError(missing);
    return channel;
  }

  /** Whether `userId` reads the channel in this chapter ({@link readable}). */
  async canRead(
    channelId: string,
    chapterId: string,
    userId: string,
    options: BetweenOption = {},
  ): Promise<boolean> {
    const channel = await this.nullWithoutAccess(
      this.assertChannelAccess(channelId, chapterId, userId, 'read', options),
    );
    return channel !== null;
  }

  /**
   * Who can read a channel, for the member list beside it (#3536): the
   * caller must be able to read it themselves, and gets back every chapter
   * member the same {@link canAccessChannel} predicate admits, with the rank
   * of their highest role for sorting. Names, avatars, role colors and
   * presence are joined on the client from the roster and the presence socket
   * it already holds, so this read carries ids, ranks, titles and tiers only.
   *
   * Four reads for any channel type (`RbacService.getChapterMemberAccess`
   * with its tiers),
   * never one role lookup per member: a listed channel in a chapter of 150
   * would otherwise cost ~300 queries per open.
   *
   * Each member's holder is passed for every type and decides every one:
   * `members:view` admits a reader of any channel (#5643), and a who-can-see
   * list reads it again. Passing an empty holder would list nobody.
   */
  async listChannelMembers(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChannelMemberEntry[]> {
    const channel = await this.assertChannelAccess(
      channelId,
      chapterId,
      userId,
      'read',
    );
    return (await this.channelReaders(channel, chapterId, true)).map(
      (member) => ({
        user_id: member.user_id,
        role_rank: member.top_role_rank,
        role_id: member.top_role?.id ?? null,
        // Everyone (#4191) is offered by no list, so its holders read as the
        // rest of the chapter rather than as a role called Everyone.
        role_name: member.top_role
          ? member.top_role.everyone
            ? EVERYONE_MEMBER_LIST_HEADING
            : member.top_role.name
          : null,
        title: member.top_role?.title ?? null,
        tier_id: member.top_tier?.id ?? null,
        tier_name: member.top_tier?.name ?? null,
        tier_rank: member.top_tier?.position ?? null,
      }),
    );
  }

  /**
   * Every chapter member who can read `channel`, with what each holds: the
   * audience behind {@link listChannelMembers}, for callers that need the
   * channel's readers (`AskPostService`, #4713; `ChatPushWorkerService`, which
   * holds {@link ChatChannelPushRouting}). The caller authorizes the channel
   * first; this decides nothing about the caller. Each reader's
   * `channel_access` holds their groups when the channel's lists name one,
   * or always with `withGroups`, for a caller that checks other lists with
   * it (a file's, for how many readers can open it, #8187).
   */
  async channelReaders(
    channel: Pick<
      ChannelAccessFields,
      'type' | 'member_ids' | 'who_can_see' | 'who_can_post'
    >,
    chapterId: string,
    withTiers = false,
    withGroups = false,
  ): Promise<ChapterMemberAccess[]> {
    const readChannel = {
      type: channel.type,
      member_ids: channel.member_ids,
      who_can_see: channel.who_can_see ?? null,
      who_can_post: channel.who_can_post ?? null,
    };
    const access = await this.rbac.getChapterMemberAccess(
      chapterId,
      withGroups || listsNameGroups(readChannel),
      undefined,
      withTiers,
    );
    return access.filter((member) => canReadAs(readChannel, member));
  }

  /**
   * Who can read each of `channels`, by user id: {@link listChannelMembers}'
   * rule for many channels at once, from one chapter-wide resolve however
   * many there are (Activity's vote counts, #4792). The caller has already
   * established it may read these channels; nothing is checked for it here.
   * `roster` is the chapter's `members` rows (or a `chapter_id`, `user_id`,
   * `role_ids` projection of them) when the caller already reads them (#4908),
   * passed through to the resolve.
   */
  async readersOf(
    chapterId: string,
    channels: readonly ChannelAccessFields[],
    roster?: () => Promise<
      readonly Pick<Member, 'chapter_id' | 'user_id' | 'role_ids'>[]
    >,
  ): Promise<Map<string, Set<string>>> {
    if (channels.length === 0) return new Map();
    const predicates = channels.map((channel) => ({
      id: channel.id,
      predicate: toPredicateChannel(channel),
    }));
    const access = await this.rbac.getChapterMemberAccess(
      chapterId,
      predicates.some(({ predicate }) => listsNameGroups(predicate)),
      roster,
    );
    return new Map(
      predicates.map(({ id, predicate }) => [
        id,
        new Set(
          access
            .filter((member) => canReadAs(predicate, member))
            .map((member) => member.user_id),
        ),
      ]),
    );
  }

  /**
   * Authorize a caller for a **message** by resolving message → channel →
   * chapter, then delegating to {@link assertChannelAccess}. A message in a
   * channel the caller cannot see (or in another chapter) is rejected.
   *
   * `operation` defaults to `'read'`, which is right for actions that don't
   * write into the channel (react, remind). A card response (a vote, a
   * sign-up claim, a form's answers) passes `'answer'`, so an archived channel
   * and the audit log refuse it (#4695). Pass `'post'` for anything that
   * writes member-authored content into the channel — otherwise the post-side
   * gate (the who-can-post list) is bypassed by
   * editing an existing message instead of sending a new one. A change to the
   * message itself names which (`'delete'`, `'pin'`, `'unpin'`, `'flag'`,
   * `'unflag'`): it authorizes as a `modify`, then meets the audit log's rule
   * for that change on this line ({@link assertAuditLogTakes}).
   *
   * Lives here, beside `assertChannelAccess`, for the reason that method's own
   * docblock gives: more than one surface authorizes a message now (`ChatMarkService`
   * for pins, `ChatEditService` for edits and deletes, `ChatReactionService` for reactions and votes,
   * `ChatReminderService` for reminders), and two copies of a message-level
   * authorization helper is exactly the drift this service exists to prevent.
   *
   * `grant` is the one way past the channel predicate, and it is narrow by
   * construction — see {@link ReportedMessageGrant}. With a grant the
   * message → channel → chapter resolution and the chapter-membership check
   * still run (Frapp's team has no membership to check:
   * {@link assertGrantedMessageBetween}); what is replaced is only the
   * per-channel visibility rule, and
   * only for the single message the grant's report names. Only a grant can come
   * without a chapter, for a message in a channel that none owns.
   */
  assertMessageAccess(
    messageId: string,
    chapterId: string,
    userId: string,
    operation?: MessageOperation,
  ): Promise<ChatMessage>;
  assertMessageAccess(
    messageId: string,
    chapterId: string | null,
    userId: string,
    operation: MessageOperation,
    grant: ReportedMessageGrant,
  ): Promise<ChatMessage>;
  async assertMessageAccess(
    messageId: string,
    chapterId: string | null,
    userId: string,
    operation: MessageOperation = 'read',
    grant?: ReportedMessageGrant,
  ): Promise<ChatMessage> {
    // A grant is checked against what it names before anything is read, so
    // pointing one at another message cannot even learn whether that id exists.
    if (grant) {
      assertGrantNames(grant, messageId, chapterId, operation);
      const message = await this.messageRepo.findById(messageId);
      if (!message) throw new NotFoundError('Message not found');
      const channel = grant.fromFrapp
        ? await this.assertGrantedMessageBetween(message, chapterId)
        : await this.assertGrantedMessageInChapter(message, chapterId, userId);
      assertAuditLogTakes(channel, message, operation);
      return message;
    }
    if (chapterId === null) throw new NotFoundError('Message not found');
    const { message } = await this.messageAndChannel(
      messageId,
      chapterId,
      userId,
      operation,
    );
    return message;
  }

  /**
   * {@link assertMessageAccess} without a grant, answering the channel too.
   *
   * With `between` it also takes a message in a conversation between chapters
   * ({@link assertChannelAccess}). One from before the caller's place in it is
   * not found, and so is a new reply in a thread from before then
   * (`messageBegan`): its first message can't be shown to them.
   */
  async messageAndChannel(
    messageId: string,
    chapterId: string,
    userId: string,
    operation: MessageOperation = 'read',
    options: BetweenOption = {},
  ): Promise<{ message: ChatMessage; channel: OpenedChannel }> {
    const message = await this.messageRepo.findById(messageId);
    if (!message) throw new NotFoundError('Message not found');
    let channel: OpenedChannel;
    try {
      channel = await this.open(
        message.channel_id,
        chapterId,
        userId,
        operation,
        options,
      );
    } catch (error) {
      // A message whose channel is in another chapter surfaces as a
      // channel-level 404 — normalize it so callers cannot distinguish
      // "message missing" from "message in a chapter you can't see".
      if (error instanceof NotFoundError) {
        throw new NotFoundError('Message not found');
      }
      throw error;
    }
    if (channel.seat) {
      const root =
        channel.seat.since && message.thread_root_id
          ? await this.messageRepo.findById(message.thread_root_id)
          : null;
      if (!channelShows(channel, messageBegan(message, root))) {
        throw new NotFoundError('Message not found');
      }
    } else {
      assertAuditLogTakes(channel, message, operation);
    }
    return { message, channel };
  }

  /**
   * The second half of the grant arm of {@link assertMessageAccess} (the first
   * is {@link assertGrantNames}, run before the message is read).
   *
   * Everything the ordinary arm proves about *where* the message lives is still
   * proven here; only the per-channel visibility rule is replaced by the report:
   *
   * - **The message's channel resolves inside the chapter**, normalized to the
   *   same 404 the ordinary arm gives for a foreign channel.
   * - **The caller is a member of the chapter.** `ChapterGuard` already proved
   *   it on the request path; re-checking here keeps the predicate honest for
   *   any other caller, as `assertChannelAccess` does.
   *
   * Returns the channel, for the audit log's rule the caller applies next: a
   * report on one of Frapp's entries there can be filed and dismissed, but
   * can't take the entry out of the record (#3909).
   */
  private async assertGrantedMessageInChapter(
    message: ChatMessage,
    chapterId: string | null,
    userId: string,
  ): Promise<ChatChannel> {
    const channel =
      chapterId &&
      (await this.channelRepo.findById(message.channel_id, chapterId));
    if (!channel) throw new NotFoundError('Message not found');
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) {
      throw new NotAllowedError('You do not have access to this channel');
    }
    return channel;
  }

  /**
   * {@link assertGrantedMessageInChapter} for Frapp's team, who are members of
   * none of these chapters: `FrappTeamGuard` and the report are their whole
   * authority, so it reaches no channel but one between chapters.
   */
  private async assertGrantedMessageBetween(
    message: ChatMessage,
    tenant: string | null,
  ): Promise<SharedChannelRow> {
    const channel = await this.channelRepo.findSharedById(message.channel_id);
    if (!channel || channel.chapter_id !== tenant) {
      throw new NotFoundError('Message not found');
    }
    return channel;
  }

  /**
   * Reduce a set of channel ids to those the caller may `read`, decided by the
   * shared predicate. Mirrors the batch pattern used by search so a chapter-wide
   * list (e.g. `GET /v1/polls`) cannot become a side-channel that leaks the
   * content of private, DM, or role-gated channels the caller is not in.
   *
   * Loads membership, then the requested channel rows (not the chapter's
   * full channel list), and the caller's roles at most once each; the roles
   * are read for any candidate, since `members:view` decides every channel
   * (#5643). Membership resolves *before* the channel load so a caller from
   * outside the chapter never queries `chat_channels`.
   */
  async filterAccessibleChannelIds(
    chapterId: string,
    userId: string,
    channelIds: string[],
    options: { includeArchived?: boolean } = {},
  ): Promise<Set<string>> {
    const wanted = new Set(channelIds);
    if (wanted.size === 0) return new Set();

    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) return new Set();

    const channels = await this.channelRepo.findByIds(chapterId, [...wanted]);
    // Mirrors `filterAccessibleChannels`' archived exclusion (#348) — this is
    // the other batch predicate `getUnreadCounts` and the chapter-wide poll
    // list go through, and the two must not drift on what counts as active.
    //
    // `includeArchived` exists because "is this channel in my active list?" and
    // "may I read this channel?" are different questions, and #348 answers them
    // differently: an archived Group DM leaves the active list but stays
    // *readable* by whoever remains in `member_ids` (`canAccessChannel` denies
    // only the post). Every caller above wants the first question. A photo,
    // a link or a suggestion from chat wants the second — a member of a Group
    // DM that later archived has not lost the right to read it, and treating the
    // archive as a revocation would redact rows they can still open in the
    // timeline. Defaults to the active-list meaning so no existing caller
    // changes.
    const candidates = channels.filter(
      (channel) =>
        wanted.has(channel.id) &&
        (options.includeArchived || !channel.archived_at),
    );
    if (candidates.length === 0) return new Set();

    const accessible = await this.applyReadPredicate(
      chapterId,
      userId,
      member.role_ids,
      candidates,
    );
    return new Set(accessible.map((channel) => channel.id));
  }

  /**
   * The array-taking half of the same guarantee, for callers that have already
   * loaded the rows. `GET /v1/channels` *is* the chapter's channel list, so
   * resolving its ids back into rows through `filterAccessibleChannelIds` would
   * read `chat_channels` twice on every request.
   *
   * A channel row is not neutral metadata: `name`, `description`,
   * `who_can_see` and `member_ids` together describe who is talking to
   * whom, and a DM is server-named `dm-<userA>-<userB>`, so an unfiltered
   * chapter-wide list publishes the whole private and direct-message graph.
   * Filtering here is load-bearing, not defensive.
   *
   * Rows are re-scoped to `chapterId` before the predicate runs. The id-taking
   * sibling gets that from `findByIds(chapterId, ids)`, which is scoped to
   * `chapter_id`; here the rows come from the caller, and `applyReadPredicate`
   * asserts `isChapterMember: true` on the strength of a membership check against
   * `chapterId` alone — which proves the *caller* belongs to the chapter, not
   * the *channels*. Without this filter a caller passing rows from anywhere else
   * (a by-id resolver, a join over messages) would have every foreign `PUBLIC`
   * row returned as accessible.
   */
  async filterAccessibleChannels<Channel extends ChatChannel>(
    chapterId: string,
    userId: string,
    channels: Channel[],
  ): Promise<Channel[]> {
    // An archived GROUP_DM (#348 — membership dropped to <= 1 via leave)
    // drops out of the active list here — mirrored in `filterAccessibleChannelIds`
    // below, this method's sibling — rather than at `findByChapter`: a
    // direct-by-id fetch (re-leaving, or reading history) still resolves it.
    // Writing into an archived channel is separately denied for everyone by
    // `canAccessChannel` itself (the `archived_at` check on a write
    // operation), so this exclusion is about list membership, not authority.
    const inChapter = channels.filter(
      (channel) => channel.chapter_id === chapterId && !channel.archived_at,
    );
    if (inChapter.length === 0) return [];

    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) return [];

    return this.applyReadPredicate(
      chapterId,
      userId,
      member.role_ids,
      inChapter,
    );
  }

  /**
   * Annotate already-readable channels with `can_post`, decided by the same
   * `canAccessChannel` predicate the write path (`assertChannelAccess`)
   * enforces — so a client's composer state and the server's actual gate
   * cannot drift. #704: surfaces a caller not on the channel's who-can-post
   * list (#3722), an archived group DM and the audit log as one capability
   * flag.
   *
   * Callers must have already filtered to channels the caller may `read`
   * (`filterAccessibleChannels` / `assertChannelAccess`) — this only adds the
   * post-capability projection on top, it does not itself decide visibility.
   */
  async withPostCapability<Channel extends ChatChannel>(
    chapterId: string,
    userId: string,
    channels: Channel[],
  ): Promise<(Channel & ChatChannelView)[]> {
    if (channels.length === 0) return [];

    // One role read for the whole list, as `assertChannelAccess` makes.
    const holder = await this.holderFor(
      chapterId,
      userId,
      channels.some((channel) => listsNameGroups(toPredicateChannel(channel))),
    );

    return channels.map((channel) => ({
      ...channel,
      can_post: canAccessChannel({
        channel: toPredicateChannel(channel),
        userId,
        isChapterMember: true,
        holder,
        operation: 'post',
      }),
    }));
  }

  /**
   * Shared predicate loop for both batch entry points. The caller has already
   * proven chapter membership, so `isChapterMember` holds by construction;
   * the holder is one role read for every candidate.
   */
  private async applyReadPredicate<Channel extends ChatChannel>(
    chapterId: string,
    userId: string,
    roleIds: string[] | null | undefined,
    candidates: Channel[],
  ): Promise<Channel[]> {
    if (candidates.length === 0) return [];
    const holder = await this.rbac.getChannelAccessHolder(
      chapterId,
      { user_id: userId, role_ids: roleIds ?? [] },
      candidates.some((channel) =>
        listsNameGroups(toPredicateChannel(channel)),
      ),
    );

    return candidates.filter((channel) =>
      canAccessChannel({
        channel: toPredicateChannel(channel),
        userId,
        isChapterMember: true,
        holder,
        operation: 'read',
      }),
    );
  }

  /** The caller's holder, from their membership row in `chapterId`. */
  private async holderFor(
    chapterId: string,
    userId: string,
    withGroups: boolean,
  ) {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    return this.rbac.getChannelAccessHolder(chapterId, member, withGroups);
  }
}
