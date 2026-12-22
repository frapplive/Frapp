import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  rushSignupsCardFallback,
  type RushSignupsCardPayload,
} from '@repo/validation';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import { RUSH_NOTIFICATION_CATEGORY } from '#domain/constants/rush';
import { ServerError } from '#domain/errors/domain-error';
import { localDateIn, zonedTimeToUtc } from '#domain/utils/zoned-time';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { NotificationService } from './notification.service';
import { DEFAULT_PUSH_TIME_ZONE } from './push-copy';
import { RbacService } from './rbac.service';
import { RushSettingsService } from './rush-settings.service';

/**
 * Where a tap on "Recruitment cards stopped" goes. No app opens it yet
 * (#8526). Not `rush`, which would open the pipeline and mark this read
 * there.
 */
export const RUSH_SETTINGS_NOTIFICATION_SCREEN = 'rush_settings';

/** The card's idempotency key: one a day in a channel, whoever signs up first. */
export function rushSignupsCardKey(day: string): string {
  return `rush-signups:${day}`;
}

/**
 * The day's sign-ups card in the chapter's card channel (#5985,
 * `spec/behavior/ifc-recruitment.md` § What a submission does, 5): one
 * `rush_signups` message a day, however many people sign up.
 *
 * **It holds the day, and nobody's name.** Each reader's app fills it from
 * their own recruitment read, so a prospect who deletes their information is
 * gone from it, and a reader who loses `rush:view` stops seeing anyone.
 *
 * The channel's privacy rule is checked at every sign-up, since roles and see
 * lists change after the pick (`RushSettingsService.cardChannelCheck`); when
 * it no longer holds nothing is posted, and `rush:manage` holders are told
 * once. Written straight to the table as Frapp's (`SYSTEM_SENDER_ID`), as the
 * poll and Ask notices are: `ChatSendService.sendMessage` refuses the system as a
 * poster.
 */
@Injectable()
export class RushSignupsCardService {
  private readonly logger = new Logger(RushSignupsCardService.name);

  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messages: IChatMessageRepository,
    private readonly settings: RushSettingsService,
    private readonly notifications: NotificationService,
    private readonly rbac: RbacService,
  ) {}

  /**
   * Puts a sign-up made at `at` on its day's card, posting the card if it's
   * the day's first. Never throws: the sign-up stands without it.
   */
  async addSignUp(chapterId: string, at: Date): Promise<void> {
    try {
      const check = await this.settings.cardChannelCheck(chapterId);
      if (check.status === 'postable') {
        await this.post(check.channel.id, check.readerIds, at);
      } else if (check.status === 'not_private') {
        await this.warn(chapterId, check.channel);
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'rush-signups-card',
        message: `Could not put a sign-up on chapter ${chapterId}'s card`,
        error,
      });
    }
  }

  private async post(
    channelId: string,
    readerIds: readonly string[],
    at: Date,
  ): Promise<void> {
    const payload = dayOf(at, await this.zoneOf(readerIds));
    const key = rushSignupsCardKey(payload.day);
    const outcome = await this.messages.insertIdempotent({
      channel_id: channelId,
      sender_id: SYSTEM_SENDER_ID,
      type: 'TEXT',
      kind: 'rush_signups',
      content: rushSignupsCardFallback(payload.day),
      payload: { ...payload },
      client_message_id: key,
    });
    if (outcome === 'inserted') return;
    // The write is what reaches a card already on screen. One a moderator
    // deleted stays deleted, and tomorrow's is posted as usual.
    const card = await this.messages.findByClientMessageId(
      channelId,
      SYSTEM_SENDER_ID,
      key,
    );
    if (card) {
      await this.messages.updateIfLive(card.id, { payload: { ...payload } });
    }
  }

  /**
   * Tells `rush:manage` holders, once per pick, that the channel stopped being
   * private enough. The mark is claimed first, so two sign-ups at once send
   * one notice, and given back when it reached nobody (`notifyMembers` says
   * so in its result; it doesn't throw), so the next sign-up tries again. The
   * bid card's check is the same one, so both kinds of card stop.
   *
   * The channel isn't named: it can be one a manager can't read.
   */
  private async warn(chapterId: string, channel: ChatChannel): Promise<void> {
    if (!(await this.settings.claimCardChannelWarning(chapterId, channel.id))) {
      return;
    }
    let sent = false;
    try {
      const managers = (await this.rbac.getChapterMemberAccess(chapterId))
        .filter(
          ({ permissions }) =>
            permissions.has(WILDCARD) ||
            permissions.has(SystemPermissions.RUSH_MANAGE),
        )
        .map(({ user_id }) => user_id);
      if (managers.length === 0) return;
      const told = await this.notifications.notifyMembers(chapterId, managers, {
        title: 'Recruitment cards stopped',
        body: "Someone who can read the recruitment card channel can't open recruitment, so sign-ups and bids are no longer posted there.",
        priority: 'NORMAL',
        category: RUSH_NOTIFICATION_CATEGORY,
        data: { target: { screen: RUSH_SETTINGS_NOTIFICATION_SCREEN } },
      });
      sent = told.insertedUserIds.length > 0;
    } finally {
      if (!sent) {
        await this.settings.releaseCardChannelWarning(chapterId, channel.id);
      }
    }
  }

  /**
   * The zone most of the channel's readers are in, so its day is theirs; a
   * tie goes to the first by name, so the day doesn't move between two
   * sign-ups. The push default when nobody has reported one.
   */
  private async zoneOf(readerIds: readonly string[]): Promise<string> {
    const zones = await this.notifications.timeZonesFor(readerIds);
    const counts = new Map<string, number>();
    for (const zone of zones.values()) {
      if (zone) counts.set(zone, (counts.get(zone) ?? 0) + 1);
    }
    const [top] = [...counts].sort(
      ([a, m], [b, n]) => n - m || a.localeCompare(b),
    );
    return top?.[0] ?? DEFAULT_PUSH_TIME_ZONE;
  }
}

/** The card's payload for the day `at` falls on in `zone`. */
function dayOf(at: Date, zone: string): RushSignupsCardPayload {
  const day = localDateIn(at, zone);
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const midnight = (date: string): string => {
    const start = zonedTimeToUtc(date, '00:00', zone);
    if (!start) throw new ServerError(`Not a day: ${date}`);
    return start.toISOString();
  };
  return {
    day,
    starts_at: midnight(day),
    ends_at: midnight(next.toISOString().slice(0, 10)),
    newest_at: at.toISOString(),
  };
}
