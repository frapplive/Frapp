import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsUUID,
  Matches,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RUSH_BID_VOTE_ANSWERS,
  RUSH_BID_VOTE_MAX_DAYS,
  RUSH_BID_VOTE_MIN_MINUTES,
  RUSH_BID_VOTE_MODES,
  RUSH_BID_VOTE_NAMES_SEEN_BY,
  RUSH_BID_VOTE_RESULTS_MAX,
  RUSH_BID_VOTE_START_MODES,
  type RushBidVoteAnswer,
  type RushBidVoteMode,
  type RushBidVoteNamesSeenBy,
  type RushBidVoteStartMode,
} from '@repo/validation';
import {
  ISO_INSTANT_MESSAGE,
  ISO_INSTANT_REGEX,
} from '#domain/constants/iso-instant';
import type {
  ClosedRushBidVoteView,
  RushBidVoteAnswers,
  RushBidVoteNameStatus,
  RushBidVoteNameView,
  RushBidVotePerson,
  RushBidVoteResult,
  RushBidVoteResultView,
  RushBidVoteStatus,
  RushBidVoteView,
  RushCandidateBidVote,
} from '#domain/entities/rush-bid-vote.entity';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import type { AssertNever } from './drift-guard';

const RUSH_BID_VOTE_STATUSES: readonly RushBidVoteStatus[] = ['open', 'ended'];

const RUSH_BID_VOTE_NAME_STATUSES: readonly RushBidVoteNameStatus[] = [
  'waiting',
  'open',
  'too_few',
  'closed',
  'skipped',
  'ended',
];

const RUSH_BID_VOTE_RESULTS: readonly RushBidVoteResult[] = [
  'passed',
  'not_passed',
];

/** A settled name's result, as the caller may see it. */
class RushBidVoteResultDto implements RushBidVoteResultView {
  @ApiProperty({
    enum: RUSH_BID_VOTE_RESULTS,
    nullable: true,
    description: 'Null until the name is settled.',
  })
  result: RushBidVoteResult | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the name was settled.',
  })
  closed_at: string | null;

  @ApiPropertyOptional({
    type: Number,
    description:
      'Sent, with the other two counts, once the name is settled and only to a caller who holds `rush:run_vote` or may see the names. Left out on an entered result, which has no count.',
  })
  yes_count?: number;

  @ApiPropertyOptional({ type: Number })
  no_count?: number;

  @ApiPropertyOptional({ type: Number })
  abstain_count?: number;

  @ApiProperty({
    description:
      'The caller may read who gave each answer (`GET /v1/rush/bid-votes/names/{nameId}/voters`).',
  })
  viewer_sees_names: boolean;

  @ApiProperty({
    enum: RUSH_BID_VOTE_NAMES_SEEN_BY,
    nullable: true,
    description:
      'The rule the name was voted on under. Null before it opens, and for an entered result.',
  })
  names_seen_by: RushBidVoteNamesSeenBy | null;
}

/** One settled vote on a prospect, for their history. */
export class RushCandidateBidVoteDto
  extends RushBidVoteResultDto
  implements RushCandidateBidVote
{
  @ApiProperty({ format: 'uuid' })
  name_id: string;
}

/** A prospect in a vote. */
export class RushBidVoteNameDto
  extends RushBidVoteResultDto
  implements RushBidVoteNameView
{
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  candidate_id: string;

  @ApiProperty({
    description:
      'Goes up by one each time the name is voted on again. A `count` signal is for one round.',
  })
  round: number;

  @ApiProperty({
    enum: RUSH_BID_VOTE_NAME_STATUSES,
    description:
      '`waiting` hasn’t opened; `open` takes answers; `closed` has a result; `too_few` closed short of quorum in a day vote and can be kept open; `skipped` was passed over and can be opened; `ended` ended without a result.',
  })
  status: RushBidVoteNameStatus;

  @ApiProperty()
  display_name: string;

  @ApiProperty({ type: Number, nullable: true })
  class_year: number | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The member who is the prospect’s main point of contact.',
  })
  owner_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  owner_name: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Left out, with `rating_count`, for a caller without `rush:view_results`; null when nobody has rated them.',
  })
  rating_average?: number | null;

  @ApiPropertyOptional({ type: Number })
  rating_count?: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'How many members may vote on the name. This and the four rules below are copied from the settings when the name opens, so they are null before that and on an entered result.',
  })
  eligible: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'How many must vote for the name to be settled.',
  })
  quorum_needed: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Percent of the yes and no votes that must be yes to pass.',
  })
  pass_percent: number | null;

  @ApiProperty({ type: Boolean, nullable: true })
  can_abstain: boolean | null;

  @ApiProperty({
    description:
      'How many have voted. While a name is open this is all anyone is told, whoever runs the vote included. 0 for a name that ended without a result, whose ballots are deleted, and for an entered result.',
  })
  voted: number;

  @ApiProperty({
    description: 'The name is open and the caller is one of its voters.',
  })
  viewer_can_answer: boolean;

  @ApiProperty({
    enum: RUSH_BID_VOTE_ANSWERS,
    nullable: true,
    description:
      'The caller’s own answer. Null once an anonymous name is settled, because its ballots are deleted.',
  })
  viewer_answer: RushBidVoteAnswer | null;
}

