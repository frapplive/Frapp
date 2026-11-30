import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ChatMessage } from '#domain/entities/chat.entity';
import {
  CHAT_MESSAGE_REPOSITORY,
  type IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  EVENT_REPOSITORY,
  type IEventRepository,
} from '#domain/repositories/event.repository.interface';
import {
  findTimeOption,
  isFindTimeScheduled,
} from '#domain/utils/find-time-card-rules';
import { ChannelAccessService } from './channel-access.service';

/**
 * Scheduling a Find a time card (#6335): the organizer picked one of its
 * proposed times and made it into an event, and this records which.
 *
 * The event is made through the events route as any other (so its own
 * permissions, invitations and event card apply), and the client then links
 * it here. Linking stamps the card with `scheduled_option_id` and `event_id`,
 * and closes it if it was still open, so nobody changes their answers under a
 * decision already made. Every open card redraws from the Realtime UPDATE.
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
   * Link `eventId` to the card as the event made for `optionId`. Open to the
   * card's creator, whatever their permissions now, and to a
   * `channels:manage` holder (`canModerate`, asked only when the caller isn't
   * the creator), as Close is. Channel access is a `close`, for the same
   * reason: an organizer who lost post rights can still finish what they
   * started. A card already scheduled is a 409; the event must be in this
   * chapter and made by the caller, so a card can't be pointed at someone
   * else's event.
   */
  async schedule(
    messageId: string,
    chapterId: string,
    userId: string,
    input: { option_id: string; event_id: string },
    canModerate: () => Promise<boolean> = () => Promise.resolve(false),
  ): Promise<ChatMessage> {
    const message = await this.messageRepo.findById(messageId);
    if (!message) throw new NotFoundException('Message not found');
    await this.channelAccess.assertChannelAccess(
      message.channel_id,
      chapterId,
      userId,
      'close',
    );
    if (message.kind !== 'find_time') {
      throw new BadRequestException('Message is not a Find a time card');
    }
    if (message.is_deleted) {
      throw new BadRequestException('Cannot schedule a deleted Find a time');
    }
    if (message.sender_id !== userId && !(await canModerate())) {
      throw new ForbiddenException(
        'Only the organizer or a member who manages channels can schedule it',
      );
    }
    const payload = message.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException('Malformed Find a time card');
    }
    if (isFindTimeScheduled(payload)) {
      throw new ConflictException('This Find a time is already scheduled');
    }
    if (!findTimeOption(payload, input.option_id)) {
      throw new BadRequestException(`Invalid time: ${input.option_id}`);
    }
    const event = await this.eventRepo.findById(input.event_id, chapterId);
    if (!event) throw new NotFoundException('Event not found');
    if (event.created_by !== userId) {
      throw new ForbiddenException(
        'Link an event you made for this Find a time',
      );
    }

    const card = payload as Record<string, unknown>;
    const stillOpen = typeof card.closed_at !== 'string' || !card.closed_at;
    const scheduled = await this.messageRepo.updateIfLive(message.id, {
      payload: {
        ...card,
        ...(stillOpen
          ? { closed_at: new Date().toISOString(), closed_by: userId }
          : {}),
        scheduled_option_id: input.option_id,
        event_id: event.id,
      },
    });
    if (!scheduled) {
      throw new BadRequestException('Cannot schedule a deleted Find a time');
    }
    return scheduled;
  }
}
