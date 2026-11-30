import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CHAT_MUTE_REASON_MAX,
  CHAT_TIMEOUT_DURATION_KEYS,
  CHAT_TIMEOUT_REASON_MAX,
  type ChatTimeoutDurationKey,
} from '@repo/validation';

/** `PUT /v1/members/{id}/chat-timeout`: how long, and why (#6006). */
export class SetChatTimeoutDto {
  @ApiProperty({
    enum: CHAT_TIMEOUT_DURATION_KEYS,
    description: '5 minutes, 1 hour, 1 day or 1 week.',
  })
  @IsIn(CHAT_TIMEOUT_DURATION_KEYS)
  duration: ChatTimeoutDurationKey;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CHAT_TIMEOUT_REASON_MAX,
    description:
      'Shown to the member and to officers who can time out. Optional.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CHAT_TIMEOUT_REASON_MAX)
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

  @ApiProperty({ type: String, nullable: true })
  reason: string | null;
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

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The reason the officer gave, shown to the member and to officers who can mute.',
  })
  reason: string | null;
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

/** `PUT /v1/members/{id}/chat-mutes/{channelId}` (or `/everywhere`): why (#6334). */
export class SetChatMuteDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CHAT_MUTE_REASON_MAX,
    description: 'Shown to the member and to officers who can mute. Optional.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CHAT_MUTE_REASON_MAX)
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

  @ApiProperty({ type: String, nullable: true })
  reason: string | null;
}

/** A member's chat timeout after an officer set or lifted it. */
export class MemberChatTimeoutDto extends ChatTimeoutStateDto {
  @ApiProperty({ format: 'uuid' })
  member_id: string;
}