/** One vote on bids, as the caller may see it. */
export class RushBidVoteDto implements RushBidVoteView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: RUSH_BID_VOTE_MODES,
    description:
      '`room` opens one name at a time; `until` opens all of them and closes at `closes_at`; `outside` is a vote held elsewhere whose results were entered.',
  })
  mode: RushBidVoteMode;

  @ApiProperty({
    enum: RUSH_BID_VOTE_STATUSES,
  })
  status: RushBidVoteStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When a day vote closes. Null for the other modes.',
  })
  closes_at: string | null;

  @ApiProperty({ format: 'date-time' })
  started_at: string;

  @ApiProperty({ description: 'The caller holds `rush:run_vote`.' })
  viewer_runs: boolean;

  @ApiProperty({
    type: [RushBidVoteNameDto],
    description:
      'In the vote’s order. A prospect who is the caller is left out.',
  })
  names: RushBidVoteNameDto[];
}

/** A vote after a close, and what that close did. */
export class ClosedRushBidVoteDto
  extends RushBidVoteDto
  implements ClosedRushBidVoteView
{
  @ApiProperty({
    description:
      'How many names this close settled. 0 when they had closed already.',
  })
  settled_count: number;

  @ApiProperty({
    description: 'How many names this close left short of quorum.',
  })
  short_count: number;
}

export class RunningRushBidVoteDto {
  @ApiProperty({
    type: RushBidVoteDto,
    nullable: true,
    description:
      'Null when none is running, or when the caller neither votes in it nor holds `rush:run_vote`.',
  })
  vote: RushBidVoteDto | null;
}

export class StartRushBidVoteDto {
  @ApiProperty({ enum: RUSH_BID_VOTE_START_MODES })
  @IsIn(RUSH_BID_VOTE_START_MODES)
  mode: RushBidVoteStartMode;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: `Required for \`until\`: from ${RUSH_BID_VOTE_MIN_MINUTES} minutes to ${RUSH_BID_VOTE_MAX_DAYS} days from now. Not read for \`room\`.`,
  })
  @ValidateIf(
    (dto: StartRushBidVoteDto) =>
      dto.mode === 'until' || dto.closes_at !== undefined,
  )
  @Matches(ISO_INSTANT_REGEX, { message: `$property ${ISO_INSTANT_MESSAGE}` })
  closes_at?: string;
}

export class RushBidVoteResultInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  candidate_id: string;

  @ApiProperty()
  @IsStrictBoolean()
  passed: boolean;
}

export class EnterRushBidVoteResultsDto {
  @ApiProperty({
    type: [RushBidVoteResultInputDto],
    minItems: 1,
    maxItems: RUSH_BID_VOTE_RESULTS_MAX,
    description: 'Prospects who are Bid ready, each once.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RUSH_BID_VOTE_RESULTS_MAX)
  @ArrayUnique(
    (result: RushBidVoteResultInputDto) =>
      String(result?.candidate_id).toLowerCase(),
    { message: 'Each prospect can have one result' },
  )
  @ValidateNested({ each: true })
  @Type(() => RushBidVoteResultInputDto)
  results: RushBidVoteResultInputDto[];
}

export class CastRushBidVoteDto {
  @ApiProperty({
    enum: RUSH_BID_VOTE_ANSWERS,
    description: 'Replaces the caller’s earlier answer while the name is open.',
  })
  @IsIn(RUSH_BID_VOTE_ANSWERS)
  answer: RushBidVoteAnswer;
}

export class RushBidVoteBallotDto {
  @ApiProperty({ description: 'How many have voted on the name.' })
  voted: number;

  @ApiProperty({
    enum: RUSH_BID_VOTE_START_MODES,
    description: 'The mode of the vote the name is in.',
  })
  mode: RushBidVoteStartMode;
}

export class RushBidVotePersonDto implements RushBidVotePerson {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  display_name: string;
}

/** Who gave each answer on a settled name, each list by name. */
export class RushBidVoteAnswersDto implements RushBidVoteAnswers {
  @ApiProperty({ type: [RushBidVotePersonDto] })
  yes: RushBidVotePersonDto[];

  @ApiProperty({ type: [RushBidVotePersonDto] })
  no: RushBidVotePersonDto[];

  @ApiProperty({ type: [RushBidVotePersonDto] })
  abstain: RushBidVotePersonDto[];

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    nullable: true,
    description:
      'The vote it was settled in, for a caller who may open it (`GET /v1/rush/bid-votes/{id}`). Null for anyone else.',
  })
  vote_id: string | null;
}

/** @driftguard */
export type RushBidVoteNameDtoMissingFields = AssertNever<
  Exclude<keyof RushBidVoteNameView, keyof RushBidVoteNameDto>
>;

/** @driftguard */
export type RushBidVoteNameDtoExtraFields = AssertNever<
  Exclude<keyof RushBidVoteNameDto, keyof RushBidVoteNameView>
>;

/** @driftguard */
export type RushBidVoteDtoMissingFields = AssertNever<
  Exclude<keyof RushBidVoteView, keyof RushBidVoteDto>
>;
