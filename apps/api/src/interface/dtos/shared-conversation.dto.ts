import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  COUNCIL_JOBS,
  MAX_SHARED_GROUP_PEOPLE,
  SHARED_REQUEST_MAX_CHARS,
  withoutObjectReplacement,
  type CouncilJob,
} from '@repo/validation';
import type { FindableView } from '../../application/services/findable-view';
import type { SharedConversationPeopleView } from '../../application/services/shared-conversation.service';
import type {
  ReceivedRequestView,
  SentRequestView,
} from '../../application/services/shared-request-views';
import type {
  SharedConversationPerson,
  SharedFinderState,
} from '#domain/entities/shared-conversation.entity';
import {
  ChannelLatestMessageDto,
  ChannelNotificationPreferenceDto,
  ChannelUnreadCountDto,
} from './chat.dto';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { CouncilEventTenantDto } from './council-event.dto';

export const SHARED_FINDER_STATES = [
  'none',
  'unchecked',
  'open',
] as const satisfies readonly SharedFinderState[];

export class StartSharedDirectDto {
  @ApiProperty({ format: 'uuid', description: 'Who to write to.' })
  @IsUUID()
  user_id: string;

  @ApiProperty({
    format: 'uuid',
    description: 'The chapter or council they were found in.',
  })
  @IsUUID()
  chapter_id: string;
}

export class StartSharedGroupDto {
  @ApiProperty({
    type: () => [StartSharedDirectDto],
    minItems: 2,
    maxItems: MAX_SHARED_GROUP_PEOPLE - 1,
    description:
      'Everyone but the caller, each once and with the chapter or council they speak for. At least one of another chapter than the caller’s.',
  })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_SHARED_GROUP_PEOPLE - 1)
  @ValidateNested({ each: true })
  @Type(() => StartSharedDirectDto)
  people: StartSharedDirectDto[];

  @ApiPropertyOptional({
    description: 'The caller pressed Message all, for the count of starts.',
  })
  @IsOptional()
  @IsStrictBoolean()
  from_all?: boolean;
}

export class SendSharedRequestDto extends StartSharedDirectDto {
  @ApiProperty({
    minLength: 1,
    maxLength: SHARED_REQUEST_MAX_CHARS,
    description: 'The first message. Text only.',
  })
  // As a chat send cleans its words, and before the length is asked: a space or
  // the placeholder for a picture that couldn't go is not a message.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? withoutObjectReplacement(value).trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(SHARED_REQUEST_MAX_CHARS)
  content: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Client-generated idempotency key, as on a message send: sending the same one again answers the same request. When the answer is a conversation, send the words there with it.',
  })
  @IsUUID()
  client_message_id: string;
}

export class DeclineSharedRequestDto {
  @ApiPropertyOptional({
    description: 'Block who sent it too. Neither is told to them.',
  })
  @IsOptional()
  @IsStrictBoolean()
  block?: boolean;
}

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

/**
 * What `BetweenChapters` has always listed. Installed apps read it, and refuse a
 * value they don't know, so a new kind of conversation gets a list of its own
 * beside `councils` instead of a value here.
 */
const LISTED_TYPES = [
  'COUNCIL_JOB',
  'COUNCIL_ANNOUNCEMENTS',
  'SHARED_DM',
] as const;

export class SharedConversationDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel id every `/v1/channels/{id}` chat route takes.',
  })
  id: string;

  @ApiProperty({ enum: LISTED_TYPES, enumName: 'BetweenChapters' })
  type: (typeof LISTED_TYPES)[number];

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

export class SharedDirectPersonDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null once their account is deleted.',
  })
  user_id: string | null;

  @ApiProperty({
    description:
      'Their own name, never the nickname their chapter gave them. “Deleted User” once their account is deleted.',
  })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Their role, in their chapter’s own words. Null once they do no job there.',
  })
  title: string | null;
}

export class SharedDirectChapterDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null once it, or their account, is deleted.',
  })
  id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Its last name once it is deleted. Null once their account is.',
  })
  name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What its mark shows; null for its initials.',
  })
  mark_text: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '#6C2D7E',
    description: 'What its mark is cut from; null when `id` is.',
  })
  color: string | null;
}

