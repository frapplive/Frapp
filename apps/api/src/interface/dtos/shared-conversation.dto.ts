import { ApiProperty } from '@nestjs/swagger';
import {
  BETWEEN_CHAPTERS_TYPES,
  COUNCIL_JOBS,
  type BetweenChaptersType,
  type CouncilJob,
} from '@repo/validation';
import type { SharedConversationPeopleView } from '../../application/services/shared-conversation.service';
import type { SharedConversationPerson } from '#domain/entities/shared-conversation.entity';
import {
  ChannelLatestMessageDto,
  ChannelNotificationPreferenceDto,
  ChannelUnreadCountDto,
} from './chat.dto';
import { CouncilEventTenantDto } from './council-event.dto';

export class SharedLatestMessageDto extends ChannelLatestMessageDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The sender’s own name. They may be from another chapter, so the caller’s roster can’t name them.',
  })
  sender_name: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The chapter or council they wrote for; null once it is deleted.',
  })
  from_chapter_id: string | null;
}

export class SharedConversationDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel id every `/v1/channels/{id}` chat route takes.',
  })
  id: string;

  @ApiProperty({ enum: BETWEEN_CHAPTERS_TYPES, enumName: 'BetweenChapters' })
  type: BetweenChaptersType;

  @ApiProperty({
    enum: COUNCIL_JOBS,
    nullable: true,
    description: 'The job its people have; null for the announcements channel.',
  })
  job: CouncilJob | null;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description:
      'False in an announcements channel for a chapter’s officers, and everywhere while `stopped` is set.',
  })
  can_post: boolean;

  @ApiProperty({
    description:
      'Whether the caller can delete anyone’s message: a council officer who manages the council’s channels.',
  })
  can_remove: boolean;

  @ApiProperty({
    type: 'integer',
    description: 'How many people are in it for a chapter.',
  })
  officers: number;

  @ApiProperty({
    type: 'integer',
    description: 'How many people are in it for the council.',
  })
  council_officers: number;

  @ApiProperty({
    type: 'integer',
    description: 'How many chapters `officers` are from.',
  })
  chapters: number;

  @ApiProperty({ type: () => ChannelUnreadCountDto })
  unread: ChannelUnreadCountDto;

  @ApiProperty({
    type: () => SharedLatestMessageDto,
    nullable: true,
    description: 'Null when there is nothing in it the caller may read.',
  })
  latest: SharedLatestMessageDto | null;

  @ApiProperty({
    type: () => ChannelNotificationPreferenceDto,
    description: 'The caller’s own, for the chapter or council they are using.',
  })
  notification: ChannelNotificationPreferenceDto;
}

export class SharedConversationCouncilDto extends CouncilEventTenantDto {
  @ApiProperty({
    type: () => [SharedConversationDto],
    description: 'Announcements first, then the jobs in their usual order.',
  })
  channels: SharedConversationDto[];
}

export class SharedConversationStopDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null until Frapp lifts it.',
  })
  until: string | null;
}

/** `GET /v1/shared-conversations`. */
export class SharedConversationListDto {
  @ApiProperty({
    type: () => SharedConversationStopDto,
    nullable: true,
    description:
      'Set while Frapp has stopped the caller from writing to other chapters. Posting, replying and reacting answer 403 `chat.shared_stopped`.',
  })
  stopped: SharedConversationStopDto | null;

  @ApiProperty({ type: () => [SharedConversationCouncilDto] })
  councils: SharedConversationCouncilDto[];
}

export class SharedConversationPersonDto implements SharedConversationPerson {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    description: 'Their own name, never the nickname their chapter gave them.',
  })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Which of `chapters` they are here for. Null once it, or their account, is deleted.',
  })
  chapter_id: string | null;

  @ApiProperty({
    description:
      'False for someone who left, whose earlier messages the caller can still see.',
  })
  here: boolean;

  @ApiProperty({ description: 'They are here for a council.' })
  council: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Their role in that chapter or council, while they are here.',
  })
  title: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The chapter’s name as it was last known, which stays once the chapter is deleted.',
  })
  chapter_name: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Only in a conversation between two people, while they are here.',
  })
  class_year: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Only in a conversation between two people, while they are here.',
  })
  bio: string | null;
}

/** `GET /v1/shared-conversations/{id}/people`. */
export class SharedConversationPeopleDto implements SharedConversationPeopleView {
  @ApiProperty({
    type: () => [SharedConversationPersonDto],
    description:
      'One row for each person and chapter, so someone who wrote for two has two.',
  })
  people: SharedConversationPersonDto[];

  @ApiProperty({
    type: () => [CouncilEventTenantDto],
    description: 'The council too, when its officers are in `people`.',
  })
  chapters: CouncilEventTenantDto[];
}
