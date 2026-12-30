import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { CoalescingRunner, laterDate } from './coalescing-runner';
import * as Sentry from '@sentry/nestjs';
import type {
  RealtimeChannel,
  RealtimePostgresInsertPayload,
} from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../infrastructure/supabase/supabase.provider';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  NotificationService,
  type NotifyMembersOptions,
  type NotifyPayload,
  type NotifyRecipientOverride,
} from '../services/notification.service';
import { ProfilePhotoUrlService } from '../services/profile-photo-url.service';
import type { PushCommunication } from '#domain/adapters/notification.interface';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import type {
  ChatNotificationPreferenceRow,
  IChatNotificationPreferenceRepository,
} from '#domain/repositories/chat-notification-preference.repository.interface';
import { CHAT_PUSH_DISPATCH_REPOSITORY } from '#domain/repositories/chat-push-dispatch.repository.interface';
import type { IChatPushDispatchRepository } from '#domain/repositories/chat-push-dispatch.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  ChatMessage,
  ChatThreadFollowRowState,
} from '#domain/entities/chat.entity';
import {
  CHAT_THREAD_REPOSITORY,
  type IChatThreadRepository,
} from '#domain/repositories/chat-thread.repository.interface';
import type {
  IChatChannelRepository,
  IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { decidePush } from '../services/push-rules';
import { TaskMentionService } from '../services/task-mention.service';
import { readShownNicknames } from '../services/shown-nicknames';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  chatPushPreview,
  ownMentionOrigins,
  chatPushThreadId,
  type ChatPushForwardedCopy,
} from '../services/chat-push-preview';
import {
  isAnnouncementChannel,
  isBetweenChapters,
  isDirectChannel,
  isGroupConversation,
  isOneToOne,
  hasTaskMention,
  SYSTEM_SENDER_ID,
  isUnnamedGroupDmName,
} from '@repo/validation';
import {
  betweenNotice,
  nameInSentence,
  nameWithChapter,
  readTenantNames,
  sharedMessageReaders,
} from '../services/between-chapters-notice';
import { ChannelAccessService } from '../services/channel-access.service';
import type { ChapterMemberAccess } from '../services/rbac.service';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';
import { ChatBlockService } from '../services/chat-block.service';
import { ChatEventNamesService } from '../services/chat-event-names.service';
import { ChannelCacheService } from '../services/channel-cache.service';
import type { CachedChannelRow } from '../services/channel-cache.service';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportSwallowed } from '../../infrastructure/observability/report-swallowed';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  backgroundTimer,
  releaseChannel,
  WORKER_SUBSCRIPTION_DOWN_AFTER_MS,
  WorkerSubscription,
} from './worker-subscription';

interface ChatMessageRow {
  id: string;
  channel_id: string;
  /** Null for a message with no Frapp user behind it (an imported archive row). */
  sender_id: string | null;
  /** The chapter the sender spoke for, on a message between chapters. */
  from_chapter_id?: string | null;
  content: string | null;
  kind: string;
  /** A card's own fields; an event's says which event it is. */
  payload?: Record<string, unknown> | null;
  /**
   * `users.id[]` resolved server-side at send time (C1 of #937).
   *
   * Nullable defensively, not because the DB can produce null: the column is
   * `not null default '{}'`, so the migration backfilled every pre-existing
   * row. This shape only guards a payload arriving from somewhere that does
   * not set it.
   */
  mentions: string[] | null;
  /**
   * Carries `attachment_count` on a message with files (`ChatSendService.sendMessage`),
   * which is how a file-only message, whose `content` is empty, is told apart.
   */
  metadata?: Record<string, unknown> | null;
  /** The parent when this row is a thread reply (#3785); pushes only its followers. */
  thread_root_id?: string | null;
  /**
   * The forwarded copy when this row is a forward (#4864): a forward with no
   * comment previews it, withheld from a recipient who blocked its author.
   */
  forwarded_from?: (ChatPushForwardedCopy & { sender_id?: unknown }) | null;
  created_at: string;
}

/** Alias kept local so the rest of this file reads in its own domain terms. */
type ChannelRow = CachedChannelRow;

/** Someone who may read the message, and what their push is decided by. */
interface PushReader {
  user_id: string;
  /**
   * The chapter they read it for. Their level, their notification row and the
   * chapter a tap opens go by it, and it isn't the channel's own on one
   * between chapters.
   */
  chapter_id: string;
  /** Their roles, in a chapter's own channel only. */
  access?: ChapterMemberAccess;
}

/** What one message's fan-out did, for its span. */
interface FanOutOutcome {
  /** Members left after the read and block filters. */
  recipients: number;
  /** `notifyUser` calls that resolved. */
  sent: number;
}

/**
 * How long a dispatch claim is kept. It only has to outlive Realtime's delivery
 * of the same INSERT to every other instance, which is seconds; a day leaves
 * room for an instance whose socket reconnected late.
 */
