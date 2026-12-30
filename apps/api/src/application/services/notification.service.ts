import { Inject, Injectable, Logger } from '@nestjs/common';
import { NOTIFICATION_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import type { INotificationRepository } from '#domain/repositories/notification.repository.interface';
import { PUSH_TOKEN_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import type { IPushTokenRepository } from '#domain/repositories/notification.repository.interface';
import { PUSH_RECEIPT_TICKET_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import type { IPushReceiptTicketRepository } from '#domain/repositories/notification.repository.interface';
import { NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import type { INotificationPreferenceRepository } from '#domain/repositories/notification.repository.interface';
import { USER_SETTINGS_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import type { IUserSettingsRepository } from '#domain/repositories/notification.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { NOTIFICATION_PROVIDER } from '#domain/adapters/notification.interface';
import type {
  AcceptedPush,
  INotificationProvider,
  PushBatchEntry,
  PushCommunication,
  PushPayload,
} from '#domain/adapters/notification.interface';
import type {
  Notification,
  PushReceiptTicket,
  PushToken,
  NotificationPreference,
  UserSettings,
  UserSettingsValues,
} from '#domain/entities/notification.entity';
import { clampListLimit } from '#domain/constants/list-query-limits';
import { parseIsoInstant } from '#domain/constants/iso-instant';
import { ID_CHUNK_SIZE, chunkIds } from '#domain/utils/chunk-ids';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  isNotificationCategoryKey,
  isSupportedTimeZone,
  withoutObjectReplacement,
  type PHONE_OPENS,
  type SentNotificationCategory,
} from '@repo/validation';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
  type SharedSeat,
} from '#domain/repositories/shared-conversation.repository.interface';
import { channelShows } from '#domain/utils/channel-access';
import {
  isBetweenNotice,
  noticeChannelId,
  noticeRequestId,
} from './between-chapters-notice';
import { ChatBlockService } from './chat-block.service';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/**
 * How long after a push its receipt is read: Expo has most within 15 minutes.
 */
const PUSH_RECEIPT_DELAY_MS = 15 * 60_000;
/** How long Expo keeps a receipt: a ticket older than this can't be read. */
const PUSH_RECEIPT_LIFE_MS = 24 * 60 * 60_000;
/**
 * Tickets read per page: PostgREST's `max_rows` (1000, `supabase/config.toml`
 * and the hosted default) caps a read, so a page asks for no more.
 */
const PUSH_RECEIPT_PAGE_SIZE = 1000;
/**
 * Pages read per sweep, oldest first: up to 10,000 tickets every 15 minutes.
 * A backlog past that drains over later sweeps, and what passes a day unread
 * is reported (`push-receipt-expired-unread`).
 */
const PUSH_RECEIPT_SWEEP_PAGES = 10;

/**
 * What a member with no `user_settings` row has, which is every member until
 * their first save: nothing writes the row at sign-up or on joining a chapter.
 * Mirrors the table's column defaults (`00000000000000_initial_schema.sql`): no
 * quiet-hours window, so none is enforced, and the `system` theme.
 */
const USER_SETTINGS_DEFAULTS: UserSettingsValues = {
  quiet_hours_start: null,
  quiet_hours_end: null,
  quiet_hours_tz: null,
  theme: 'system',
  status: 'online',
  status_expires_at: null,
  custom_status: null,
  custom_status_expires_at: null,
  read_receipts: true,
  autoplay_gifs: true,
  shape: 'soft',
  desktop_app_windows: false,
  desktop_app_mac: false,
};

/** True when `expiresAt` is set and is not later than `now`. */
function hasExpired(expiresAt: string | null | undefined, now: Date): boolean {
  return expiresAt != null && new Date(expiresAt).getTime() <= now.getTime();
}

/**
 * The {@link UserSettingsValues} a stored row holds, as of `now`. A status whose
 * end time has passed reads as `online`, and an expired custom line as none
 * (#3845): the row keeps the stale values until the member next sets that status or
 * line, so
 * every read resolves them.
 */
function toUserSettingsValues(
  row: UserSettings,
  now: Date = new Date(),
): UserSettingsValues {
  const statusExpired = hasExpired(row.status_expires_at, now);
  const customExpired = hasExpired(row.custom_status_expires_at, now);
  return {
    quiet_hours_start: row.quiet_hours_start,
    quiet_hours_end: row.quiet_hours_end,
    quiet_hours_tz: row.quiet_hours_tz,
    theme: row.theme,
    status: statusExpired ? 'online' : (row.status ?? 'online'),
    status_expires_at: statusExpired ? null : (row.status_expires_at ?? null),
    custom_status: customExpired ? null : (row.custom_status ?? null),
    custom_status_expires_at: customExpired
      ? null
      : (row.custom_status_expires_at ?? null),
    read_receipts: row.read_receipts ?? true,
    autoplay_gifs: row.autoplay_gifs ?? true,
    shape: row.shape ?? 'soft',
    desktop_app_windows: row.desktop_app_windows ?? false,
    desktop_app_mac: row.desktop_app_mac ?? false,
  };
}

/**
 * Whether the member has Do Not Disturb on right now (#3845). DND is quiet
 * hours switched on now: non-URGENT pushes arrive SILENT, URGENT still rings
 * (`spec/behavior/notifications.md` § Do Not Disturb).
 */
function isDoNotDisturb(settings: UserSettings | null, now: Date): boolean {
  return (
    settings?.status === 'dnd' && !hasExpired(settings.status_expires_at, now)
  );
}

/**
 * Rejects an end time that is not a future instant. A past one would save a
 * status that is already over, which the member would read as their pick being
 * ignored.
 */
function assertFutureExpiry(
  field: string,
  value: string | null,
  now: Date,
): void {
  if (value === null) return;
  // `parseIsoInstant`, not `new Date`: it refuses an impossible day rather
  // than rolling it forward to one Postgres would then reject as a 500.
  const at = parseIsoInstant(value);
  if (at === null || at <= now.getTime()) {
    throw new InvalidInputError(`${field} must be a time in the future`);
  }
}

/** Cap on how much of an offending value reaches a log line. */
const LOGGED_VALUE_MAX_LENGTH = 64;

/**
 * Render an untrusted stored value for a log message.
 *
 * The values this guards are legacy `quiet_hours_tz` rows written when the
 * column enforced only `@IsString()` — so one can carry newlines, ANSI escapes,
 * or enough length to bury the surrounding context. Forging a convincing extra
 * log entry from inside a quoted field is the concrete risk; `JSON.stringify`
 * escapes the control characters that would end the line, and the cap bounds
 * the rest.
 */
function summarizeForLog(value: string): string {
  const clipped =
    value.length > LOGGED_VALUE_MAX_LENGTH
      ? `${value.slice(0, LOGGED_VALUE_MAX_LENGTH)}…`
      : value;
  return JSON.stringify(clipped);
}

/**
 * Who a notification is being written for, as far as its wording needs to know:
 * the recipient and the zone their clock reads in. `timeZone` is null when the
 * member has never reported one (see {@link recipientTimeZone}).
 */
export type NotifyRecipient = {
  userId: string;
  timeZone: string | null;
};

export type NotifyPayload = {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  priority?: 'URGENT' | 'NORMAL' | 'SILENT';
  /** Sent in the row's and the push's data too: the app records what opened (`notification-opened`). */
  category?: SentNotificationCategory;
  /** The push's iOS stack (`PushPayload.threadId`). Not stored on the in-app row. */
  threadId?: string;
  /** The push's action buttons (`PushPayload.categoryId`). Not stored on the in-app row. */
  categoryId?: string;
  /** Who a chat push is from (`PushPayload.communication`). Not stored on the in-app row. */
  communication?: PushCommunication;
  /**
   * The one chat message this notification quotes (#4418): stored as the
   * row's `chat_message_id`, so deleting the message deletes the row and an
   * edit rewrites its body, and sent in the push's data as `messageId`.
   */
  chatMessageId?: string;
  /**
   * Per-recipient wording. When set, it replaces `title` and `body` for each
   * recipient, in both the in-app row and the push, so a push can name a time
   * in the recipient's own zone or say whether an event is required for *them*
   * (`spec/behavior/notifications.md` § What a push says). `title` and `body`
   * stay the fallback for a caller that cannot personalize.
   */
  personalize?: (recipient: NotifyRecipient) => { title: string; body: string };
};

/** What a phone says about itself each time it registers for pushes. */
export interface RegisteredPhone {
  deviceName?: string;
  /** Left as stored when absent, which an older build's is. */
  notificationsEnabled?: boolean;
  drawsChatPushes?: boolean;
  opensSharedChats?: boolean;
  opensSharedDirect?: boolean;
  /** The screens its build has, by its own names for them. */
  opens?: string[];
}

export type NotifyRecipientOverride = {
  title?: string;
  body?: string;
  /** Shallow-merged onto the base payload's `data` for this recipient. */
  data?: Record<string, unknown>;
};

export type NotifyMembersOptions = {
  overridesByUser?: ReadonlyMap<string, NotifyRecipientOverride>;
};

export interface NotifyChunkFailure {
  /** Number of recipients in the failed chunk. */
  count: number;
  /** Underlying error thrown by the failed repository chunk call. */
  cause: unknown;
}

export interface NotifyMembersResult {
  /** User IDs whose in-app notification row was inserted (and queued for best-effort push). */
  insertedUserIds: string[];
  /** User IDs skipped because their category preference switch is disabled. */
  preferenceSkippedUserIds: string[];
  /**
   * User IDs that failed before their in-app row could be committed
   * (preference lookup chunk failure, settings lookup chunk failure, or
   * notification `createMany` chunk failure).
   */
  failedUserIds: string[];
  /**
   * Per-chunk failure summaries (recipient count + underlying cause) so callers
   * can report once per failed chunk instead of once per failed user.
   */
  failedChunks?: NotifyChunkFailure[];
}

/**
 * The zone a member's clock reads in: the one their app last reported
 * (`user_settings.time_zone`, sent on every request as `x-time-zone`), else the
 * zone their quiet hours run in, else null. A stored value this runtime cannot
 * resolve counts as none, so formatting never throws on a legacy row.
 */
export function recipientTimeZone(
  settings:
    | (Pick<UserSettings, 'quiet_hours_tz'> & { time_zone?: string | null })
    | null,
): string | null {
  if (!settings) return null;
  if (isSupportedTimeZone(settings.time_zone)) return settings.time_zone;
  if (isSupportedTimeZone(settings.quiet_hours_tz))
    return settings.quiet_hours_tz;
  return null;
}

/**
 * The payload as one recipient reads it: `personalize` and any per-recipient
 * override applied, `personalize` dropped, and U+FFFC cleaned out.
 */
function payloadFor(
  payload: NotifyPayload,
  userId: string,
  settings: UserSettings | null,
  override?: NotifyRecipientOverride,
): NotifyPayload {
  const { personalize, ...rest } = payload;
  let resolved: NotifyPayload = personalize
    ? {
        ...rest,
        ...personalize({ userId, timeZone: recipientTimeZone(settings) }),
      }
    : rest;
  if (override) {
    resolved = {
      ...resolved,
      ...(override.title !== undefined ? { title: override.title } : {}),
      ...(override.body !== undefined ? { body: override.body } : {}),
      ...(override.data !== undefined
        ? { data: { ...(resolved.data ?? {}), ...override.data } }
        : {}),
    };
  }
  return cleanText(resolved);
}

/**
 * Whether the in-app list withholds this row from a caller with `blocked`: a
 * chat row from one of them, or a chat row that records no sender while they
 * have blocked anyone (#2715). The list applies the same rule in its query
 * (`senderNotIn` in the Supabase notification repository); this is the rule for
 * a row already in hand.
 */
function isWithheldChatRow(
  row: Pick<Notification, 'data'>,
  blocked: readonly string[],
): boolean {
  if (blocked.length === 0 || screenOf(row) !== 'chat') return false;
  const senderId = row.data?.senderId;
  return typeof senderId !== 'string' || blocked.includes(senderId);
}

/** The screen a row opens, or undefined for one that names none. */
function screenOf(row: Pick<Notification, 'data'>): unknown {
  return (row.data?.target as { screen?: unknown } | null | undefined)?.screen;
}

/** What decides which rows about conversations between chapters a caller sees. */
interface BetweenPlaces {
  seats: readonly SharedSeat[];
  /** The requests that wait for them, newest first. */
  requests: readonly string[];
  blocked: readonly string[];
}

/**
 * Whether the caller may see this row: any that isn't about a conversation
 * between chapters, and one that is while they have a place there that reaches
 * back to it, unless they blocked whoever it is from. One about a request shows
 * while the request waits for them, so a tap on it never opens nothing.
 */
function showsBetweenNotice(
  row: Pick<Notification, 'data' | 'created_at'>,
  { seats, requests, blocked }: BetweenPlaces,
): boolean {
  if (!isBetweenNotice(row)) return true;
  const requestId = noticeRequestId(row);
  if (requestId) return requests.includes(requestId);
  const channelId = noticeChannelId(row);
  const seat = seats.find(({ channel }) => channel.id === channelId);
  return (
    !!seat &&
    channelShows(seat.channel, row.created_at) &&
    !isWithheldChatRow(row, blocked)
  );
}

/**
 * The payload with U+FFFC cleaned out of its title and body (#4346). Both
 * carry text a member typed (a task's title, an event's name, a group DM's
 * name, a message), and a phone keyboard can leave the placeholder in any of
 * it, which the push and the in-app list both drew as a broken "OBJ" box.
 * Cleaned once here, at the door every notification comes through.
 */
function cleanText(payload: NotifyPayload): NotifyPayload {
  if (!`${payload.title}${payload.body}`.includes('\uFFFC')) return payload;
  return {
    ...payload,
    title: withoutObjectReplacement(payload.title).trim(),
    body: withoutObjectReplacement(payload.body).trim(),
  };
}

/** The name a phone registers when it has a screen for requests. */
const REQUESTS_SCREEN = 'requests' satisfies (typeof PHONE_OPENS)[number];

/**
 * The devices to push this to. One about a conversation between chapters goes
 * only to an app that can open it, or its tap would land on nothing. The row
 * in the list is written either way.
 */
function tokensThatOpen(
  payload: NotifyPayload,
  tokens: PushToken[],
): PushToken[] {
  const notice = { data: payload.data ?? {} };
  if (!isBetweenNotice(notice)) return tokens;
  if (noticeRequestId(notice)) {
    return tokens.filter((token) => token.opens.includes(REQUESTS_SCREEN));
  }
  return payload.data?.direct === true
    ? tokens.filter((token) => token.opens_shared_direct === true)
    : tokens.filter((token) => token.opens_shared_chats === true);
}

/** In-app insert shape shared by `notifyUser` and the batched chapter path. */
function inAppRow(
  userId: string,
  chapterId: string,
  payload: NotifyPayload,
  effectivePriority: NonNullable<NotifyPayload['priority']>,
): Pick<
  Notification,
  'chapter_id' | 'user_id' | 'title' | 'body' | 'data' | 'chat_message_id'
> {
  return {
    chapter_id: chapterId,
    user_id: userId,
    title: payload.title,
    body: payload.body,
    // The priority the push went out at, and `quieted` when quiet hours or
    // Do Not Disturb are what made it `SILENT` rather than its sender. A
    // client that raises its own banner from the row, as the desktop app
    // does (#4842), reads both here, so the quiet rules stay in this service:
    // it holds back a quieted row and shows a sender's `SILENT` one without
    // a sound, as a phone does.
    data: {
      ...(payload.data ?? {}),
      ...(payload.category ? { category: payload.category } : {}),
      priority: effectivePriority,
      ...(effectivePriority === 'SILENT' &&
      (payload.priority ?? 'NORMAL') !== 'SILENT'
        ? { quieted: true }
        : {}),
    },
    ...(payload.chatMessageId
      ? { chat_message_id: payload.chatMessageId }
      : {}),
  };
}

/**
 * Whether a member's category preference can stop this payload: never for
 * URGENT (#1041), and only for a category the member has a switch for
 * (`NOTIFICATION_CATEGORIES`). A row for any other key has no control left to
 * undo it. `chat` is the case that matters: its switch was dropped
 * (2026-11-06) in favour of per-channel and per-DM levels, and a `chat` row an
 * older build wrote must not keep a member muted with nothing to turn it back
 * on (`spec/behavior/notifications.md` § Preference sync).
 */
function isMemberSwitchable(category: string, priority: string): boolean {
  return priority !== 'URGENT' && isNotificationCategoryKey(category);
}

/** Devices one member keeps push tokens for (L4 of the 2026-11 API audit). */
export const MAX_PUSH_TOKENS_PER_USER = 10;

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  /**
   * `user:zone` pairs already reported by `resolveQuietHoursFormatter`. Bounded
   * by the number of members holding an unusable stored zone, which the DTO
   * validation now stops growing.
   */
  private readonly warnedQuietHoursZones = new Set<string>();

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notificationRepo: INotificationRepository,
    @Inject(PUSH_TOKEN_REPOSITORY)
    private readonly pushTokenRepo: IPushTokenRepository,
    @Inject(PUSH_RECEIPT_TICKET_REPOSITORY)
    private readonly receiptTicketRepo: IPushReceiptTicketRepository,
    @Inject(NOTIFICATION_PREFERENCE_REPOSITORY)
    private readonly preferenceRepo: INotificationPreferenceRepository,
    @Inject(USER_SETTINGS_REPOSITORY)
    private readonly settingsRepo: IUserSettingsRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    @Inject(NOTIFICATION_PROVIDER)
    private readonly pushProvider: INotificationProvider,
    /** The caller's block list, which the in-app list masks chat rows by (#2715). */
    private readonly chatBlocks: ChatBlockService,
    /** Whether the caller still has a place in a conversation between chapters. */
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
  ) {}

  /**
   * Write one member's in-app row and send its push, through their category
   * switch and quiet hours. Answers the row's id, or null when nothing was
   * written (the switch is off, or the quoted message was deleted meanwhile),
   * so a caller can fold later news into the same row (#7559).
   */
  async notifyUser(
    userId: string,
    chapterId: string,
    sent: NotifyPayload,
  ): Promise<string | null> {
    let payload = cleanText(sent);
    const category = payload.category ?? 'default';
    const priority = payload.priority ?? 'NORMAL';

    // URGENT outranks the member's category preference — for the in-app row
    // below as well as the push. A member must not be able to mute a chapter
    // emergency from a settings screen: `announcements` and the president's
    // subscription-status alert are URGENT precisely because they are not
    // optional. Suppressing the row would be the same failure in a slower
    // form, leaving no trace of the broadcast anywhere. Quiet hours already
    // exempt URGENT immediately below; this gate was the outlier.
    //
    // The lookup is gated rather than reordered so neither path pays for the
    // other: URGENT skips the preference read entirely, and a suppressed
    // category still returns before the `user_settings` read.
    if (isMemberSwitchable(category, priority)) {
      const pref = await this.preferenceRepo.findByUserChapterCategory(
        userId,
        chapterId,
        category,
      );
      if (pref && !pref.is_enabled) {
        return null;
      }
    }

    const settings = await this.settingsRepo.findByUser(userId);
    let effectivePriority = priority;
    if (effectivePriority !== 'URGENT' && this.isQuieted(settings, userId)) {
      effectivePriority = 'SILENT';
    }

    payload = payloadFor(payload, userId, settings);

    const notification = await this.notificationRepo.create(
      inAppRow(userId, chapterId, payload, effectivePriority),
    );
    // The message this row quotes was deleted while it was being sent (#4418):
    // the database dropped the row, and the push would carry the same words.
    if (!notification) return null;

    // Push is best-effort, and the token lookup is part of it. Once the
    // notification row above is committed the user *has* been notified in
    // app, so nothing after this point may throw out of `notifyUser` — a
    // caller that retried on a token-lookup blip would write a second
    // notification row for the same event. That matters for the scheduled
    // reminder sweeps, which release their dispatch claim and retry when a
    // delivery reports failure.
    try {
      const pushTokens = tokensThatOpen(
        payload,
        await this.pushTokenRepo.findByUser(userId),
      );
      await this.sendPushAndPrune(
        pushTokens,
        notification.id,
        chapterId,
        payload,
        effectivePriority,
        category,
      );
    } catch (err) {
      // The provider reports its own transport failures, and a failed prune
      // is caught below, so what lands here is the token lookup. `error`: a
      // lookup that keeps failing sends no push to anyone, and nothing
      // retries one (#4096).
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'notify-user-push-tokens-read',
        message: `Push delivery failed for user ${userId}`,
        error: err,
      });
    }
    return notification.id;
  }

  /**
   * Fold later news into a row this member already has (#7559): a new title,
   * the person it is now from, unread again and moved to the top of the list
   * (its `created_at` is now), without another push. A
   * desktop app raises its banner on a new row, never an updated one, so this
   * pings nobody. Answers whether the row was still there to fold into.
   */
  async foldIntoRow(
    id: string,
    userId: string,
    chapterId: string,
    fold: { title: string; data: Record<string, unknown> },
  ): Promise<boolean> {
    const row = await this.notificationRepo.findById(id, chapterId);
    if (!row || row.user_id !== userId) return false;
    await this.notificationRepo.update(id, userId, chapterId, {
      title: withoutObjectReplacement(fold.title).trim(),
      data: { ...(row.data ?? {}), ...fold.data },
      read_at: null,
      created_at: new Date().toISOString(),
    });
    return true;
  }

  /**
   * After an edit, give the in-app rows that quote the message its new text
   * (#4418), for the members in `readerIds` (who can read the channel now).
   * A row the push worker writes after this takes the edited text from the
   * database (`notifications_skip_deleted_message`).
   * Best-effort: the edit is the source of truth and has already landed, so a
   * failure here is reported, never thrown. A delete needs no call: a trigger
   * removes the rows with the message.
   */
  async rewriteChatMessagePreview(
    chapterId: string,
    messageId: string,
    preview: string,
    readerIds: readonly string[],
  ): Promise<void> {
    if (readerIds.length === 0) return;
    try {
      await this.notificationRepo.rewriteChatMessageBody(
        chapterId,
        messageId,
        preview,
        readerIds,
      );
    } catch (err) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'notification-rewrite-edited-chat-message',
        message: `Could not rewrite the notifications for edited message ${messageId}`,
        error: err,
      });
    }
  }

  /**
   * The zone `userId`'s clock reads in (see {@link recipientTimeZone}), or null
   * when they have none or the read fails. For a sender whose zone stands in
   * for a recipient who has never reported one: chapter members share a
   * campus, so the person who scheduled an event is the best guess for it.
   *
   * A failed read is reported, not only swallowed: a recurring series' legacy
   * token saved by a request with no usable `x-time-zone` is stepped in this
   * zone and its meetings are stored (#4505, #4746), so a read that failed
   * leaves rows a DST change moves, and the report says why.
   */
  async timeZoneFor(userId: string): Promise<string | null> {
    try {
      return recipientTimeZone(await this.settingsRepo.findByUser(userId));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'notification-time-zone-read',
        message: `Reading the time zone of ${userId} failed; carrying on without one.`,
        error,
      });
      return null;
    }
  }

  /**
   * The zone each of `userIds` reads their clock in ({@link recipientTimeZone}),
   * from one batched settings read. A member with no settings row, or none
   * reported, maps to null. A failed read throws: the daily reminder sweeps
   * (#4788) would rather skip a tick, and retry on the next hourly one, than
   * guess a zone and wake a member at the wrong hour.
   */
  async timeZonesFor(
    userIds: readonly string[],
  ): Promise<Map<string, string | null>> {
    const unique = [...new Set(userIds)];
    const rows = await this.settingsRepo.findByUserIds(unique);
    const byUser = new Map(rows.map((row) => [row.user_id, row]));
    return new Map(
      unique.map((id) => [id, recipientTimeZone(byUser.get(id) ?? null)]),
    );
  }

  /**
   * Notify every member of a chapter.
   *
   * There is no audience filter. Its one caller, chat's announcement
   * fan-out, dropped blockers through one; that path was deleted when the chat
   * push worker became the only chat push path (#2771), and the worker applies
   * `ChatBlockService.filterOutBlockers` itself. A caller whose audience
   * depends on a block, or on anything else this service does not own, belongs
   * on a per-recipient `notifyUser` loop, not here.
   */
  async notifyChapter(
    chapterId: string,
    payload: NotifyPayload,
  ): Promise<void> {
    const members = await this.memberRepo.findByChapter(chapterId);
    await this.notifyMembers(
      chapterId,
      members.map((member) => member.user_id),
      payload,
    );
  }

  /**
   * Notify a chosen set of a chapter's members, with the batched reads
   * `notifyChapter` uses (a few chunked queries, not ~4 per member). For a
   * caller that picks its own audience, such as an event announcement that
   * leaves out its creator and members its roles do not invite. The caller owns
   * that the ids are members of `chapterId`.
   */
  async notifyMembers(
    chapterId: string,
    memberUserIds: readonly string[],
    sent: NotifyPayload,
    options?: NotifyMembersOptions,
  ): Promise<NotifyMembersResult> {
    const payload = cleanText(sent);
    const userIds = [...new Set(memberUserIds)];
    if (userIds.length === 0) {
      return {
        insertedUserIds: [],
        preferenceSkippedUserIds: [],
        failedUserIds: [],
        failedChunks: [],
      };
    }

    const category = payload.category ?? 'default';
    const priority = payload.priority ?? 'NORMAL';
    const preferenceSkippedUserIds: string[] = [];
    const failedUserIds: string[] = [];
    const failedChunks: NotifyChunkFailure[] = [];

    let eligible = userIds;
    if (isMemberSwitchable(category, priority)) {
      const {
        rows: prefs,
        failedIds,
        failedChunks: prefFailedChunks,
      } = await this.loadInChunks(
        userIds,
        (chunk) =>
          this.preferenceRepo.findByUsersChapterCategory(
            chunk,
            chapterId,
            category,
          ),
        'preference lookup',
        chapterId,
      );
      failedUserIds.push(...failedIds);
      failedChunks.push(...prefFailedChunks);
      const skipped = new Set(failedIds);
      const disabled = new Set(
        prefs.filter((pref) => !pref.is_enabled).map((pref) => pref.user_id),
      );
      for (const id of userIds) {
        if (!skipped.has(id) && disabled.has(id)) {
          preferenceSkippedUserIds.push(id);
        }
      }
      eligible = userIds.filter((id) => !disabled.has(id) && !skipped.has(id));
      if (eligible.length === 0) {
        return {
          insertedUserIds: [],
          preferenceSkippedUserIds,
          failedUserIds,
          failedChunks,
        };
      }
    }

    // URGENT ignores quiet hours, so the settings read is only for NORMAL /
    // SILENT payloads, or for a personalized one that needs each recipient's
    // zone. `notifyUser` still reads settings for URGENT and then skips the
    // window — this path just does not pay for that lookup.
    //
    // Push tokens are prefetched alongside settings (or alongside `createMany`
    // for non-personalized URGENT) to eliminate a serial round-trip, then
    // filtered to `insertedUserIds` before calling `sendBatch`.
    const needsSettings = priority !== 'URGENT' || Boolean(payload.personalize);
    let settingsByUser = new Map<string, UserSettings>();
    let prefetchedTokens: PushToken[] | null = null;
    if (needsSettings) {
      const [settingsResult, tokenResult] = await Promise.all([
        this.loadInChunks(
          eligible,
          (chunk) => this.settingsRepo.findByUserIds(chunk),
          'settings lookup',
          chapterId,
        ),
        this.loadInChunks(
          eligible,
          (chunk) => this.pushTokenRepo.findByUserIds(chunk),
          'token lookup',
          chapterId,
        ),
      ]);
      failedUserIds.push(...settingsResult.failedIds);
      failedChunks.push(...settingsResult.failedChunks);
      const skipped = new Set(settingsResult.failedIds);
      eligible = eligible.filter((id) => !skipped.has(id));
      if (eligible.length === 0) {
        return {
          insertedUserIds: [],
          preferenceSkippedUserIds,
          failedUserIds,
          failedChunks,
        };
      }
      settingsByUser = new Map(
        settingsResult.rows.map((row) => [row.user_id, row]),
      );
      prefetchedTokens = tokenResult.rows;
    }

    const recipients: {
      userId: string;
      effectivePriority: NotifyPayload['priority'];
    }[] = eligible.map((userId) => {
      let effectivePriority = priority;
      if (
        effectivePriority !== 'URGENT' &&
        this.isQuieted(settingsByUser.get(userId) ?? null, userId)
      ) {
        effectivePriority = 'SILENT';
      }
      return { userId, effectivePriority };
    });

    const overridesByUser = options?.overridesByUser;
    const payloadByUser = new Map(
      recipients.map(({ userId }) => [
        userId,
        payloadFor(
          payload,
          userId,
          settingsByUser.get(userId) ?? null,
          overridesByUser?.get(userId),
        ),
      ]),
    );

    const created: Notification[] = [];
    let insertFailures = 0;
    const recipientChunks: (typeof recipients)[] = [];
    for (let i = 0; i < recipients.length; i += ID_CHUNK_SIZE) {
      recipientChunks.push(recipients.slice(i, i + ID_CHUNK_SIZE));
    }
    const insertPromise = Promise.allSettled(
      recipientChunks.map((chunk) =>
        this.notificationRepo.createMany(
          chunk.map(({ userId, effectivePriority }) =>
            inAppRow(
              userId,
              chapterId,
              payloadByUser.get(userId) ?? payload,
              effectivePriority ?? 'NORMAL',
            ),
          ),
        ),
      ),
    );
    let insertResults: PromiseSettledResult<Notification[]>[];
    let tokens: PushToken[];
    if (prefetchedTokens !== null) {
      insertResults = await insertPromise;
      tokens = prefetchedTokens;
    } else {
      const [settledInserts, tokenResult] = await Promise.all([
        insertPromise,
        this.loadInChunks(
          eligible,
          (chunk) => this.pushTokenRepo.findByUserIds(chunk),
          'token lookup',
          chapterId,
        ),
      ]);
      insertResults = settledInserts;
      tokens = tokenResult.rows;
    }
    for (let i = 0; i < insertResults.length; i++) {
      const result = insertResults[i];
      const chunk = recipientChunks[i];
      if (result.status === 'fulfilled') {
        created.push(...result.value);
      } else {
        insertFailures += chunk.length;
        failedUserIds.push(...chunk.map((recipient) => recipient.userId));
        failedChunks.push({ count: chunk.length, cause: result.reason });
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'chapter-notify-insert-failed',
          message: `Chapter notify insert failed for ${chunk.length} recipients in ${chapterId}`,
          error: result.reason,
        });
      }
    }

    if (insertFailures > 0) {
      this.logger.warn(
        `Chapter notify insert failed for ${insertFailures} of ${recipients.length} recipients in ${chapterId}`,
      );
    }

    const insertedUserIds = [
      ...new Set(created.map((notification) => notification.user_id)),
    ];
    if (created.length === 0) {
      return {
        insertedUserIds,
        preferenceSkippedUserIds,
        failedUserIds,
        failedChunks,
      };
    }

    const tokensByUser = new Map<string, PushToken[]>();
    for (const token of tokensThatOpen(payload, tokens)) {
      const list = tokensByUser.get(token.user_id);
      if (list) list.push(token);
      else tokensByUser.set(token.user_id, [token]);
    }

    const priorityByUser = new Map(
      recipients.map((recipient) => [
        recipient.userId,
        recipient.effectivePriority,
      ]),
    );

    const batchEntries: PushBatchEntry[] = [];
    for (const notification of created) {
      const userTokens = tokensByUser.get(notification.user_id) ?? [];
      if (userTokens.length === 0) continue;
      batchEntries.push({
        targets: userTokens.map((token) => ({
          token: token.token,
          // A row read before the column existed has no value: a no.
          drawsChatPushes: token.draws_chat_pushes === true,
        })),
        payload: this.buildPushPayload(
          notification.id,
          chapterId,
          payloadByUser.get(notification.user_id) ?? payload,
          priorityByUser.get(notification.user_id) ?? 'NORMAL',
          category,
        ),
      });
    }

    if (batchEntries.length > 0) {
      try {
        const { invalidTokens, accepted } =
          await this.pushProvider.sendBatch(batchEntries);
        await Promise.all([
          this.pruneInvalidTokens(invalidTokens),
          this.keepReceiptTickets(accepted, tokens),
        ]);
      } catch (err) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'chapter-notify-push-failed',
          message: `Chapter notify push failed for ${batchEntries.length} of ${created.length} recipients in ${chapterId}`,
          error: err,
        });
      }
    }

    return {
      insertedUserIds,
      preferenceSkippedUserIds,
      failedUserIds,
      failedChunks,
    };
  }

  private buildPushPayload(
    notificationId: string,
    chapterId: string,
    payload: NotifyPayload,
    priority: NotifyPayload['priority'],
    category: string,
  ): PushPayload {
    return {
      title: payload.title,
      body: payload.body,
      data: {
        ...payload.data,
        ...(payload.category ? { category: payload.category } : {}),
        notificationId,
        chapterId,
        ...(payload.chatMessageId ? { messageId: payload.chatMessageId } : {}),
      },
      priority,
      // Forwarded for delivery telemetry only — lets `push_delivery`
      // records be sliced by category (see the Expo provider).
      category,
      threadId: payload.threadId,
      categoryId: payload.categoryId,
      communication: payload.communication,
    };
  }

  private async pruneInvalidTokens(
    invalidTokens: readonly string[],
  ): Promise<void> {
    const uniqueTokens = [...new Set(invalidTokens)];
    if (uniqueTokens.length === 0) return;

    await Promise.all(
      uniqueTokens.map((token) =>
        this.pushTokenRepo.deleteByToken(token).catch((err) => {
          logThrowable(
            this.logger,
            'warn',
            'Failed to prune invalid push token',
            err,
          );
        }),
      ),
    );
  }

  /**
   * Expo send plus invalid-token prune. Shared by `notifyUser` and the
   * chapter-wide path so the payload shape (including `notificationId` and
   * the row's `chapterId`) cannot drift. Every push carries its row's chapter
   * because push tokens are per user, not per chapter: a tap from a chapter
   * that isn't the phone's active one switches to it first (#3805). Callers own the "push is best-effort" boundary: `notifyUser`
   * catches, `notifyChapter` counts rejections.
   *
   * Pruning stays in the application layer — the provider only classifies
   * Expo's response, it never touches `push_tokens` itself. Best-effort:
   * a delete failure must never read as "push delivery failed". Each
   * deletion catches its own rejection, so nothing here can actually reject
   * — `Promise.all` (not `allSettled`) says that plainly.
   */
  private async sendPushAndPrune(
    tokens: PushToken[],
    notificationId: string,
    chapterId: string,
    payload: NotifyPayload,
    priority: NotifyPayload['priority'],
    category: string,
  ): Promise<void> {
    if (tokens.length === 0) return;

    const { invalidTokens, accepted } = await this.pushProvider.sendToUser(
      tokens.map((token) => ({
        token: token.token,
        // A row read before the column existed has no value: a no.
        drawsChatPushes: token.draws_chat_pushes === true,
      })),
      this.buildPushPayload(
        notificationId,
        chapterId,
        payload,
        priority,
        category,
      ),
    );

    await Promise.all([
      this.pruneInvalidTokens(invalidTokens),
      this.keepReceiptTickets(accepted, tokens),
    ]);
  }

  /**
   * Keep each accepted push's ticket so the receipt sweep can read whether
   * Apple or Google took it (#1517). Best-effort, like the prune: a failed
   * write loses that push's receipt, never the push, so it never rejects.
   *
   * A ticket points at the token's `push_tokens` row, found among the rows
   * the push was sent to, rather than copying the token: deleting the row
   * deletes its tickets (#8049).
   */
  private async keepReceiptTickets(
    accepted: readonly AcceptedPush[],
    sentTo: readonly PushToken[],
  ): Promise<void> {
    if (accepted.length === 0) return;
    const idByToken = new Map(sentTo.map((row) => [row.token, row.id]));
    const tickets = accepted.flatMap(({ ticketId, token, category }) => {
      const pushTokenId = idByToken.get(token);
      return pushTokenId
        ? [{ ticket_id: ticketId, push_token_id: pushTokenId, category }]
        : [];
    });
    if (tickets.length === 0) return;
    try {
      await this.receiptTicketRepo.insertMany(tickets);
    } catch (err) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'push-receipt-ticket-write',
        message: `Failed to keep ${accepted.length} push receipt ticket(s); their receipts won't be read`,
        error: err,
      });
    }
  }

  /**
   * The receipt sweep (#1517), run every 15 minutes by `ScheduledJobsService`:
   * read the receipts of pushes sent 15 minutes to a day ago, page by page,
   * prune each device a receipt says is gone unless the phone registered it
   * again after the push, and drop every ticket that was read. Tickets past a
   * day, which Expo no longer keeps receipts for, are dropped unread and
   * reported, so a sweep that falls behind is heard. The provider reports
   * any other refusal to Sentry and writes the `push_receipt` record.
   */
  async sweepPushReceipts(
    now: Date,
  ): Promise<{ read: number; pruned: number; expired: number }> {
    const readyBefore = new Date(now.getTime() - PUSH_RECEIPT_DELAY_MS);
    const expiredBefore = new Date(
      now.getTime() - PUSH_RECEIPT_LIFE_MS,
    ).toISOString();

    const expired =
      await this.receiptTicketRepo.deleteSentBefore(expiredBefore);
    if (expired > 0) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'push-receipt-expired-unread',
        message: `push_receipt: ${expired} ticket(s) passed a day unread and were dropped; their receipts are lost`,
      });
    }

    let read = 0;
    let pruned = 0;
    let after: Pick<PushReceiptTicket, 'sent_at' | 'ticket_id'> | null = null;
    for (let page = 0; page < PUSH_RECEIPT_SWEEP_PAGES; page += 1) {
      const rows = await this.receiptTicketRepo.findPageSentBefore(
        expiredBefore,
        readyBefore.toISOString(),
        after,
        PUSH_RECEIPT_PAGE_SIZE,
      );
      if (rows.length === 0) break;

      const result = await this.pushProvider.checkReceipts(
        rows.map((row) => ({
          ticketId: row.ticket_id,
          category: row.category,
        })),
      );
      pruned += await this.pruneDeadDevices(rows, result.dead);
      await this.receiptTicketRepo.deleteByTicketIds(result.read);
      read += result.read.length;

      if (rows.length < PUSH_RECEIPT_PAGE_SIZE) break;
      after = rows[rows.length - 1];
    }
    return { read, pruned, expired };
  }

  /**
   * Prune each device a receipt said is gone, only when its row was last
   * registered before the push: a phone that registered again since (a
   * reinstall can bring back the same token) keeps its row. One delete per
   * device, after its latest dead push; a failure is logged and the rest go
   * on. Answers how many devices were asked to be pruned.
   */
  private async pruneDeadDevices(
    rows: readonly PushReceiptTicket[],
    deadTicketIds: readonly string[],
  ): Promise<number> {
    if (deadTicketIds.length === 0) return 0;
    const dead = new Set(deadTicketIds);
    const lastDeadPush = new Map<string, string>();
    for (const row of rows) {
      if (!dead.has(row.ticket_id)) continue;
      const seen = lastDeadPush.get(row.push_token_id);
      if (!seen || Date.parse(row.sent_at) > Date.parse(seen)) {
        lastDeadPush.set(row.push_token_id, row.sent_at);
      }
    }
    for (const [id, sentAt] of lastDeadPush) {
      await this.pushTokenRepo
        .deleteIfRegisteredBefore(id, sentAt)
        .catch((err) => {
          logThrowable(
            this.logger,
            'warn',
            'Failed to prune a push token a receipt said is gone',
            err,
          );
        });
    }
    return lastDeadPush.size;
  }

  /**
   * One chunked `in (...)` lookup that isolates a failed 100-id page so the
   * rest of a chapter-wide send still runs. A rejection used to be per member
   * (and `notifyChapter` swallowed it); failing the whole roster because one
   * page 414'd or timed out would be a step backwards.
   */
  private async loadInChunks<T>(
    ids: string[],
    load: (chunk: string[]) => Promise<T[]>,
    label: string,
    chapterId: string,
  ): Promise<{
    rows: T[];
    failedIds: string[];
    failedChunks: NotifyChunkFailure[];
  }> {
    if (ids.length === 0) return { rows: [], failedIds: [], failedChunks: [] };

    const rows: T[] = [];
    const failedIds: string[] = [];
    const failedChunks: NotifyChunkFailure[] = [];
    const chunks = chunkIds(ids);
    const results = await Promise.allSettled(
      chunks.map((chunk) => load(chunk)),
    );
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const chunk = chunks[i];
      if (result.status === 'fulfilled') {
        rows.push(...result.value);
      } else {
        failedIds.push(...chunk);
        failedChunks.push({ count: chunk.length, cause: result.reason });
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'chapter-notify-chunk-lookup-failed',
          message: `Chapter notify ${label} failed for ${chunk.length} recipients in ${chapterId}`,
          error: result.reason,
          tags: { lookup: label },
        });
      }
    }
    if (failedIds.length > 0) {
      this.logger.warn(
        `Chapter notify ${label} failed for ${failedIds.length} of ${ids.length} recipients in ${chapterId}`,
      );
    }
    return { rows, failedIds, failedChunks };
  }

  /**
   * Whether a non-URGENT push to this member goes out SILENT: Do Not Disturb is
   * on, or they are inside their quiet-hours window.
   */
  private isQuieted(settings: UserSettings | null, userId: string): boolean {
    return (
      isDoNotDisturb(settings, new Date()) ||
      this.isInQuietHours(settings, userId)
    );
  }

  private isInQuietHours(
    settings: UserSettings | null,
    userId: string,
  ): boolean {
    if (!settings?.quiet_hours_start || !settings?.quiet_hours_end) {
      return false;
    }

    // `||`, not `??`: a blank stored zone means "unset", not "invalid". Rows
    // written before the field was validated can hold `''`, and `??` would send
    // that through the formatter to throw and warn on every single delivery.
    const tz = settings.quiet_hours_tz || 'UTC';
    const now = new Date();
    const formatter = this.resolveQuietHoursFormatter(tz, userId);
    if (!formatter) {
      return false;
    }
    const parts = formatter.formatToParts(now);
    const hour =
      parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10) % 24;
    const minute = parseInt(
      parts.find((p) => p.type === 'minute')?.value ?? '0',
      10,
    );
    const currentMinutes = hour * 60 + minute;

    const [startH, startM] = settings.quiet_hours_start
      .split(':')
      .map((s) => parseInt(s, 10));
    const [endH, endM] = settings.quiet_hours_end
      .split(':')
      .map((s) => parseInt(s, 10));
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;

    if (startMinutes > endMinutes) {
      return currentMinutes >= startMinutes || currentMinutes < endMinutes;
    }
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }

  /**
   * `Intl.DateTimeFormat` throws `RangeError` on an unknown IANA zone, and this
   * runs *before* the notification row is written — so an uncaught throw costs
   * the member the push **and** the in-app row. `notifyUser` would surface that
   * as a thrown delivery; the chapter-wide path evaluates the same helper in
   * memory over batched `user_settings` rows, and used to hide the same throw
   * behind `Promise.allSettled`. Rows predating the `quiet_hours_tz` DTO
   * validation can still carry such a zone, so degrade instead of throwing: a
   * time-shifted quiet window is a far smaller failure than a member whose
   * notifications simply stop.
   *
   * Returns `null` only when the runtime cannot resolve `UTC` either — an ICU
   * build that can't do zones at all. Quiet hours are then skipped rather than
   * costing the member the notification, keeping this method total.
   *
   * The warning is emitted after the fallback resolves, once per (user, zone)
   * per process — see the comments inline.
   */
  private resolveQuietHoursFormatter(
    tz: string,
    userId: string,
  ): Intl.DateTimeFormat | null {
    const options: Intl.DateTimeFormatOptions = {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    };

    try {
      return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: tz });
    } catch {
      // Fall through — the zone is unusable; report it once we know what we
      // actually fell back to, so the log never claims a UTC fallback that
      // itself failed.
    }

    let fallback: Intl.DateTimeFormat | null = null;
    try {
      fallback = new Intl.DateTimeFormat('en-CA', {
        ...options,
        timeZone: 'UTC',
      });
    } catch {
      fallback = null;
    }

    // The offending row cannot repair itself, and this runs per recipient. A
    // chapter-wide send still evaluates it in memory once per affected member.
    // Warn once per (user, zone) per process so the signal survives without
    // becoming the noise that hides the next problem.
    const warnKey = `${userId}:${tz}`;
    if (!this.warnedQuietHoursZones.has(warnKey)) {
      this.warnedQuietHoursZones.add(warnKey);
      const safeTz = summarizeForLog(tz);
      this.logger.warn(
        fallback
          ? `Invalid quiet_hours_tz ${safeTz} for user ${userId} — falling back to UTC`
          : `Invalid quiet_hours_tz ${safeTz} for user ${userId} and this runtime cannot resolve UTC — skipping quiet-hours enforcement`,
      );
    }

    return fallback;
  }

  /**
   * The caller's in-app history in this chapter, without the chat rows of a
   * member they have blocked here (#2715).
   *
   * The push worker writes no row for a member who had already blocked the
   * sender (`ChatBlockService.filterOutBlockers`). This covers the rows written
   * before the block, so the history agrees with the thread, which tombstones
   * the same messages. It is read-time, like every other masked surface, so an
   * unblock brings the rows back. A chat row written before the worker recorded
   * its sender is withheld from anyone with a block in the chapter; the
   * repository's filter says why. Non-chat rows are not chat and stay (#2498).
   *
   * The block list read throws on failure, and the throw is not caught: a list
   * that can't be read is not an empty list, and serving the unfiltered history
   * would hand back the very text the block hides.
   *
   * A row about a conversation between chapters is served only while the
   * caller still has the place it came to them for, because an officer whose
   * term ended may no longer read what the other chapters wrote. The rows read
   * are filtered, not only the query: the first screen's rows arrive from a
   * read that knows nothing of this (`readFirstScreenEarly`).
   */
  async listNotifications(
    userId: string,
    chapterId: string,
    options?: { limit?: number },
  ): Promise<Notification[]> {
    const limit = clampListLimit(options?.limit);
    const blocked = await this.chatBlocks.listBlockedUserIds(chapterId, userId);
    const page = {
      limit,
      ...(blocked.length > 0 ? { withholdChatFrom: blocked } : {}),
    };
    const rows = await this.notificationRepo.findByUser(
      userId,
      chapterId,
      page,
    );
    if (!rows.some(isBetweenNotice)) return rows;

    const places = await this.betweenPlaces(userId, chapterId);
    const shown = rows.filter((row) => showsBetweenNotice(row, places));
    const chatRows = rows.filter((row) => screenOf(row) === 'chat').length;
    if (shown.length === rows.length || chatRows < limit) return shown;
    // The rows left out filled the page, and older ones may be waiting behind
    // them, so it is read again without them.
    const again = await this.notificationRepo.findByUser(userId, chapterId, {
      ...page,
      between: {
        places: places.seats.map(({ channel }) => ({
          channelId: channel.id,
          since: channel.seat.since,
        })),
        requests: places.requests.slice(0, limit),
        withholdFrom: places.blocked,
      },
    });
    return again.filter((row) => showsBetweenNotice(row, places));
  }

  /**
   * Every place the caller has between chapters for this one, the requests
   * that wait for them in it, and whose words they don't see there: a block
   * made in any chapter counts. Every read throws, as the block list above does.
   */
  private async betweenPlaces(
    userId: string,
    chapterId: string,
  ): Promise<BetweenPlaces> {
    const [seats, requests] = await Promise.all([
      this.shared.findSeats(userId, chapterId),
      this.shared.findRequestsReceived(chapterId, userId),
    ]);
    return {
      seats,
      requests: requests.map(({ id }) => id),
      blocked: seats[0]
        ? await this.chatBlocks.blockedIn(seats[0].channel, chapterId, userId)
        : [],
    };
  }

  async markNotificationRead(
    id: string,
    userId: string,
    chapterId: string,
  ): Promise<Notification> {
    const existing = await this.notificationRepo.findById(id, chapterId);
    if (!existing || existing.user_id !== userId) {
      throw new NotFoundError('Notification not found');
    }
    // A client can still hold the id of a chat row the list now withholds (it
    // was read before the block), and marking it read must not hand its text
    // back. Read before the write, so an unreadable list changes nothing.
    const blocked = await this.chatBlocks.listBlockedUserIds(chapterId, userId);
    const shown =
      !isWithheldChatRow(existing, blocked) &&
      (!isBetweenNotice(existing) ||
        showsBetweenNotice(
          existing,
          await this.betweenPlaces(userId, chapterId),
        ));
    const updated = await this.notificationRepo.markRead(id, userId, chapterId);
    return shown ? updated : { ...updated, title: '', body: '' };
  }

  /**
   * Clear the member's chat notifications for a channel they have just read
   * (#3788).
   *
   * A chat push writes a `notifications` row, but the member usually reads
   * the message by opening the channel, not by tapping that row, so the row
   * stayed unread in the inbox long after the messages were seen. Rows
   * created after `readThrough` are left alone: they are about messages the
   * read did not cover.
   */
  async markChatChannelNotificationsRead(
    userId: string,
    chapterId: string,
    channelId: string,
    readThrough: string,
    threadRootId?: string,
  ): Promise<void> {
    await this.notificationRepo.markChatChannelRead(
      userId,
      chapterId,
      channelId,
      readThrough,
      threadRootId,
    );
  }

  /**
   * Clear what told the member of a request between chapters, once they have
   * opened it. Never throws: the request is open either way.
   */
  async markRequestNotificationRead(
    userId: string,
    chapterId: string,
    requestId: string,
  ): Promise<void> {
    try {
      await this.notificationRepo.markRequestRead(userId, chapterId, requestId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'shared-request-notice-read',
        message: 'Could not mark the notification for a request read',
        error,
      });
    }
  }

  /**
   * Mark the member's unread notifications in this chapter read in one write
   * (#3929): all of them for "Mark all read", or only the rows that point at
   * `screens` once the member has opened one of those screens, or only the
   * rows `ids` names: one inbox entry's, when it is opened (#3948). Rows created
   * after this call began stay unread. Answers with the stamp it wrote, so a
   * client can put the same instant in its cache.
   */
  async markNotificationsRead(
    userId: string,
    chapterId: string,
    options?: { screens?: readonly string[]; ids?: readonly string[] },
  ): Promise<{ read_at: string; updated: number }> {
    const readAt = new Date().toISOString();
    const screens = options?.screens?.length
      ? [...new Set(options.screens)]
      : undefined;
    const ids = options?.ids?.length ? [...new Set(options.ids)] : undefined;
    const updated = await this.notificationRepo.markAllRead(
      userId,
      chapterId,
      readAt,
      screens,
      ids,
    );
    return { read_at: readAt, updated };
  }

  /**
   * Take back what a task's Mark done told members (#5732): the completion
   * was reopened (taken back, sent back, or handed to someone else), so the
   * review row its creator got and the "finished" rows its followers got go
   * from their lists. A push already on a lock screen can't be recalled; the
   * row it opens can. Never throws: the write it follows has already landed.
   */
  async retractTaskCompletion(
    chapterId: string,
    taskId: string,
  ): Promise<void> {
    try {
      await this.notificationRepo.deleteTaskCompletionRows(chapterId, taskId);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-completion-retract',
        message: `could not clear the completion rows for task ${taskId}`,
        error,
      });
    }
  }

  /**
   * Clear notifications from the member's list (#3948): the rows named, if
   * they are the caller's in this chapter, and with `conversation` the rest
   * of that conversation's rows up to now too, so a cleared entry doesn't
   * come back with rows past the page the client listed or read rows its
   * Unread filter hid. A clear is a delete, with no archive to restore from.
   */
  async clearNotifications(
    userId: string,
    chapterId: string,
    ids: readonly string[],
    conversation?: { channelId: string; threadRootId?: string },
  ): Promise<{ cleared: number }> {
    const through = new Date().toISOString();
    let cleared = await this.notificationRepo.deleteMany(userId, chapterId, [
      ...new Set(ids),
    ]);
    if (conversation) {
      cleared += await this.notificationRepo.deleteConversation(
        userId,
        chapterId,
        conversation,
        through,
      );
    }
    return { cleared };
  }

  async registerPushToken(
    userId: string,
    token: string,
    phone: RegisteredPhone = {},
  ): Promise<PushToken> {
    const {
      deviceName,
      notificationsEnabled,
      drawsChatPushes = false,
      opensSharedChats = false,
      opensSharedDirect = false,
      opens = [],
    } = phone;
    const existing = await this.pushTokenRepo.findByToken(token);
    if (existing) {
      if (existing.user_id === userId) {
        // A phone re-registers its unchanged token on every launch, so each
        // one stamps `last_registered_at`, which the cap below ranks by. The
        // phone also sends its platform label every time (#4563), so a row
        // stored before it did gets one, and an OS update refreshes it. An
        // absent label never clears a stored one, and a row deleted since
        // the read above returns as read, as it did before labels.
        const updated = await this.pushTokenRepo.markRegistered(
          existing.id,
          userId,
          {
            last_registered_at: new Date().toISOString(),
            ...(deviceName && existing.device_name !== deviceName
              ? { device_name: deviceName }
              : {}),
            // What the phone's push switch reads now (officers' Directory
            // "Phone app" filter). Absent from an older build, which leaves
            // the stored value as it was.
            ...(notificationsEnabled !== undefined
              ? { notifications_enabled: notificationsEnabled }
              : {}),
            // Whether this build draws chat pushes itself (#6035). Unlike the
            // switch above, an absent answer is a no: it decides the shape of
            // every chat push, and a `true` left from another build would send
            // pushes this one can't show in the background.
            draws_chat_pushes: drawsChatPushes,
            // What it can open between chapters, by the same rule: a yes left
            // from another build would push it something it can't.
            opens_shared_chats: opensSharedChats,
            opens_shared_direct: opensSharedDirect,
            opens,
          },
        );
        return updated ?? existing;
      }
      // The same phone signed in to another account: the token follows
      // whoever registered it last. Logged (no token, no device name) so a
      // move nobody made on purpose can be traced.
      this.logger.warn(
        JSON.stringify({
          event: 'push_token_moved',
          from_user_id: existing.user_id,
          to_user_id: userId,
        }),
      );
      await this.pushTokenRepo.deleteByToken(token);
    }

    const created = await this.pushTokenRepo.create({
      user_id: userId,
      token,
      device_name: deviceName ?? null,
      notifications_enabled: notificationsEnabled ?? null,
      draws_chat_pushes: drawsChatPushes,
      opens_shared_chats: opensSharedChats,
      opens_shared_direct: opensSharedDirect,
      opens,
    });
    try {
      await this.dropOldestPushTokens(userId);
    } catch (err) {
      // The new row is stored and will receive pushes; a failed trim leaves
      // the member over the cap until their next register, which is no reason
      // to tell the phone its registration failed. No token in the log.
      this.logger.warn(
        JSON.stringify({
          event: 'push_token_cap_failed',
          user_id: userId,
          error: err instanceof Error ? err.name : 'unknown',
        }),
      );
    }
    return created;
  }

  /**
   * A member keeps at most `MAX_PUSH_TOKENS_PER_USER` devices. A reinstall or
   * a new phone registers a new token while the old one lingers until Expo
   * reports it gone, so past the cap the ones registered longest ago go: every
   * push fans out to each stored token, and an account can't pile up rows
   * without end. A phone in use re-registers on every launch, so it ranks by
   * its last launch, not by when its token was first stored.
   */
  private async dropOldestPushTokens(userId: string): Promise<void> {
    const tokens = await this.pushTokenRepo.findByUser(userId);
    if (tokens.length <= MAX_PUSH_TOKENS_PER_USER) return;
    const oldest = [...tokens]
      .sort(
        (a, b) =>
          Date.parse(b.last_registered_at) - Date.parse(a.last_registered_at),
      )
      .slice(MAX_PUSH_TOKENS_PER_USER);
    for (const row of oldest) {
      await this.pushTokenRepo.delete(row.id, userId);
    }
  }

  async removePushToken(id: string, userId: string): Promise<void> {
    const existing = await this.pushTokenRepo.findById(id);
    if (!existing || existing.user_id !== userId) {
      throw new NotFoundError('Push token not found');
    }
    await this.pushTokenRepo.delete(id, userId);
  }

  async getPreferences(
    userId: string,
    chapterId: string,
  ): Promise<NotificationPreference[]> {
    await this.assertChapterMembership(userId, chapterId);
    return this.preferenceRepo.findByUserAndChapter(userId, chapterId);
  }

  async updatePreference(
    userId: string,
    chapterId: string,
    category: string,
    isEnabled: boolean,
  ): Promise<NotificationPreference> {
    await this.assertChapterMembership(userId, chapterId);
    return this.preferenceRepo.upsert({
      user_id: userId,
      chapter_id: chapterId,
      category,
      is_enabled: isEnabled,
    });
  }

  /**
   * Enforce the multi-tenancy invariant on chapter-scoped preference access:
   * a user may only read or write notification preferences for a chapter they
   * are an active member of. The chapter here comes from the request query/body
   * rather than the resolved active chapter, so it must be verified explicitly.
   *
   * Any tenant kind (#5933, settling #5925's review note): a council's
   * members get its notifications as a chapter's do, so they keep
   * preferences there too. Membership is the boundary, as `ChapterGuard`'s
   * is; there is no chapter-only feature behind a preference to keep from a
   * council.
   */
  private async assertChapterMembership(
    userId: string,
    chapterId: string,
  ): Promise<void> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) {
      throw new NotAllowedError('You are not a member of this chapter');
    }
  }

  /**
   * Never `null`. It used to be, for a member with no row, and Nest sends `null`
   * as an empty body: `openapi-fetch` read that as `data: undefined`, which
   * TanStack Query refuses, so both clients showed their error state to every
   * member who had never saved (#2885). `findByUser` throws on a failed read, so
   * a `null` here is only ever "no row", and the defaults cannot mask an outage.
   */
  async getSettings(userId: string): Promise<UserSettingsValues> {
    const row = await this.settingsRepo.findByUser(userId);
    return row ? toUserSettingsValues(row) : { ...USER_SETTINGS_DEFAULTS };
  }

  async updateSettings(
    userId: string,
    data: Partial<
      Pick<
        UserSettings,
        | 'quiet_hours_start'
        | 'quiet_hours_end'
        | 'quiet_hours_tz'
        | 'theme'
        | 'status'
        | 'status_expires_at'
        | 'custom_status'
        | 'custom_status_expires_at'
        | 'read_receipts'
        | 'autoplay_gifs'
        | 'shape'
        | 'desktop_app_windows'
        | 'desktop_app_mac'
      >
    > & {
      desktop_app_version?: string | null;
      desktop_app_platform?: 'windows' | 'mac' | 'linux' | null;
    },
  ): Promise<UserSettingsValues> {
    const now = new Date();

    // Only what the PATCH names is written (#3845, #3924): `undefined` means
    // "not supplied" and leaves the stored value alone, `null` means "clear
    // this". The repository's upsert then touches no other column, so a save
    // from one device cannot write back a value another device changed after
    // this request began. Test the VALUE, not key presence: class-transformer
    // can materialize a declared DTO property as an own key set to undefined,
    // and keying on presence once made a theme-only PATCH wipe the member's
    // whole quiet-hours window.
    const write: Partial<UserSettingsValues> &
      Pick<
        UserSettings,
        'desktop_app_version' | 'desktop_app_platform' | 'desktop_app_seen_at'
      > = {};
    for (const field of [
      'quiet_hours_start',
      'quiet_hours_end',
      'quiet_hours_tz',
    ] as const) {
      if (data[field] !== undefined) write[field] = data[field] ?? null;
    }
    // `!= null`: the DTO's `@IsOptional` lets `theme: null` through, and the
    // column is NOT NULL, so null means "not supplied" here, never a clear.
    if (data.theme != null) write.theme = data.theme;
    // The same for the read-receipts switch: NOT NULL, so null is not a clear.
    if (data.read_receipts != null) write.read_receipts = data.read_receipts;
    if (data.autoplay_gifs != null) write.autoplay_gifs = data.autoplay_gifs;
    // The density (#7947; #6720): NOT NULL too.
    if (data.shape != null) write.shape = data.shape;
    if (data.desktop_app_windows != null) {
      write.desktop_app_windows = data.desktop_app_windows;
    }
    if (data.desktop_app_mac != null) {
      write.desktop_app_mac = data.desktop_app_mac;
    }
    // The copy the member is running, for counting installs (#6614). A
    // version without its kind of computer, or the reverse, counts nothing.
    if (data.desktop_app_version != null || data.desktop_app_platform != null) {
      if (
        data.desktop_app_version == null ||
        data.desktop_app_platform == null
      ) {
        throw new InvalidInputError(
          'desktop_app_version and desktop_app_platform are accepted only together',
        );
      }
      write.desktop_app_version = data.desktop_app_version;
      write.desktop_app_platform = data.desktop_app_platform;
      write.desktop_app_seen_at = now.toISOString();
    }

    // A status and its end time are one choice: picking a status replaces the
    // old end time, so switching from "DND for 1 hour" to Invisible does not
    // end Invisible an hour later. An end time alone has no status to attach
    // to, so it is refused rather than guessed at; a null one alone asks for
    // nothing and is ignored, so it cannot fail the save's other edits. The
    // same holds for the custom line and its end time.
    if (data.status !== undefined && data.status !== null) {
      write.status = data.status;
      write.status_expires_at =
        data.status === 'online' ? null : (data.status_expires_at ?? null);
      assertFutureExpiry('status_expires_at', write.status_expires_at, now);
    } else if (data.status_expires_at != null) {
      throw new InvalidInputError(
        'status_expires_at is accepted only together with status',
      );
    }

    if (data.custom_status !== undefined) {
      write.custom_status = data.custom_status ?? null;
      write.custom_status_expires_at =
        write.custom_status === null
          ? null
          : (data.custom_status_expires_at ?? null);
      assertFutureExpiry(
        'custom_status_expires_at',
        write.custom_status_expires_at,
        now,
      );
    } else if (data.custom_status_expires_at != null) {
      throw new InvalidInputError(
        'custom_status_expires_at is accepted only together with custom_status',
      );
    }

    const saved = await this.settingsRepo.upsert({ user_id: userId, ...write });
    return toUserSettingsValues(saved, now);
  }
}
