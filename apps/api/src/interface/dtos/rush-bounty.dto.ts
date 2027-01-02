import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RUSH_BOUNTY_DETAILS_MAX,
  RUSH_BOUNTY_PER_MEMBER_MAX,
  RUSH_BOUNTY_POINTS_MAX,
  RUSH_BOUNTY_POINTS_MIN,
  RUSH_BOUNTY_PROOF_MAX,
  RUSH_BOUNTY_SEATS_MAX,
  RUSH_BOUNTY_SEND_BACK_REASON_MAX,
  RUSH_BOUNTY_TITLE_MAX,
} from '@repo/validation';
import type { AssertNever } from './drift-guard';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import type {
  RushBountyBoardView,
  RushBountyClaimView,
  RushBountyStanding,
  RushBountyView,
} from '../../application/services/rush-bounty.service';
import type {
  RushBounty,
  RushBountyClaim,
  RushBountyClaimStatus,
} from '#domain/entities/rush-bounty.entity';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const CLAIM_STATUSES: readonly RushBountyClaimStatus[] = [
  'working',
  'turned_in',
  'sent_back',
  'confirmed',
  'given_back',
];

// Requests --------------------------------------------------------------------

export class PostRushBountyDto {
  @ApiProperty({ minLength: 1, maxLength: RUSH_BOUNTY_TITLE_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_BOUNTY_TITLE_MAX)
  @Matches(/\S/)
  title: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_BOUNTY_DETAILS_MAX,
    description: 'What counts.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(RUSH_BOUNTY_DETAILS_MAX)
  details?: string | null;

  @ApiProperty({
    minimum: RUSH_BOUNTY_POINTS_MIN,
    maximum: RUSH_BOUNTY_POINTS_MAX,
  })
  @IsInt()
  @Min(RUSH_BOUNTY_POINTS_MIN)
  @Max(RUSH_BOUNTY_POINTS_MAX)
  points: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: RUSH_BOUNTY_PER_MEMBER_MAX,
    description:
      'Times one member can be paid for it. Null or left out: every time.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RUSH_BOUNTY_PER_MEMBER_MAX)
  per_member?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: RUSH_BOUNTY_SEATS_MAX,
    description:
      'Members who can have it at once, counting those paid. A bounty with seats is taken before it is turned in.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RUSH_BOUNTY_SEATS_MAX)
  seats?: number | null;

  @ApiPropertyOptional({ description: 'The proof names a prospect.' })
  @IsOptional()
  @IsStrictBoolean()
  needs_prospect?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The last day it can be turned in.',
  })
  @IsOptional()
  @IsString()
  @Matches(DAY_PATTERN)
  ends_on?: string | null;
}

export class ChangeRushBountyDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: RUSH_BOUNTY_TITLE_MAX })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_BOUNTY_TITLE_MAX)
  @Matches(/\S/)
  title?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_BOUNTY_DETAILS_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(RUSH_BOUNTY_DETAILS_MAX)
  details?: string | null;

  @ApiPropertyOptional({
    minimum: RUSH_BOUNTY_POINTS_MIN,
    maximum: RUSH_BOUNTY_POINTS_MAX,
    description: 'Counts for claims turned in from now on.',
  })
  @IsOptional()
  @IsInt()
  @Min(RUSH_BOUNTY_POINTS_MIN)
  @Max(RUSH_BOUNTY_POINTS_MAX)
  points?: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: RUSH_BOUNTY_PER_MEMBER_MAX,
    description: 'Null: every time.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RUSH_BOUNTY_PER_MEMBER_MAX)
  per_member?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: RUSH_BOUNTY_SEATS_MAX,
    description: 'Null: no limit. Fewer than are taken stops new takes only.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RUSH_BOUNTY_SEATS_MAX)
  seats?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsStrictBoolean()
  needs_prospect?: boolean;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(DAY_PATTERN)
  ends_on?: string | null;
}

export class TurnInRushBountyDto {
  @ApiProperty({ minLength: 1, maxLength: RUSH_BOUNTY_PROOF_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_BOUNTY_PROOF_MAX)
  @Matches(/\S/)
  proof_note: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The prospect it was for. Needed when the bounty asks for one.',
  })
  @IsOptional()
  @IsUUID()
  candidate_id?: string | null;
}

export class SendBackRushBountyClaimDto {
  @ApiProperty({ minLength: 1, maxLength: RUSH_BOUNTY_SEND_BACK_REASON_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_BOUNTY_SEND_BACK_REASON_MAX)
  @Matches(/\S/)
  reason: string;
}

// Responses -------------------------------------------------------------------

export class RushBountyDto implements RushBounty {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({ format: 'uuid' })
  season_id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  details: string | null;

  @ApiProperty()
  points: number;