export const CHAT_PUSH_CLAIM_RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * How far back the catch-up reads on each `SUBSCRIBED` (#6123). It covers a
 * cold start (the message whose insert woke the API was written before this
 * process could subscribe) and a subscription that dropped and rejoined. A
 * message older than this is left unpushed: a push that late is noise, and the
 * member sees the message, unread, when they open the app. Well inside
 * {@link CHAT_PUSH_CLAIM_RETENTION_MS}, so a message claimed and fanned out
 * already still has its claim when the catch-up reads it.
 */
export const CHAT_PUSH_CATCH_UP_WINDOW_MS = 15 * 60 * 1000;

/** The most messages one catch-up read returns, oldest first. */
export const CHAT_PUSH_CATCH_UP_LIMIT = 200;

/**
 * The most reads one catch-up makes. Each pushed message is claimed, so the
 * next read starts after it; this bounds a backlog of
 * {@link CHAT_PUSH_CATCH_UP_LIMIT} times this, and a page whose claims all
 * failed (left unclaimed, so read again) from looping.
 */
export const CHAT_PUSH_CATCH_UP_MAX_PAGES = 10;

/**
 * How long a catch-up lets the presence channels it just opened sync before it
 * fans out. A cold start has none open, and an unsynced roster reads empty,
 * which would push every member already looking at the conversation.
 */
const CHAT_PUSH_CATCH_UP_PRESENCE_SYNC_MS = 1_500;

/**
 * A stored message in the shape Realtime delivers it, for the catch-up
 * (#6123). The table's `kind` is never null; the entity only types it loosely.
 */
function catchUpRow(message: ChatMessage): ChatMessageRow {
  return {
    id: message.id,
    channel_id: message.channel_id,
    sender_id: message.sender_id,
    from_chapter_id: message.from_chapter_id ?? null,
    content: message.content,
    kind: message.kind ?? 'text',
    payload: message.payload ?? null,
    mentions: message.mentions ?? null,
    metadata: message.metadata,
    thread_root_id: message.thread_root_id ?? null,
    forwarded_from: message.forwarded_from ?? null,
    created_at: message.created_at,
  };
}

/**
 * The kind of conversation a chat notification came from, as `data.chatKind`
 * carries it to the in-app list (#4346): a 1:1 DM, a group DM, an
 * announcement, or any other channel. The announcement test is the push's own
 * (`isAnnouncementPush`), so the badge and the URGENT priority can't disagree.
 */
type ChatNotificationKind = 'dm' | 'group' | 'announcement' | 'channel';

function chatNotificationKind(
  channel: Pick<CachedChannelRow, 'type'>,
  isAnnouncement: boolean,
): ChatNotificationKind {
  if (isOneToOne(channel)) return 'dm';
  if (isGroupConversation(channel)) return 'group';
  return isAnnouncement ? 'announcement' : 'channel';
}

/**
 * `{ channelName }` when the channel has a name a member would recognize, else
 * nothing. A 1:1's `name` is `dm-<uuid>-<uuid>` and an unnamed group DM's is
 * `group-dm-<timestamp>`, both internal, so neither ever reaches a member.
 */
function readableChannelName(
  channel: Pick<CachedChannelRow, 'type' | 'name'>,
): { channelName?: string } {
  if (isOneToOne(channel)) return {};
  if (isGroupConversation(channel) && isUnnamedGroupDmName(channel.name)) {
    return {};
  }
  return channel.name ? { channelName: channel.name } : {};
}

/** Who a chat push is from, as the worker resolved them. */
interface PushSender {
  name: string;
  /** The chapter they spoke for, when the message is between chapters. */
  chapter?: string;
  /** A signed URL to their profile photo, or `null` when they have none. */
  imageUrl: string | null;
}

/**
 * The name a push gives the conversation it belongs to, or `null` for one it
 * names by the sender alone: `#<name>` for a channel, announcements included,
 * a group DM's own name, and nothing for a DM or an unnamed group DM. One
 * between chapters adds its council, `#presidents, Greek Council`, because
 * each council has channels of the same names. One home for the title's
 * channel half and the conversation the phone draws (#6024), so the two can't
 * name it differently.
 */
function conversationName(
  channel: Pick<CachedChannelRow, 'type' | 'name'>,
  council?: string,
): string | null {
  if (isDirectChannel(channel)) {
    return readableChannelName(channel).channelName ?? null;
  }
  return nameWithChapter(`#${channel.name}`, council);
}

/**
 * Who a chat push is from and what conversation it belongs to, for the phone
 * to draw it as a message from that person (#6024, `PushPayload.communication`).
 * A conversation with a name ({@link conversationName}) is a group; one
 * without, a DM or an unnamed group DM, is drawn like a DM from the sender, as
 * its title already reads.
 */
function pushCommunication(
  groupName: string | null,
  senderId: string,
  sender: PushSender,
): PushCommunication {
  return {
    senderId,
    senderName: nameWithChapter(sender.name, sender.chapter),
    ...(sender.imageUrl ? { senderImageUrl: sender.imageUrl } : {}),
    ...(groupName ? { groupName } : {}),
  };
}

/**
 * Most presence channels one process keeps open (#2507).
 *
 * Every Realtime channel a process opens rides its one Supabase client, and
 * Supabase refuses a join past 100 channels per client. One was a
 * worker's own subscription (`chat-push-worker:messages` here; the audit
 * mirror's `chat-bridge-worker:audit-log` was the other until the Logs page
 * replaced `#chapter-audit`, 2026-11-21). The rest were one presence channel per chat
 * channel ever messaged, opened for the life of the process, so somewhere near
 * 98 active chat channels (roughly 8 to 12 chapters) every further join was
 * refused. `subscribe()` had no status callback, so nothing said so, and people
 * reading those channels were pushed their own conversation. 80 leaves room for
 * both worker channels and a third without re-deriving this number.
 *
 * The third is `ChapterPresenceReader` (`@here`, 2026-11-12), which holds up
 * to `MAX_CONCURRENT_CHAPTER_READS` (8) channels on the same client for a
 * moment each: 80 + 2 + 8 stays under the 100.
 */
export const MAX_PRESENCE_CHANNELS = 80;

/**
 * Longest gap between a message's `created_at` and this worker seeing it that
 * the fan-out span still measures from `created_at`. Beyond it (a redelivery
 * after a long reconnect, or a clock far off) the span starts on arrival
 * instead, so one stale row can't stretch the p99 `traceFanOut` measures.
 */
const FANOUT_START_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Sentry reports for a presence join still failing after its grace period, at
 * most one per window.
 */
const PRESENCE_REPORT_INTERVAL_MS = 10 * 60 * 1000;

/**
 * How long a presence channel may stay unjoined after a `CHANNEL_ERROR` or
 * `TIMED_OUT` before Sentry hears of it (#3473). It is the message
 * subscription's outage threshold, for the same reason: a routine socket blip
 * rejoins within seconds, so a channel still unjoined after this is a refusal
 * or an outage.
 */
export const PRESENCE_JOIN_GRACE_MS = WORKER_SUBSCRIPTION_DOWN_AFTER_MS;

/**
 * Where a fan-out span starts: the message's insert, unless that is unreadable,
 * in the future (a clock ahead of this one) or older than
 * {@link FANOUT_START_MAX_AGE_MS}, in which case it starts now.
 */
export function fanOutStartTime(createdAt: string, now: number): Date {
  const inserted = Date.parse(createdAt);
  const age = now - inserted;
  return age >= 0 && age <= FANOUT_START_MAX_AGE_MS
    ? new Date(inserted)
    : new Date(now);
}

/**
 * Push worker.
 *
 * Subscribes to Postgres Changes on `chat_messages` INSERT via service role.
 * Per message: resolves the channel (cached), loads recipients, narrows them to
 * those who may read the channel AND have not blocked the sender, asks the
 * Realtime Presence map who's currently in the channel, evaluates the push rule
 * chain per recipient, and fans out through `NotificationService.notifyMembers`.
 *
 * **Both audience filters are disclosure boundaries, and they answer different
 * questions.** `loadReaders` asks "may this member read this
 * channel"; `ChatBlockService.filterOutBlockersIn` asks "has this member blocked
 * the sender". The second is not implied by the first — a blocker and a blocked
 * member are usually in the same channels — and it is applied at the audience
 * level rather than by blanking the preview, so no push is sent and no
 * notification row is persisted.
 *
 * **One instance per message (#2846).** Realtime delivers every INSERT to every
 * API process, so each message is claimed in `chat_push_dispatches` before
 * anything is read, and only the instance whose insert wins fans it out. Two
 * instances (a scaled service, or a deploy's overlap) no longer send every
 * push, and persist every notification row, twice.
 *
 * **Every message pushes with its own text (2026-12-06).** A quick burst from
 * one sender used to collapse at its third message into "3 new messages" and
 * push nothing for the rest of that minute, so members had to open the app to
 * read it. Now each message pushes on its own, the way a messenger does. An
 * iPhone stacks them by conversation (`threadId`); Android's own receiver
 * (`apps/mobile/modules/chat-push`) stacks them by channel from 0.18.0
 * (#7079). A member who finds a channel noisy turns it down to mentions or
 * mutes it.
 *
 * Sandbox note: the realtime subscription is opened on
 * `OnApplicationBootstrap`. Unit tests invoke `handleMessage` directly with
 * synthetic rows so the rule chain is exercised without Realtime.
 */
@Injectable()
export class ChatPushWorkerService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ChatPushWorkerService.name);
  /** The `chat_messages` INSERT subscription, opened at bootstrap. */
  private messages: WorkerSubscription | null = null;
  /**
   * Open presence channels by chat channel id, least recently used first:
   * `ensurePresenceChannel` re-inserts on every use, so eviction takes the
   * front.
   */
  private readonly presenceChannels = new Map<string, RealtimeChannel>();
  /**
   * Chat channel ids whose presence topic is still being freed. Until the
   * teardown lands, `supabase.channel()` would hand back the leaving instance
   * (`realtime-resilience` rule 1), so the topic isn't reopened meanwhile.
   */
  private readonly releasingPresence = new Set<string>();
  private lastPresenceReportAt = Number.NEGATIVE_INFINITY;
  /**
   * Presence channels whose join failed and hasn't landed since, each with its
   * grace timer and latest failing status ({@link PRESENCE_JOIN_GRACE_MS}).
   */
  private readonly unjoinedPresence = new Map<
    RealtimeChannel,
    { timer: ReturnType<typeof setTimeout>; status: string }
  >();
  /** One catch-up at a time; another `SUBSCRIBED` meanwhile only asks for a rerun. */
  private readonly catchUps = new CoalescingRunner<Date>({ merge: laterDate });
  private catchUpPresenceSyncMs = CHAT_PUSH_CATCH_UP_PRESENCE_SYNC_MS;

  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
    private readonly notificationService: NotificationService,
    @Inject(CHAT_NOTIFICATION_PREFERENCE_REPOSITORY)
    private readonly prefRepo: IChatNotificationPreferenceRepository,
    @Inject(CHAT_PUSH_DISPATCH_REPOSITORY)
    private readonly dispatches: IChatPushDispatchRepository,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channels: IChatChannelRepository,
    private readonly channelAccess: ChannelAccessService,
    /**
     * Channel rows, cached to keep a hot channel from re-querying per message.
     * Shared with `ChatChannelService` (see `ChannelCacheModule`), which evicts an
     * entry when its `updateChannel` write can change `member_ids` or
     * `who_can_see` — both are push-audience authorization inputs, not
     * display data, so a stale entry lets the worker decide from a permission
     * list or membership list that no longer applies. `ChannelCacheService`'s
     * TTL is a backstop for entries nothing invalidates, not the primary
     * correctness mechanism.
     */
    private readonly channelCache: ChannelCacheService,
    /**
     * Per-chapter blocks (#2257). The audience is narrowed by this as well as
     * by `ChannelAccessService.channelReaders` (`canReadAs`): "can read the
     * channel" and "has not blocked the sender" are different questions, and
     * only the first one was being asked.
     */
    private readonly chatBlocks: ChatBlockService,
    /** Names a mentioned event to the recipients who may see it (#8816). */
    private readonly eventNames: ChatEventNamesService,
    /** The sender's display name, which every chat push now carries (#2771). */
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
    /** The sender's photo, which a chat push carries for the phone to draw (#6024). */
    private readonly profilePhotos: ProfilePhotoUrlService,
    /** Who follows or muted a thread, for a thread reply's audience (#3785). */
    @Inject(CHAT_THREAD_REPOSITORY)
    private readonly threads: IChatThreadRepository,
    /** Task reminders a message carries (#6485), sent before its chat push. */
    private readonly taskMentions: TaskMentionService,
    /** The chapter's module toggles, for a message that mentions a task. */
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapters: IChapterRepository,
    /** The sender's nickname in the channel's chapter (#8231), which a push shows in place of the real name. */
    @Inject(MEMBER_REPOSITORY)
    private readonly members: IMemberRepository,
    /** Who reads a conversation between chapters, each for which chapter. */
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    /** When a reply's thread began, which decides who of them may read it. */
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
  ) {}

  onApplicationBootstrap(): void {
    // Survives the server closing the channel (#3365): see `WorkerSubscription`.
    this.messages = new WorkerSubscription(this.supabase, {
      topic: 'chat-push-worker:messages',
      worker: 'chat-push',
      impact: 'chat pushes',
      logger: this.logger,
      bind: (channel) =>
        channel.on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
          },
          (payload: RealtimePostgresInsertPayload<ChatMessageRow>) => {
            void this.handleMessage(payload.new);
          },
        ),
      // Realtime never delivers an insert made while no subscription was
      // open: before this process booted (the message that woke it, #6123),
      // or while the subscription was down (#5938). Read those back.
      onSubscribed: () => {
        void this.catchUp(new Date());
      },
    });
    this.messages.start();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.messages?.stop();
    this.messages = null;
    for (const { timer } of this.unjoinedPresence.values()) clearTimeout(timer);
    this.unjoinedPresence.clear();
    // Let go of every presence channel before removing any, so each leave's
    // `CLOSED` echo reads as this worker's own (see `onPresenceStatus`), not a
    // server close to log and release a second time.
    const presence = [...this.presenceChannels.values()];
    this.presenceChannels.clear();
    for (const ch of presence) {
      try {
        await this.supabase.removeChannel(ch);
      } catch (err) {
        logThrowable(
          this.logger,
          'warn',
          'chat-push: error removing presence channel',
          err,
        );
      }
    }
  }

  /**
   * Drop dispatch claims older than {@link CHAT_PUSH_CLAIM_RETENTION_MS}.
   *
   * Hourly, on every instance: a delete is idempotent, so the instance that
   * runs second finds nothing. Caught here so a failed purge costs one tick
   * and reports to Sentry under its own site; `@ReportedCron` catches
   * anything that escapes (#3498).
   */
  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleDispatchClaimPurge(): Promise<void> {
    await this.purgeDispatchClaims(new Date());
  }

  /** The purge with an injectable clock. Exposed for unit tests. */
  async purgeDispatchClaims(now: Date): Promise<void> {
    try {
      const purged = await this.dispatches.purgeBefore(
        new Date(now.getTime() - CHAT_PUSH_CLAIM_RETENTION_MS),
      );
      if (purged > 0) {
        this.logger.log(`chat-push: purged ${purged} expired dispatch claims`);
      }
    } catch (err) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-push-dispatch-claim-purge',
        message: 'chat-push: dispatch claim purge failed; retrying next hour',
        error: err,
      });
    }
  }

  /**
   * Push the recent messages nothing has claimed (#6123).
   *
   * Runs on every `SUBSCRIBED`. Each message goes through
   * {@link handleMessage}, so its claim is what keeps a message Realtime also
   * delivered, or another instance already sent, from being pushed twice.
   * Oldest first, one at a time, so a backlog fans out in the order it was
   * written. A `SUBSCRIBED` while one runs asks for one more run after it,
   * rather than a second read racing the first. A failed read is reported and
   * costs this catch-up only; the subscription carries on. Exposed, with an
   * injectable clock, for unit tests.
   */
  async catchUp(now: Date): Promise<void> {
    await this.catchUps.run(now, (at) => this.catchUpOnce(at));
  }

  private async catchUpOnce(now: Date): Promise<void> {
    const since = new Date(now.getTime() - CHAT_PUSH_CATCH_UP_WINDOW_MS);
    const seen = new Set<string>();
    let pushed = 0;
    for (let page = 0; page < CHAT_PUSH_CATCH_UP_MAX_PAGES; page++) {
      let missed: ChatMessage[];
      try {
        missed = await this.dispatches.unclaimedSince(
          since,
          CHAT_PUSH_CATCH_UP_LIMIT,
        );
      } catch (err) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'chat-push-catch-up-read',
          message:
            'chat-push: catch-up read failed; messages sent while the subscription was down are not pushed',
          error: err,
        });
        return;
      }
      // Rows a claim left unclaimed (a failed insert) come back on the next
      // read; only new ones count, so such a page ends the catch-up.
      const fresh = missed.filter((message) => !seen.has(message.id));
      if (fresh.length === 0) break;
      for (const message of fresh) seen.add(message.id);
      if (page === 0) {
        this.logger.log(
          `chat-push: catching up on unclaimed messages from the last ${CHAT_PUSH_CATCH_UP_WINDOW_MS / 60_000} minutes`,
        );
      }
      await this.letPresenceSync(fresh);
      for (const message of fresh) {
        await this.handleMessage(catchUpRow(message), { caughtUp: true });
      }
      pushed += fresh.length;
      if (missed.length < CHAT_PUSH_CATCH_UP_LIMIT) break;
    }
    if (pushed > 0) {
      this.logger.log(`chat-push: caught up on ${pushed} message(s)`);
    }
  }

  /**
   * Open the presence channel of every conversation in `messages`, and when
   * any had to be opened, wait {@link CHAT_PUSH_CATCH_UP_PRESENCE_SYNC_MS} for
   * them to sync. Without it every caught-up message on a cold start reads an
   * empty roster and pushes members who are looking at the conversation.
   */
  private async letPresenceSync(messages: ChatMessage[]): Promise<void> {
    let opened = false;
    for (const channelId of new Set(messages.map((m) => m.channel_id))) {
      if (!this.presenceChannels.has(channelId)) opened = true;
      this.ensurePresenceChannel(channelId);
    }
    if (!opened || this.catchUpPresenceSyncMs <= 0) return;
    await new Promise<void>((resolve) =>
      backgroundTimer(resolve, this.catchUpPresenceSyncMs),
    );
  }

  /**
   * Process a single inserted message. Exposed for unit tests.
   */
  async handleMessage(
    row: ChatMessageRow,
    { caughtUp = false }: { caughtUp?: boolean } = {},
  ): Promise<void> {
    if (!row?.id || !row.channel_id) return;

    // An imported archive message never notifies anyone. Importing a chapter's
    // #announcements history must not page the whole roster once per historical
    // message.
    //
    // This exit is deliberately EARLIER than the `system_audit` one, which lives
    // downstream in `decidePush` (push-rules.ts). The difference is volume:
    // `system_audit` is one row per admin action, so paying for a channel
    // resolve, a full chapter roster load and a per-recipient preference lookup
    // before deciding costs nothing. An import is thousands of rows arriving as
    // fast as Postgres can write them, through a Realtime handler with no
    // backpressure — deciding downstream would mean thousands of roster loads.
    //
    // `decidePush` still refuses this kind too (belt and braces, and it is what
    // a reader auditing the rules will find), but nothing should ever reach it.
    if (row.kind === 'imported') return;

    // A Frapp Intelligence answer its asker posted to the channel (#4713) notifies
    // nobody: no push and no notification row. Nothing downstream is needed
    // to decide that, so it leaves here, before the roster is loaded.
    if (row.kind === 'ask_answer') return;

    try {
      // Join the channel's presence before the claim, on every instance.
      // Presence is what suppresses a push to someone already reading the
      // channel, and a subscription only knows the roster once it has synced.
      // Opened only by the instance that wins, each instance's first win in a
      // channel would read an empty roster and push people who are looking at
      // it; opened here, every instance is warm from the channel's first
      // message, as it was when every instance sent everything.
      this.ensurePresenceChannel(row.channel_id);

      // Claimed before any read, so the instance that loses spends one insert
      // on the message rather than a roster load. Only `claimed` sends:
      // `taken` is another instance's, `gone` was deleted before its push, and
      // `failed` is logged in the repository and skipped rather than risked.
      const claim = await this.dispatches.claim(row.id);
      if (claim !== 'claimed') return;

      await this.traceFanOut(row, caughtUp, () => this.fanOut(row));
    } catch (err) {
      // Past the claim this drops the message's remaining pushes: the claim
      // stops every other instance from sending them.
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'chat-push-fan-out-failed',
        message: `chat-push: unexpected error for message ${row.id}`,
        error: err,
      });
    }
  }

  /**
   * One claimed message's fan-out as its own Sentry transaction (#2507).
   *
   * The worker shares the API's process until p99 fan-out stays above one
   * second, or it takes over 40% of the instance's CPU; then it moves to a
   * service of its own (`frapp-internal/services/chat-push-worker.mdx`). This
   * span is how the first of those is measured. It runs from the row's
   * `created_at`, the insert, to `notifyMembers` returning, so it includes
   * Realtime's delivery lag and the claim as well as the work here.
   * `startNewTrace` gives each message its own trace:
   * this runs in the Realtime socket's callback, outside any request, and would
   * otherwise inherit whichever trace was current when the socket was opened.
   *
   * The attributes are counts only, and each is on the scrubber's span
   * allowlist (`@repo/observability`), which drops any key it doesn't name.
   * `chat.push.presence_channels` is the open presence-channel gauge, sampled
   * with every traced fan-out rather than sent through `Sentry.metrics`, whose
   * pipeline no allowlist scrubber here covers.
   */
  private traceFanOut(
    row: ChatMessageRow,
    caughtUp: boolean,
    fanOut: () => Promise<FanOutOutcome>,
  ): Promise<void> {
    return Sentry.startNewTrace(() =>
      Sentry.startSpan(
        {
          name: 'chat.push.fanout',
          op: 'chat.push',
          forceTransaction: true,
          // A caught-up message (#6123) starts now: its wait was the API
          // asleep or the subscription down, not fan-out work, and counting
          // it would push the p99 past the one-second limit for no load.
          startTime: caughtUp
            ? new Date()
            : fanOutStartTime(row.created_at, Date.now()),
          attributes: {
            'chat.push.presence_channels': this.presenceChannels.size,
          },
        },
        async (span) => {
          const outcome = await fanOut();
          span.setAttributes({
            'chat.push.recipients': outcome.recipients,
            'chat.push.sent': outcome.sent,
          });
        },
      ),
    );
  }

  /**
   * Everything after the claim: resolve the audience, decide per recipient,
   * send. Returns how many were in the audience and how many were pushed.
   */
  private async fanOut(row: ChatMessageRow): Promise<FanOutOutcome> {
    const outcome = { recipients: 0, sent: 0 };
    const channel = await this.resolveChannel(row.channel_id);
    if (!channel) return outcome;

    const threadRootId = row.thread_root_id ?? null;
    // The chapter whose own channel this is; null between chapters, where each
    // reader reads for a chapter of their own.
    const home = isBetweenChapters(channel) ? null : channel.chapter_id;

    // Stage 1: run independent reads concurrently after the channel resolves.
    // - `remindAbout`: a task the message mentions reminds its assignee first
    //   (#6485). Whoever it reminds gets that push in place of this message's
    //   chat push (Winston, 2026-12-01: one push, not two), so it runs here,
    //   before the audience is pushed, rather than in the send, where it would
    //   race this. A task belongs to one chapter, so between chapters none does.
    // - `loadReaders`: everyone who may read the message; fails closed on error.
    // - `threads.findFollowStates`: thread replies push followers only (#3785);
    //   fails closed by throwing so an unreadable follow table never widens a
    //   reply to the whole channel.
    const [reminded, readers, followStates] = await Promise.all([
      home ? this.remindAbout(row, home) : new Set<string>(),
      this.loadReaders(channel, row),
      threadRootId
        ? this.threads.findFollowStates(threadRootId)
        : Promise.resolve(null),
    ]);

    // Only people who may actually READ this channel.
    //
    // This is a disclosure boundary, not an optimisation. The push payload
    // carries a 200-character preview of the body and `notifyMembers` also
    // persists a notification row, so notifying a non-member hands them the
    // content of a channel they cannot open. It matters most for a mention:
    // `decidePush` returns 'send' on `hasMention` *before* the level check
    // (`push-rules.ts`), so a mention overrides even an explicit `off`.
    //
    // Until C1 this was inert rather than safe — `hasMention` was always
    // false because the worker read a `mentions` field that did not exist —
    // so resolving mentions for real is exactly what would have turned a
    // latent chapter-wide fan-out into a real one.
    const readersById = new Map(
      readers
        .filter(({ user_id }) => !!user_id && user_id !== row.sender_id)
        .map((reader) => [reader.user_id, reader]),
    );
    const readerIds = [...readersById.keys()];
    if (readerIds.length === 0) return outcome;

    const senderPreview = chatPushPreview(row);
    // A forward with no comment previews the copy (#4864), whose author is
    // not the sender: a recipient who blocked that author gets the preview
    // without their words. Fails closed like the sender block read.
    const withheldPreview = chatPushPreview(row, { withholdForwarded: true });
    const forwardedAuthor =
      senderPreview !== withheldPreview &&
      typeof row.forwarded_from?.sender_id === 'string'
        ? row.forwarded_from.sender_id
        : null;

    // Stage 2: once `readerIds` is known, run block checks and preference reads
    // concurrently, always passing `readerIds` as the bounded candidate set.
    //
    // **Block filtering at the audience level, not by blanking the preview**
    // (#2257, `spec/behavior/chat/README.md` § Report and block). A push lands
    // on a lock screen and persists a notification row, and a mention overrides
    // a muted channel, so removing blockers from `recipientIds` guarantees the
    // block wins over every preference and mention rule.
    //
    // **Batched preferences:** one read for the whole audience, not one per
    // recipient (this loop used to await a preference lookup per member, so a
    // 150-member channel issued ~150 queries per message on a path with no
    // backpressure). A user with no stored preferences is simply absent from
    // the map.
    //
    // **Fail-closed vs fallback.** Only the block reads (and the follow read in
    // Stage 1) fail closed by throwing into `handleMessage`'s try/catch, so an
    // unreadable block or follow table drops this message's pushes rather than
    // delivering unfiltered content. `prefRepo.findForUsers` never rejects: a
    // failed chunk falls back to each channel's default level
    // (`supabase-chat-notification-preference.repository.ts`, `readChunkIsolated`).
    const [recipientIds, forwardedAllowedIds, prefsByUser] = await Promise.all([
      this.chatBlocks.filterOutBlockersIn(channel, row.sender_id, readerIds),
      forwardedAuthor
        ? this.chatBlocks.filterOutBlockersIn(
            channel,
            forwardedAuthor,
            readerIds,
          )
        : Promise.resolve(null),
      this.loadPreferences(readersById),
    ]);
    outcome.recipients = recipientIds.length;
    if (recipientIds.length === 0) return outcome;

    const presenceMap = this.readPresence(channel.id);
    const copyReaders = forwardedAllowedIds
      ? new Set(forwardedAllowedIds)
      : null;
    // `chat_messages.mentions` is a `users.id[]` resolved by the API at send
    // time. A missing array still means "no mentions". The column is NOT NULL
    // with a default, so this guards a malformed payload, not a historical row.
    const mentions = row.mentions ?? [];

    const decidedRecipientIds: string[] = [];
    const withheldUserIds = new Set<string>();

    for (const recipientId of recipientIds) {
      // Reminded about a task this message mentions: that push was theirs.
      if (reminded.has(recipientId)) continue;
      const prefs = prefsByUser.get(recipientId) ?? [];
      const mentioned = mentions.includes(recipientId);
      const decision = decidePush({
        channel,
        messageKind: row.kind,
        recipientIsPresent: presenceMap.has(recipientId),
        hasMention: mentioned,
        preferences: prefs,
        ...(followStates
          ? {
              thread: {
                followState: publicFollowState(followStates.get(recipientId)),
              },
            }
          : {}),
      });
      if (decision !== 'send') continue;

      decidedRecipientIds.push(recipientId);
      if (copyReaders && !copyReaders.has(recipientId)) {
        withheldUserIds.add(recipientId);
      }
    }

    if (decidedRecipientIds.length === 0) return outcome;

    // Read once, and only once a recipient is actually getting a push: most
    // messages in a `mentions` channel push nobody. The events the message
    // names are one read too, however many recipients there are: who may see
    // each is settled from the roles the readers were loaded with. Between
    // chapters none is named: an event is one chapter's, and so is a nickname.
    const [sender, eventNames, tenants] = await Promise.all([
      this.resolveSender(row.sender_id, home),
      home ? this.eventNames.load([row], home, decidedRecipientIds) : null,
      home
        ? new Map<string, string>()
        : readTenantNames(this.chapters, this.logger, [
            channel.chapter_id,
            row.from_chapter_id,
          ]),
    ]);
    const pushSender = sender && {
      ...sender,
      // Someone there for the council isn't given its name, which the
      // conversation's already ends in.
      chapter:
        row.from_chapter_id === channel.chapter_id
          ? undefined
          : tenants.get(row.from_chapter_id ?? ''),
    };

    // The payload's body names no event; a recipient who may see one, or who
    // reads the forward withheld, gets a body of their own.
    const overridesByUser = new Map<string, NotifyRecipientOverride>();
    for (const recipientId of decidedRecipientIds) {
      const access = readersById.get(recipientId)?.access;
      const body = chatPushPreview(row, {
        withholdForwarded: withheldUserIds.has(recipientId),
        events: access && eventNames?.forViewer(access),
      });
      const mentioned = mentions.includes(recipientId);
      if (body !== senderPreview || mentioned) {
        overridesByUser.set(recipientId, {
          ...(body !== senderPreview ? { body } : {}),
          ...(mentioned ? { data: { mentioned: true } } : {}),
        });
      }
    }
    const payload = this.buildPayload(
      channel,
      row.sender_id,
      senderPreview,
      pushSender,
      threadRootId,
      row.id,
      tenants.get(channel.chapter_id ?? ''),
    );

    const sent = await Promise.all(
      [...byChapter(decidedRecipientIds, readersById)].map(
        ([chapterId, userIds]) =>
          this.deliver(
            chapterId,
            userIds,
            payload,
            overridesByUser.size > 0 ? { overridesByUser } : undefined,
          ),
      ),
    );
    outcome.sent = sent.reduce((total, count) => total + count, 0);
    return outcome;
  }

  /**
   * Notify the recipients who read the channel for one chapter, and answer how
   * many were. It never throws: between chapters there is one call for each
   * chapter, and one that fails must not take the others' pushes with it.
   */
  private async deliver(
    chapterId: string,
    userIds: string[],
    payload: NotifyPayload,
    options: NotifyMembersOptions | undefined,
  ): Promise<number> {
    try {
      const result = await this.notificationService.notifyMembers(
        chapterId,
        userIds,
        payload,
        options,
      );
      if (result.failedUserIds.length > 0) {
        const failedChunks =
          result.failedChunks && result.failedChunks.length > 0
            ? result.failedChunks
            : [{ count: result.failedUserIds.length, cause: undefined }];
        for (const chunk of failedChunks) {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'chat-push-notify-recipient',
            message: `chat-push: notify failed for ${chunk.count} recipient(s)`,
            ...(chunk.cause !== undefined ? { error: chunk.cause } : {}),
          });
        }
      }
      return result.insertedUserIds.length;
    } catch (err) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-push-notify-recipient',
        message: `chat-push: notify failed for ${userIds.length} recipients`,
        error: err,
      });
      return 0;
    }
  }

  /**
   * Every reader's levels, read under the chapter each reads the channel for:
   * under another one they would look like someone who never chose, and be
   * pushed what they turned off.
   */
  private async loadPreferences(
    readersById: ReadonlyMap<string, PushReader>,
  ): Promise<Map<string, ChatNotificationPreferenceRow[]>> {
    const read = await Promise.all(
      [...byChapter([...readersById.keys()], readersById)].map(
        ([chapterId, userIds]) =>
          this.prefRepo.findForUsers(userIds, chapterId),
      ),
    );
    return new Map(read.flatMap((prefs) => [...prefs]));
  }

  /**
   * Run the task reminders a member's own text message carries (#6485,
   * `TaskMentionService.remindFrom`) and answer who was reminded. Nobody for
   * a card, a server post, a body with no task token, or a chapter whose
   * module toggles can't be read (the reminder is skipped, never the chat
   * push). `remindFrom` never throws.
   */
  private async remindAbout(
    row: ChatMessageRow,
    chapterId: string,
  ): Promise<Set<string>> {
    const content = row.content ?? '';
    if (
      row.kind !== 'text' ||
      !row.sender_id ||
      row.sender_id === SYSTEM_SENDER_ID ||
      !hasTaskMention(content, ownMentionOrigins())
    ) {
      return new Set();
    }
    let enabledModules: Record<string, boolean> | null;
    try {
      const chapter = await this.chapters.findById(chapterId);
      if (!chapter) return new Set();
      enabledModules = chapter.enabled_modules ?? null;
    } catch (err) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-push-task-reminder-chapter',
        message: `chat-push: could not read chapter ${chapterId}'s modules; no task reminders for message ${row.id}`,
        error: err,
      });
      return new Set();
    }
    const outcomes = await this.taskMentions.remindFrom({
      id: row.id,
      chapter_id: chapterId,
      channel_id: row.channel_id,
      sender_id: row.sender_id,
      content,
      thread_root_id: row.thread_root_id ?? null,
      enabled_modules: enabledModules,
    });
    return new Set(
      outcomes
        .filter((outcome) => outcome.reminded && outcome.user_id)
        .map((outcome) => outcome.user_id!),
    );
  }

  /**
   * Everyone who may read this message. In a chapter's own channel that is
   * `ChannelAccessService.channelReaders` (`canReadAs` over
   * `RbacService.getChapterMemberAccess`), which keeps the push audience
   * identical to the read audience, `members:view` included (#5643, #6783).
   * Between chapters the database says who has a place and from when
   * (`sharedMessageReaders`).
   *
   * Fails closed and reports at error level: an unresolved roster/permission
   * lookup drops this claimed message's pushes and must page via Sentry.
   */
  private async loadReaders(
    channel: ChannelRow,
    row: ChatMessageRow,
  ): Promise<PushReader[]> {
    try {
      if (isBetweenChapters(channel)) {
        return await sharedMessageReaders(this.shared, this.messageRepo, row);
      }
      const { chapter_id } = channel;
      if (!chapter_id) return [];
      const members = await this.channelAccess.channelReaders(
        channel,
        chapter_id,
      );
      return members.map((access) => ({
        user_id: access.user_id,
        chapter_id,
        access,
      }));
    } catch (err) {
      // Fail closed: an unresolved list of readers must not become a push.
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'chat-push-permission-lookup',
        message: `chat-push: member access lookup failed for channel ${channel.id}; skipping`,
        error: err,
      });
      return [];
    }
  }

  private async resolveChannel(channelId: string): Promise<ChannelRow | null> {
    const cached = this.channelCache.get(channelId);
    if (cached) return cached;
    // Captured before the read starts, not after it resolves: an `UPDATE`
    // (and its `invalidate()`) can land on this channel while the `SELECT`
    // below is in flight. Passing this epoch to `set` below lets it detect
    // that case and discard the now-stale result instead of re-caching it.
    const epoch = this.channelCache.getEpoch(channelId);
    let data: ChannelRow | null;
    try {
      data = await this.channels.findPushRouting(channelId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'chat-push-channel-lookup',
        message: 'chat-push: channel lookup failed',
        error: error,
      });
      return null;
    }
    if (!data) return null;
    const row: ChannelRow = data;
    this.channelCache.set(channelId, row, epoch);
    return row;
  }

  /**
   * Open a presence subscription on the same `chat:channel:<id>` topic the web
   * client uses, so `readPresence` can tell who is in the channel.
   * Once per channel per instance while it stays open; `handleMessage` calls it
   * for every message, won or not (#2846).
   *
   * At most {@link MAX_PRESENCE_CHANNELS} stay open. Opening one more closes
   * the channel whose last message is oldest. A message in a channel that was
   * closed that way reopens it, and that one message reads an empty roster
   * (its first message always did), so the cost of an eviction is at most one
   * extra push per person reading, never a missed one.
   */
  private ensurePresenceChannel(channelId: string): void {
    const open = this.presenceChannels.get(channelId);
    if (open) {
      this.presenceChannels.delete(channelId);
      this.presenceChannels.set(channelId, open);
      return;
    }
    // Still being freed after an eviction or a close: reopening now would get
    // the leaving instance back. This message goes without a roster, like a
    // first message; the next one opens a fresh channel.
    if (this.releasingPresence.has(channelId)) return;

    while (this.presenceChannels.size >= MAX_PRESENCE_CHANNELS) {
      const [oldestId, oldest] = this.presenceChannels.entries().next()
        .value as [string, RealtimeChannel];
      this.dropPresenceChannel(oldestId, oldest);
    }

    let ch: RealtimeChannel | undefined;
    try {
      // chat-core's realtime-manager config, `private: true` included
      // (#1552): the service-role client bypasses realtime.messages RLS so the
      // join always succeeds, but private and public are separate rooms — a
      // worker on the public room sees an empty roster while every client is
      // private, and suppresses nothing.
      //
      // Plus `presence.enabled`, which only this side needs (#2974).
      // realtime-js asks the server for the roster only when the channel has
      // a presence listener or sets `enabled: true`. The clients have neither
      // and don't need to: `track()` publishes their own presence regardless.
      // The worker is the one reader, and without the flag it joined with
      // presence off, `presenceState()` stayed `{}`, and nobody reading a
      // channel was spared a push. Checked against local Realtime on
      // 2026-09-30 (realtime-js 2.117): `{}` without the flag, the tracked
      // member with it.
      const opened = this.supabase.channel(`chat:channel:${channelId}`, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: '', enabled: true },
        },
      });
      ch = opened;
      // Registered before `subscribe()`, so a status that arrives at once
      // finds it.
      this.presenceChannels.set(channelId, opened);
      opened.subscribe((status: string, err?: Error) =>
        this.onPresenceStatus(channelId, opened, status, err),
      );
    } catch (err) {
      logThrowable(
        this.logger,
        'warn',
        `chat-push: failed to open presence channel for ${channelId}`,
        err,
      );
      if (ch) this.dropPresenceChannel(channelId, ch);
    }
  }

  /**
   * A presence channel's subscribe status (#2507).
   *
   * `CHANNEL_ERROR` and `TIMED_OUT` are the join being refused or never
   * answered: a channel over Supabase's per-client limit is refused that way,
   * and so is every channel while the socket is down. Both are logged, and the
   * channel is kept: `realtime-js` retries the join itself and the roster reads
   * empty until it lands, which costs extra pushes, never a missed one. Sentry
   * hears of it only if the channel is still unjoined after
   * {@link PRESENCE_JOIN_GRACE_MS} (#3473): the socket drops and comes back
   * every few hours in production (`socket closed: 1006`), and each drop was
   * an alert about realtime-js doing its job.
   *
   * `CLOSED` on a channel this worker still holds is the server ending it,
   * which nothing retries, so it is dropped and the channel's next message
   * reopens it.
   *
   * A status from a channel this worker already let go of (evicted, dropped,
   * shut down) is its own teardown echoing back, and is ignored.
   */
  private onPresenceStatus(
    channelId: string,
    ch: RealtimeChannel,
    status: string,
    err?: Error,
  ): void {
    if (status === 'SUBSCRIBED') {
      this.clearUnjoined(ch);
      return;
    }
    if (this.presenceChannels.get(channelId) !== ch) return;
    if (status === 'CLOSED') {
      this.logger.warn(
        `chat-push: presence channel for ${channelId} was closed; its next message reopens it`,
      );
      this.dropPresenceChannel(channelId, ch);
      return;
    }
    this.logger.warn(
      `chat-push: presence join ${status} for ${channelId} (${this.presenceChannels.size} open); pushes there ignore who is reading until it joins${err ? `: ${err.message}` : ''}`,
    );
    this.awaitRejoin(ch, status);
  }

  /**
   * Start a failed join's grace period, or note its newer status if one is
   * running. When it ends with the channel still held and unjoined, Sentry
   * hears of it.
   */
  private awaitRejoin(ch: RealtimeChannel, status: string): void {
    const pending = this.unjoinedPresence.get(ch);
    if (pending) {
      pending.status = status;
      return;
    }
    // Dropping the channel (eviction, a server close, shutdown) and a
    // SUBSCRIBED both clear this timer, so when it fires the worker still
    // holds the channel and its entry is still here.
    const entry = {
      status,
      timer: backgroundTimer(() => {
        this.unjoinedPresence.delete(ch);
        this.reportPresenceRefusal(entry.status);
      }, PRESENCE_JOIN_GRACE_MS),
    };
    this.unjoinedPresence.set(ch, entry);
  }

  private clearUnjoined(ch: RealtimeChannel): void {
    const pending = this.unjoinedPresence.get(ch);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.unjoinedPresence.delete(ch);
  }

  /**
   * Sentry hears about a join still failing after its grace period at most
   * once per {@link PRESENCE_REPORT_INTERVAL_MS}: an outage fails every open
   * channel at once, and one event says as much as eighty.
   */
  private reportPresenceRefusal(status: string): void {
    const now = Date.now();
    if (now - this.lastPresenceReportAt < PRESENCE_REPORT_INTERVAL_MS) return;
    this.lastPresenceReportAt = now;
    reportSwallowed(this.logger, 'a chat-push presence join', () => ({
      message: 'chat-push presence join failed',
      level: 'warning',
      tags: {
        realtime_status: status,
        presence_channels: String(this.presenceChannels.size),
      },
      fingerprint: ['chat-push-presence-join', status],
    }));
  }

  /**
   * Forget a presence channel and free its topic with `releaseChannel`
   * (`realtime-resilience` rule 1), marking the topic as releasing until it
   * lands.
   */
  private dropPresenceChannel(channelId: string, ch: RealtimeChannel): void {
    this.clearUnjoined(ch);
    if (this.presenceChannels.get(channelId) === ch) {
      this.presenceChannels.delete(channelId);
    }
    this.releasingPresence.add(channelId);
    void releaseChannel(ch).finally(() =>
      this.releasingPresence.delete(channelId),
    );
  }

  /**
   * Read the Realtime Presence state for a channel. Returns a set of user
   * ids currently tracked on the topic. On any failure (no
   * subscription yet, malformed payload) returns an empty set — false
   * negatives are acceptable; the worst case is one extra push.
   */
  private readPresence(channelId: string): Set<string> {
    const ch = this.presenceChannels.get(channelId);
    if (!ch) return new Set();
    try {
      const state = ch.presenceState() as Record<
        string,
        Array<{ userId?: unknown }>
      >;
      const out = new Set<string>();
      for (const entries of Object.values(state)) {
        for (const entry of entries) {
          if (typeof entry?.userId === 'string') out.add(entry.userId);
        }
      }
      return out;
    } catch (err) {
      this.logger.debug(
        `chat-push: presenceState read failed for ${channelId}`,
        err,
      );
      return new Set();
    }
  }

  /**
   * The sender as a push shows them: their display name and, when they have
   * one, a signed URL to their profile photo (#6024). `null` when there is no
   * name worth showing: no sender, a blank name, or a lookup that failed. A
   * failed lookup costs the name, never the push, so it is logged and
   * swallowed; a photo that fails to sign costs only the photo
   * (`ProfilePhotoUrlService` serves `null` then). The name is the sender's
   * nickname in this chapter when they set one and the chapter shows them
   * (#8231); a failed nickname read falls back to the real name, and a null
   * `chapterId` asks for the real name.
   */
  private async resolveSender(
    senderId: string | null,
    chapterId: string | null,
  ): Promise<PushSender | null> {
    // The system actor ("Frapp System") posts the audit bridge, poll-expiry
    // notices and invite-accept DMs. #2771 kept their handling as it was, so
    // they keep the titles they had rather than naming a sender nobody is.
    if (!senderId || senderId === SYSTEM_SENDER_ID) return null;
    try {
      const [identity] = await this.userRepo.findDisplayIdentitiesByIds([
        senderId,
      ]);
      const realName = identity?.display_name?.trim();
      if (!realName) return null;
      const nickname =
        chapterId && (await this.senderNickname(senderId, chapterId));
      const name = nickname || realName;
      const [signed] = await this.profilePhotos.signRows(
        [{ avatar_url: identity.avatar_url }],
        () => senderId,
      );
      return { name, imageUrl: signed?.avatar_url ?? null };
    } catch (err) {
      logThrowable(
        this.logger,
        'warn',
        `chat-push: sender lookup failed for ${senderId}; pushing without it`,
        err,
      );
      return null;
    }
  }

  /** The sender's shown nickname, or `null` (none set, chapter has them off, or the read failed). */
  private async senderNickname(
    senderId: string,
    chapterId: string,
  ): Promise<string | null> {
    const shown = await readShownNicknames(
      this.members,
      this.logger,
      chapterId,
      [senderId],
    );
    return shown.get(senderId) ?? null;
  }

  private buildPayload(
    channel: ChannelRow,
    senderId: string | null,
    preview: string,
    pushSender: PushSender | null,
    threadRootId: string | null,
    messageId: string,
    /** The council's name, on one between chapters. */
    council?: string,
  ): NotifyPayload {
    // One predicate for the title, the priority and the category, so the
    // three cannot disagree (#1041).
    //
    // A thread reply is never an announcement: under an announcement any
    // reader may reply in its thread (#3785), so the channel alone would hand
    // every member an URGENT, quiet-hours-skipping push.
    const isAnnouncement = !threadRootId && this.isAnnouncementPush(channel);
    const conversation = conversationName(channel, council);
    const shared = {
      title: this.titleFor(channel, isAnnouncement, pushSender, conversation),
      category: isAnnouncement ? ('announcements' as const) : ('chat' as const),
      priority: isAnnouncement ? ('URGENT' as const) : ('NORMAL' as const),
      // One iOS stack per conversation. A DM is its own channel, so this is
      // also one stack per person; the app clears a stack once it is read.
      threadId: chatPushThreadId(channel.id),
      ...(senderId && pushSender
        ? {
            communication: pushCommunication(
              conversation,
              senderId,
              pushSender,
            ),
          }
        : {}),
    };
    // The sender rides on every chat row, so the in-app list can withhold a
    // member's rows from someone who blocks them later (#2715).
    // A thread reply opens its thread; an app that predates threads reads
    // `channelId` and opens the channel, which is still the right place.
    const target = threadRootId
      ? { screen: 'chat', channelId: channel.id, threadRootId }
      : { screen: 'chat', channelId: channel.id };
    const sender = senderId ? { senderId } : {};
    // What the in-app list draws a row by (#4346): the kind of conversation,
    // the channel's name where it has a readable one. The title says both in
    // words, and a client must not parse a title. Whether the message mentioned
    // the recipient is added for each of them (`overridesByUser`).
    const shape = {
      chatKind: chatNotificationKind(channel, isAnnouncement),
      ...readableChannelName(channel),
      ...(isBetweenChapters(channel)
        ? betweenNotice(channel, pushSender?.name)
        : {}),
    };
    // A push quotes its one message, so its row is tied to it: a delete of
    // the message deletes the row and an edit rewrites its body (#4418).
    return {
      ...shared,
      body: preview,
      data: { target, ...sender, ...shape },
      chatMessageId: messageId,
    };
  }

  /**
   * Whether this push is an announcement, for the title, the priority *and*
   * the category alike, from one predicate so the three cannot disagree (a
   * mismatch once let URGENT pushes escape the member's Chat switch, #1041).
   *
   * **The channel decides, never the message's `kind`.** `kind` comes from the
   * client (`SendMessageDto.kind`), and `ChatSendService.sendMessage` used to
   * accept `announcement` from any member in any channel it may post in, so
   * trusting it let a member who couldn't post in #announcements send an
   * URGENT push that skips quiet hours to everyone at `all` in #general, or in
   * any DM (#2771 review). The send now refuses that kind outside this same
   * predicate (#3414), but the push still decides by the channel: a row
   * written before that, or by a writer that skips `sendMessage`, keeps its
   * kind.
   * Only an announcements channel (`isAnnouncementChannel`: PUBLIC, read-only,
   * so only its who-can-post list writes there, #3722) makes one.
   *
   * The channel's name is still load-bearing here; narrowing it is #1323.
   */
  private isAnnouncementPush(channel: ChannelRow): boolean {
    return isAnnouncementChannel(channel);
  }

  /**
   * Every title names the sender when there is a name to give (#2771), the
   * way a messenger's lock-screen push does. Without one, it falls back to the
   * wording a push had before.
   *
   * A DM's `name` is `dm-<uuid>-<uuid>` and an unnamed group DM's is
   * `group-dm-<timestamp>`, both internal, so neither ever reaches a title.
   */
  private titleFor(
    channel: ChannelRow,
    isAnnouncement: boolean,
    sender: PushSender | null,
    conversation: string | null,
  ): string {
    const senderName = sender && nameInSentence(sender.name, sender.chapter);
    if (isAnnouncement) {
      return senderName
        ? `Announcement from ${senderName}`
        : 'New Announcement';
    }
    if (isDirectChannel(channel)) {
      if (sender && !conversation) {
        return nameWithChapter(sender.name, sender.chapter);
      }
      return senderName
        ? `${senderName} in ${conversation}`
        : (conversation ?? 'New Message');
    }
    return senderName
      ? `${senderName} in ${conversation}`
      : `New message in ${conversation}`;
  }

  // ── Internal test helpers ─────────────────────────────────────────────
  /** Cache a channel row in tests so `handleMessage` skips the DB lookup. */
  /** How long a catch-up waits for presence to sync; tests set 0. */
  __setCatchUpPresenceSyncMsForTest(ms: number): void {
    this.catchUpPresenceSyncMs = ms;
  }

  __setChannelForTest(channel: ChannelRow): void {
    this.channelCache.set(
      channel.id,
      channel,
      this.channelCache.getEpoch(channel.id),
    );
  }
  /** Seed a presence map for tests. */
  __setPresenceForTest(channelId: string, userIds: string[]): void {
    const fake = {
      presenceState: () => ({
        anon: userIds.map((id) => ({ userId: id })),
      }),
    };
    this.presenceChannels.set(channelId, fake as unknown as RealtimeChannel);
  }
}

/** `userIds` by the chapter each of them reads the channel for. */
function byChapter(
  userIds: readonly string[],
  readersById: ReadonlyMap<string, PushReader>,
): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const userId of userIds) {
    const chapterId = readersById.get(userId)?.chapter_id;
    if (!chapterId) continue;
    const group = groups.get(chapterId);
    if (group) group.push(userId);
    else groups.set(chapterId, [userId]);
  }
  return groups;
}

/** An `unfollowed` row is a read cursor, not a follow: it pushes as no row does. */
function publicFollowState(
  state: ChatThreadFollowRowState | undefined,
): 'following' | 'muted' | null {
  return state === 'following' || state === 'muted' ? state : null;
}
