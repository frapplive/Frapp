import { IsIn, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CHAT_TIMEOUT_DURATION_KEYS,
  type ChatTimeoutDurationKey,
} from '@repo/validation';

/**
 * What the API still accepts as a reason, and ignores (#8299): timeouts and
 * mutes carry none since Paul's call of 2026-12-19, but phone builds already
 * in stores still send one, and the request must not be refused for it.
 */
const IGNORED_REASON = {
  type: String,
  nullable: true,
  deprecated: true,
  description:
    'Ignored: timeouts and mutes carry no reason since #8299. Accepted so ' +
    'phone builds already in stores keep working.',
} as const;

/** An always-null reason in a response, for those same phone builds. */
const NULL_REASON = {
  type: String,
  nullable: true,
  deprecated: true,
  description: 'Always null since #8299. Kept for phone builds in stores.',
} as const;

/** `PUT /v1/members/{id}/chat-timeout`: how long (#6006). */
export class SetChatTimeoutDto {
  @ApiProperty({
    enum: CHAT_TIMEOUT_DURATION_KEYS,
    description: '5 minutes, 1 hour, 1 day or 1 week.',
  })
  @IsIn(CHAT_TIMEOUT_DURATION_KEYS)
  duration: ChatTimeoutDurationKey;

  @ApiPropertyOptional(IGNORED_REASON)
  @IsOptional()
  @IsString()
  reason?: string | null;
}

/** The caller's own chat timeout (`GET /v1/chat/timeout`). */
export class ChatTimeoutStateDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      "Until when the caller can't post or react in the chapter's channels; null when they can.",
  })
  until: string | null;

  @ApiProperty(NULL_REASON)
  reason: null;
}

/** One mute the caller (or a member) has (#6334). */
export class ChatMuteEntryDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The muted channel, or null for every channel.',
  })
  channel_id: string | null;

  @ApiProperty(NULL_REASON)
  reason: null;
}

/**
 * `GET /v1/chat/timeout`: the caller's own chat moderation, their timeout
 * (#6006) and the channels they're muted in (#6334), in one read the
 * composer polls.
 */
export class MyChatModerationDto extends ChatTimeoutStateDto {
  @ApiProperty({
    type: [ChatMuteEntryDto],
    description:
      "The caller's mutes: each a channel, or null for every channel, they can't post, reply or react in until an officer unmutes them. Empty when none.",
  })
  mutes: ChatMuteEntryDto[];
}

/**
 * `PUT /v1/members/{id}/chat-mutes/{channelId}` (or `/everywhere`) (#6334):
 * no body is needed; a reason is accepted and ignored (#8299).
 */
export class SetChatMuteDto {
  @ApiPropertyOptional(IGNORED_REASON)
  @IsOptional()
  @IsString()
  reason?: string | null;
}

/** A member's mute in one channel after an officer set or lifted it. */
export class MemberChatMuteDto {
  @ApiProperty({ format: 'uuid' })
  member_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The channel, or null for every channel.',
  })
  channel_id: string | null;

  @ApiProperty({ description: 'Whether they are muted there now.' })
  muted: boolean;

  @ApiProperty(NULL_REASON)
  reason: null;
}

/** A member's chat timeout after an officer set or lifted it. */
export class MemberChatTimeoutDto extends ChatTimeoutStateDto {
  @ApiProperty({ format: 'uuid' })
  member_id: string;
}
