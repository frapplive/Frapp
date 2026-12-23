import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RUSH_BID_STATES,
  RUSH_CLOSED_REASONS,
  type RushBidState,
  type RushClosedReason,
} from '@repo/validation';
import type {
  RushBidStatus,
  RushCandidate,
  RushCandidateView,
} from '#domain/entities/rush-candidate.entity';
import type { AssertNever } from './drift-guard';
import type { RushNameMatch } from '../../application/services/rush.service';

export class CreateRushCandidateDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  display_name: string;

  @ApiPropertyOptional({
    description:
      'When the candidate is already a chapter member, the resolved user id. Omit for an external prospect.',
  })
  @IsOptional()
  @IsUUID()
  user_id?: string;

  @ApiPropertyOptional({
    description:
      'When set with `client_message_id`, posts a rush candidate card to this chat channel after the row is created (the vocab-aware slash command). Omit for non-chat creates.',
  })
  @IsOptional()
  @IsUUID()
  channel_id?: string;

  @ApiPropertyOptional({
    description:
      'Client-generated idempotency key for the chat card, reconciling the optimistic loading placeholder. Required alongside `channel_id`. Not a server-side dedupe key — a replay creates a duplicate candidate.',
  })
  @IsOptional()
  @IsUUID()
  client_message_id?: string;
}

export class LookupRushCandidateQueryDto {
  @ApiProperty({ description: 'Candidate display name (case-insensitive)' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;
}

/**
 * Response contract for `POST /v1/rush/candidates`.
 *
 * Flattened candidate row plus the three-way `card_posted` flag used by
 * `/hours` / `/task` / `/event`. `name_key` is included because it is a
 * column; clients should not display it.
 */
export class CreateRushCandidateResponseDto implements RushCandidate {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty()
  name_key: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  user_id: string | null;

  @ApiProperty()
  stage: string;

  @ApiProperty({
    enum: RUSH_CLOSED_REASONS,
    nullable: true,
    description: 'Why the candidate is in a Closed stage; null in any other.',
  })
  closed_reason: RushClosedReason | null;

  @ApiProperty({
    enum: ['none', 'extended'],
    description:
      'The two values shipped clients read: `extended` for a bid given or someone who joined, `none` otherwise. `bid_state` is the whole.',
  })
  bid_status: RushBidStatus;

  @ApiProperty({
    enum: RUSH_BID_STATES,
    description:
      '`extended`: a bid was given. `accepted`: they joined. `declined`: they said no.',
  })
  bid_state: RushBidState;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "Who added the candidate; null for one the PNM's own interest form created (#5977).",
  })
  created_by: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiPropertyOptional({
    description:
      'Whether the accompanying chat card was posted. Only an explicit `false` is actionable: the candidate row committed and the card did not. Absent means no card was attempted. Full contract: `spec/behavior/chat/integrations.md` § Slash command dispatch.',
  })
  card_posted?: boolean;
}

export class RushCandidateViewDto implements RushCandidateView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty()
  name_key: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  user_id: string | null;

  @ApiProperty()
  stage: string;

  @ApiProperty({
    enum: RUSH_CLOSED_REASONS,
    nullable: true,
    description: 'Why the candidate is in a Closed stage; null in any other.',
  })
  closed_reason: RushClosedReason | null;

  @ApiProperty({
    enum: ['none', 'extended'],
    description:
      'The two values shipped clients read: `extended` for a bid given or someone who joined, `none` otherwise. `bid_state` is the whole.',
  })
  bid_status: RushBidStatus;

  @ApiProperty({
    enum: RUSH_BID_STATES,
    description:
      '`extended`: a bid was given. `accepted`: they joined. `declined`: they said no.',
  })
  bid_state: RushBidState;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "Who added the candidate; null for one the PNM's own interest form created (#5977).",
  })
  created_by: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiPropertyOptional({
    description:
      'Ballot count. Voter names are never returned. Absent when the caller lacks `rush:view_results` (#4084); a client shows no count then, never 0.',
  })
  vote_count?: number;

  @ApiProperty({
    description: 'Whether the authenticated caller has already voted.',
  })
  viewer_has_voted: boolean;
}

/** @driftguard */
export type CreateRushCandidateResponseDtoMissingFields = AssertNever<
  Exclude<keyof RushCandidate, keyof CreateRushCandidateResponseDto>
>;

/** @driftguard */
export type CreateRushCandidateResponseDtoExtraFields = AssertNever<
  Exclude<
    keyof CreateRushCandidateResponseDto,
    keyof RushCandidate | 'card_posted'
  >
>;

/** @driftguard */
export type RushCandidateViewDtoMissingFields = AssertNever<
  Exclude<keyof RushCandidateView, keyof RushCandidateViewDto>
>;

/** @driftguard */
export type RushCandidateViewDtoExtraFields = AssertNever<
  Exclude<keyof RushCandidateViewDto, keyof RushCandidateView>
>;

export class RushNameMatchDto implements RushNameMatch {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty({ description: 'The stage key.' })
  stage: string;

  @ApiProperty({
    description: "The stage's name in this chapter, to tell two matches apart.",
  })
  stage_label: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

/** `GET /v1/rush/candidates/matches?name=`: the matches, for a picker. */
export class LookupRushNameMatchesQueryDto extends LookupRushCandidateQueryDto {}