/** A conversation with one person at another chapter. */
export class SharedDirectDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel id every `/v1/channels/{id}` chat route takes.',
  })
  id: string;

  @ApiProperty({ enum: ['SHARED_DM'] })
  type: 'SHARED_DM';

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ type: () => SharedDirectPersonDto })
  person: SharedDirectPersonDto;

  @ApiProperty({ type: () => SharedDirectChapterDto })
  chapter: SharedDirectChapterDto;

  @ApiProperty({
    type: String,
    enum: ['gone'],
    nullable: true,
    description:
      '`gone` when nobody is there to read it any more. Posting then answers 403 `chat.shared_closed`.',
  })
  closed: 'gone' | null;

  @ApiProperty({
    description:
      'False while it is `closed`, while `stopped` is set, and at 0 `texts_left`.',
  })
  can_post: boolean;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'How many messages the caller can send before the other person writes, text only. Null is no limit, and when it is `closed`.',
  })
  texts_left: number | null;

  @ApiProperty({
    description:
      'The other person has written in it, so there is something to report with `POST /v1/chat/reports/conversations`.',
  })
  can_report: boolean;

  @ApiProperty({
    description:
      'The caller hid it with `POST /v1/channels/{id}/leave`, and nothing new was said since.',
  })
  hidden: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The request it was before it was accepted, for a client that still has that one open. Null when it never was one.',
  })
  request_id: string | null;

  @ApiProperty({ type: () => ChannelUnreadCountDto })
  unread: ChannelUnreadCountDto;

  @ApiProperty({ type: () => SharedLatestMessageDto, nullable: true })
  latest: SharedLatestMessageDto | null;

  @ApiProperty({
    type: () => ChannelNotificationPreferenceDto,
    description: 'The caller’s own, for the chapter or council they are using.',
  })
  notification: ChannelNotificationPreferenceDto;
}

export class SharedGroupPersonDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    description: 'Their own name, never the nickname their chapter gave them.',
  })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    format: 'uuid',
    description: 'Which of `chapters` they speak for.',
  })
  chapter_id: string;
}

export class SharedGroupChapterDto extends CouncilEventTenantDto {
  @ApiProperty({ enum: ['chapter', 'council'] })
  kind: 'chapter' | 'council';
}

/** A group with people of several chapters. */
export class SharedGroupDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel id every `/v1/channels/{id}` chat route takes.',
  })
  id: string;

  @ApiProperty({ enum: ['SHARED_GROUP'] })
  type: 'SHARED_GROUP';

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null while it goes by its people. Set with `PUT /v1/channels/{id}/name` once `texts_left` is null.',
  })
  name: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    type: () => [SharedGroupPersonDto],
    description: 'Everyone else in it, by name.',
  })
  people: SharedGroupPersonDto[];

  @ApiProperty({
    type: () => [SharedGroupChapterDto],
    description: 'The ones `people` speak for, and the caller’s own.',
  })
  chapters: SharedGroupChapterDto[];

  @ApiProperty({
    format: 'uuid',
    description: 'Which of `chapters` the caller speaks for.',
  })
  my_chapter_id: string;

  @ApiProperty({
    type: String,
    enum: ['gone'],
    nullable: true,
    description:
      '`gone` when `people` is empty. Posting then answers 403 `chat.shared_closed`.',
  })
  closed: 'gone' | null;

  @ApiProperty({
    description:
      'False while it is `closed`, while `stopped` is set, and at 0 `texts_left`.',
  })
  can_post: boolean;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'How many messages the caller can send before somebody of another chapter writes, text only. Null is no limit, and when it is `closed`.',
  })
  texts_left: number | null;

  @ApiProperty({ type: () => ChannelUnreadCountDto })
  unread: ChannelUnreadCountDto;

  @ApiProperty({
    type: () => SharedLatestMessageDto,
    nullable: true,
    description:
      'Its `read_status` is `read` once every one of them has read it.',
  })
  latest: SharedLatestMessageDto | null;

  @ApiProperty({
    type: () => ChannelNotificationPreferenceDto,
    description: 'The caller’s own, for the chapter or council they are using.',
  })
  notification: ChannelNotificationPreferenceDto;
}

/** `POST /v1/shared-conversations/groups`. */
export class StartedSharedGroupDto {
  @ApiProperty({ type: () => SharedGroupDto })
  conversation: SharedGroupDto;

  @ApiProperty({
    description:
      'False when the caller had already made one of these people and nobody of another chapter has written in it, which is then that one.',
  })
  created: boolean;
}

/** `POST /v1/shared-conversations`. */
export class StartedSharedDirectDto extends SharedDirectDto {
  @ApiProperty({
    description:
      'The other person had sent the caller a request, and this accepted it.',
  })
  accepted: boolean;
}

