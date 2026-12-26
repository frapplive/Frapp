import { Inject, Injectable } from '@nestjs/common';
import type { ChatMessage } from '#domain/entities/chat.entity';
import {
  CHAT_MESSAGE_REPOSITORY,
  type IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  EVENT_REPOSITORY,
  type IEventRepository,
} from '#domain/repositories/event.repository.interface';
import { isCardClosed } from '#domain/utils/card-closing';
import {
  findTimeOption,
  isFindTimeScheduled,
} from '#domain/utils/find-time-card-rules';
import { loadOrganizedCard } from './card-close';
import { ChannelAccessService } from './channel-access.service';
import { assertModuleEnabled, type EnabledModules } from './module-gate';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

const SCHEDULE_COPY = {
  deleted: 'Cannot schedule a deleted Find a time',
  forbidden:
    'Only the organizer or a member who manages channels can schedule it',
  malformed: 'Malformed Find a time card',
};

const ALREADY_SCHEDULED = 'This Find a time is already scheduled';

/**
 * Scheduling a Find a time card (#6335): the organizer picked one of its
 * proposed times and made it into an event, and this records which.
 *
 * The event is made through the events route as any other (so its own
 * permissions, invitations and event card apply), and the client then links
 * it here. Linking stamps the card with `scheduled_option_id` and `event_id`,
 * and closes it if it was still open, so nobody changes their answers under a
 * decision already made. Every open card redraws from the Realtime UPDATE.
 *
 * A card can make its event by itself once answers are in, or ask for it
 * (#9181): that is `FindTimeEndingService`, and this is the organizer making
 * it by hand, before then or after being asked.
 */
@Injectable()
export class ChatFindTimeService {
  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(EVENT_REPOSITORY)
    private readonly eventRepo: IEventRepository,
    private readonly channelAccess: ChannelAccessService,
  ) {}

  /**
   * Link `eventId` to the card as the event made for `optionId`. Who may is
   * Close's rule, from the same checks (`loadOrganizedCard`): the card's
   * creator, whatever their permissions now, or a `channels:manage` holder.
   * It is the Events module's, frozen with it as answering is. A card already
   * scheduled is a 409, decided again in the write so two Schedules at once
   * can't both link; the event must be in this chapter and made by the
   * caller, so a card can't be pointed at someone else's event.
   */
  async schedule(
    messageId: string,
    chapterId: string,
    userId: string,
    input: { option_id: string; event_id: string },
    canModerate: () => Promise<boolean> = () => Promise.resolve(false),
    enabledModules: EnabledModules = null,
  ): Promise<ChatMessage> {
    const { message, payload } = await loadOrganizedCard(
      { messageRepo: this.messageRepo, channelAccess: this.channelAccess },
      {
        messageId,
        chapterId,
        userId,
        copyFor: (kind) => (kind === 'find_time' ? SCHEDULE_COPY : null),
        notThisKind: 'Message is not a Find a time card',
        canModerate,
      },
    );
    assertModuleEnabled(enabledModules, 'events');
    if (isFindTimeScheduled(payload)) {
      throw new ConflictError(ALREADY_SCHEDULED);
    }
    if (!findTimeOption(payload, input.option_id)) {
      throw new InvalidInputError(`Invalid time: ${input.option_id}`);
    }
    const event = await this.eventRepo.findById(input.event_id, chapterId);
    if (!event) throw new NotFoundError('Event not found');
    if (event.created_by !== userId) {
      throw new NotAllowedError('Link an event you made for this Find a time');
    }

    // A card closed at its end time, or early, keeps that close as it was.
    const scheduled = await this.messageRepo.updateIfLiveAndUnscheduled(
      message.id,
      {
        payload: {
          ...payload,
          ...(isCardClosed(payload)
            ? {}
            : { closed_at: new Date().toISOString(), closed_by: userId }),
          scheduled_option_id: input.option_id,
          event_id: event.id,
        },
      },
    );
    if (scheduled) return scheduled;
    const now = await this.messageRepo.findById(message.id);
    if (now && !now.is_deleted) throw new ConflictError(ALREADY_SCHEDULED);
    throw new InvalidInputError(SCHEDULE_COPY.deleted);
  }
}