  @ApiProperty({ type: Number, nullable: true })
  per_member: number | null;

  @ApiProperty({ type: Number, nullable: true })
  seats: number | null;

  @ApiProperty()
  needs_prospect: boolean;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  ends_on: string | null;

  @ApiProperty({ format: 'uuid' })
  posted_by: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  ended_at: string | null;
}

export class RushBountyClaimDto implements RushBountyClaim {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({ format: 'uuid' })
  bounty_id: string;

  @ApiProperty({ format: 'uuid' })
  member_id: string;

  @ApiProperty({ enum: CLAIM_STATUSES })
  status: RushBountyClaimStatus;

  @ApiProperty({ type: String, nullable: true })
  proof_note: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  candidate_id: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  turned_in_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  sent_back_reason: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  sent_back_at: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  decided_by: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  confirmed_at: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'What it was worth when last turned in: what a confirm pays.',
  })
  points_due: number | null;

  @ApiProperty({ type: Number, nullable: true })
  points_paid: number | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

export class RushBountyViewDto implements RushBountyView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  details: string | null;

  @ApiProperty()
  points: number;

  @ApiProperty({ type: Number, nullable: true })
  per_member: number | null;

  @ApiProperty({ type: Number, nullable: true })
  seats: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Null when it has no seats.',
  })
  seats_left: number | null;

  @ApiProperty()
  needs_prospect: boolean;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  ends_on: string | null;

  @ApiProperty({ description: 'Still taking claims.' })
  open: boolean;

  @ApiProperty({ description: 'A key holder took it down.' })
  taken_down: boolean;

  @ApiProperty({
    description: 'Times the caller was paid for it or has it in play.',
  })
  mine: number;

  @ApiProperty({ description: 'The caller can start a claim on it now.' })
  can_start: boolean;

  @ApiProperty()
  posted_by_name: string;
}

export class RushBountyClaimViewDto implements RushBountyClaimView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  bounty_id: string;

  @ApiProperty()
  bounty_title: string;

  @ApiProperty({ description: 'What it pays now, or what it paid.' })
  points: number;

  @ApiProperty({ enum: CLAIM_STATUSES })
  status: RushBountyClaimStatus;

  @ApiProperty({ format: 'uuid' })
  member_id: string;

  @ApiProperty()
  member_name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null for a caller who is neither its member nor runs bounties.',
  })
  proof_note: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  prospect_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  prospect_name: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  turned_in_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  sent_back_reason: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  confirmed_at: string | null;

  @ApiProperty({ description: 'The caller may confirm it or send it back.' })
  can_decide: boolean;
}

export class RushBountyStandingDto implements RushBountyStanding {
  @ApiProperty({ description: 'Ties share a place.' })
  place: number;

  @ApiProperty({ format: 'uuid' })
  member_id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty()
  earned: number;
}

export class RushBountyBoardDto implements RushBountyBoardView {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null before the chapter’s first bounty.',
  })
  season_started_at: string | null;

  @ApiProperty({ description: 'The caller holds `rush:bounties`.' })
  can_run: boolean;

  @ApiProperty({ description: 'The caller holds `rush:add`.' })
  can_earn: boolean;

  @ApiProperty({ description: 'The caller’s rush points this season.' })
  earned: number;

  @ApiProperty({ type: [RushBountyViewDto] })
  bounties: RushBountyViewDto[];

  @ApiProperty({ type: [RushBountyClaimViewDto] })
  mine: RushBountyClaimViewDto[];

  @ApiProperty({
    type: [RushBountyClaimViewDto],
    description: 'Empty unless the caller runs bounties.',
  })
  to_check: RushBountyClaimViewDto[];

  @ApiProperty({ type: [RushBountyStandingDto] })
  standings: RushBountyStandingDto[];
}

/** @driftguard */
export type RushBountyDtoMissingFields = AssertNever<
  Exclude<keyof RushBounty, keyof RushBountyDto>
>;

/** @driftguard */
export type RushBountyClaimDtoMissingFields = AssertNever<
  Exclude<keyof RushBountyClaim, keyof RushBountyClaimDto>
>;

/** @driftguard */
export type RushBountyViewDtoMissingFields = AssertNever<
  Exclude<keyof RushBountyView, keyof RushBountyViewDto>
>;

/** @driftguard */
export type RushBountyClaimViewDtoMissingFields = AssertNever<
  Exclude<keyof RushBountyClaimView, keyof RushBountyClaimViewDto>
>;

/** @driftguard */
export type RushBountyBoardDtoMissingFields = AssertNever<
  Exclude<keyof RushBountyBoardView, keyof RushBountyBoardDto>
>;

/** @driftguard */
export type RushBountyBoardDtoExtraFields = AssertNever<
  Exclude<keyof RushBountyBoardDto, keyof RushBountyBoardView>
>;