export class SharedRequestPersonDto extends SharedDirectPersonDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;
}

/**
 * A request the caller sent that isn't a conversation. It is the same whether it
 * waits, was declined or was sent to someone who blocked them, and must stay so.
 */
export class SentRequestDto implements SentRequestView {
  @ApiProperty({
    format: 'uuid',
    description:
      'The message’s id too, once it is accepted. Until then no other chat route takes it.',
  })
  id: string;

  @ApiProperty({
    type: () => SharedRequestPersonDto,
    description: 'Who it was sent to.',
  })
  person: SharedRequestPersonDto;

  @ApiProperty({
    type: () => CouncilEventTenantDto,
    description: 'The chapter or council it was sent to them in.',
  })
  chapter: CouncilEventTenantDto;

  @ApiProperty({ maxLength: SHARED_REQUEST_MAX_CHARS })
  content: string;

  @ApiProperty({ format: 'date-time' })
  sent_at: string;
}

/** A request that waits for the caller. */
export class ReceivedRequestDto implements ReceivedRequestView {
  @ApiProperty({
    format: 'uuid',
    description:
      'The message’s id too, once it is accepted. Until then no other chat route takes it.',
  })
  id: string;

  @ApiProperty({
    type: () => SharedRequestPersonDto,
    description: 'Who sent it.',
  })
  person: SharedRequestPersonDto;

  @ApiProperty({
    type: () => CouncilEventTenantDto,
    description: 'The chapter or council they sent it from.',
  })
  chapter: CouncilEventTenantDto;

  @ApiProperty({ maxLength: SHARED_REQUEST_MAX_CHARS })
  content: string;

  @ApiProperty({ format: 'date-time' })
  sent_at: string;

  @ApiProperty({ description: 'The caller has looked at it.' })
  opened: boolean;
}

export class SharedRequestsDto {
  @ApiProperty({
    type: () => [ReceivedRequestDto],
    description: 'Waiting for the caller in this chapter, newest first.',
  })
  received: ReceivedRequestDto[];

  @ApiProperty({
    type: () => [SentRequestDto],
    description:
      'Sent by the caller from this chapter and not accepted, newest first. Never says what became of one.',
  })
  sent: SentRequestDto[];
}

/** `POST /v1/shared-conversations/requests`: one of the two. */
export class SentSharedRequestDto {
  @ApiProperty({ type: () => SentRequestDto, nullable: true })
  request: SentRequestDto | null;

  @ApiProperty({
    type: () => StartedSharedDirectDto,
    nullable: true,
    description:
      'Set when they can be written to straight in, or had asked the caller. The words aren’t in it yet: send them with `POST /v1/channels/{id}/messages` and the same `client_message_id`.',
  })
  conversation: StartedSharedDirectDto | null;
}

export class FindableDto implements FindableView {
  @ApiProperty({
    description: 'The caller lets people at other chapters find them.',
  })
  on: boolean;

  @ApiProperty({
    type: [String],
    description:
      'Short names of the schools they can be found at. Empty when nobody can find them. A phone too old for requests also keeps them hidden.',
  })
  schools: string[];

  @ApiProperty({
    description:
      'Officers can find them whether it is on or not, and their role is shown.',
  })
  officer: boolean;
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

  @ApiProperty({
    enum: SHARED_FINDER_STATES,
    enumName: 'SharedFinderState',
    description:
      'Whether the caller finds other chapters and their people, as an officer does. `unchecked` can once Frapp has checked their chapter.',
  })
  finder: SharedFinderState;

  @ApiProperty({
    description:
      'Whether the caller can look for people with `GET /v1/other-chapters/people`. True for an officer whose `finder` is `open`, and for a member who can be found themselves.',
  })
  finds_people: boolean;

  @ApiProperty({
    type: () => FindableDto,
    nullable: true,
    description:
      'Whether people at other chapters can find the caller, changed with `PUT /v1/other-chapters/me`. Null for someone it isn’t offered to.',
  })
  findable: FindableDto | null;

  @ApiProperty({
    type: () => [SharedDirectDto],
    description: 'Conversations with one person each, newest first.',
  })
  direct: SharedDirectDto[];

  @ApiProperty({
    type: () => [SharedGroupDto],
    description: 'Groups with people of other chapters, newest first.',
  })
  groups: SharedGroupDto[];

  @ApiProperty({
    type: () => SharedRequestsDto,
    description:
      'Not conversations yet, so none is in an unread count, a search or a read receipt.',
  })
  requests: SharedRequestsDto;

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
