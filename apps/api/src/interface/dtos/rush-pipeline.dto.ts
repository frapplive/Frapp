import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RUSH_BID_VOTE_NAMES_SEEN_BY,
  RUSH_BID_VOTE_PASS_MAX,
  RUSH_BID_VOTE_PASS_MIN,
  RUSH_BID_VOTE_QUORUM_MAX,
  RUSH_BID_VOTE_QUORUM_MIN,
  RUSH_BID_VOTE_ROLES_MAX,
  RUSH_CLOSED_REASONS,
  RUSH_CONTACT_KINDS,
  RUSH_CONTACT_NOTE_MAX,
  RUSH_FOLLOW_UP_NOTE_MAX,
  RUSH_STALE_DAYS_MAX,
  RUSH_BID_STATES,
  type RushBidState,
  RUSH_STALE_DAYS_MIN,
  RUSH_MANUAL_CLOSED_REASONS,
  RUSH_NOTE_MAX,
  RUSH_RATING_MAX,
  RUSH_RATING_MIN,
  RUSH_STAGE_CATEGORIES,
  RUSH_STAGE_LABEL_MAX,
  RUSH_STAGES_MAX,
  RUSH_TAG_LABEL_MAX,
  RUSH_TAGS_MAX,
  type RushBidVoteNamesSeenBy,
  type RushClosedReason,
  type RushContactKind,
  type RushManualClosedReason,
  type RushStageCategory,
} from '@repo/validation';
import type {
  RushBidView,
  RushContactView,
  RushNoteView,
  RushPipeline,
  RushPipelineCandidate,
  RushProspectInvite,
  RushSettings,
  RushSettingsPatch,
  RushSettingsSkippedMember,
  RushSignUp,
  RushStage,
  RushTag,
} from '#domain/entities/rush-pipeline.entity';
import type { RushFollowUpView } from '../../application/services/rush-pipeline.service';
import type {
  RushBidAnsweredVia,
  RushBidStatus,
} from '#domain/entities/rush-candidate.entity';
import type { AssertNever } from './drift-guard';
import { RushCandidateBidVoteDto } from './rush-bid-vote.dto';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

export class RushStageDto implements RushStage {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({
    description:
      "What a candidate's `stage` holds. Fixed once made; a rename changes `label` only.",
  })
  key: string;

  @ApiProperty()
  label: string;

  @ApiProperty({ enum: RUSH_STAGE_CATEGORIES })
  category: RushStageCategory;

  @ApiProperty({ description: 'Order within its category.' })
  position: number;

  @ApiProperty()
  hidden: boolean;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

export class RushTagDto implements RushTag {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  label: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class RushSignUpDto implements RushSignUp {
  @ApiProperty({
    format: 'date-time',
    description:
      'When they first signed up; sending the form again doesn’t move it.',
  })
  at: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'From their newest submission, as with the referrer.',
  })
  class_year: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Who referred them: the member the form matched, else the name as they typed it.',
  })
  referrer_name: string | null;
}

const ALWAYS_NULL = 'Always null: phones on 0.15 to 0.20 require the field.';

/** `RushBidView`: where a prospect's bid stands. */
export class RushBidDto implements RushBidView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: RUSH_BID_STATES,
    description:
      '`extended`: a bid was given. `accepted`: they joined. `declined`: they said no. `bid_status` is the two-value form for shipped clients.',
  })
  bid_state: RushBidState;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the bid was marked given. It stays once they join or say no; null in `none`, and for someone marked joined with no bid given.',
  })
  bid_extended_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  bid_extended_by_name: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When they joined or said no; null in the other two states.',
  })
  bid_answered_at: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Who marked them joined or said no; null when joining Frapp marked them.',
  })
  bid_answered_by_name: string | null;

  @ApiProperty({
    enum: ['member', 'pnm', 'system'],
    nullable: true,
    description:
      '`member`: someone marked it. `pnm`: joining Frapp with an invite sent from their prospect marked it. `system` is only on old rows.',
  })
  bid_answered_via: RushBidAnsweredVia | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    deprecated: true,
    description: ALWAYS_NULL,
  })
  bid_expires_at: null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    deprecated: true,
    description: ALWAYS_NULL,
  })
  bid_acceptance_recorded_at: null;

  @ApiProperty({
    type: String,
    nullable: true,
    deprecated: true,
    description: ALWAYS_NULL,
  })
  bid_acceptance_recorded_by_name: null;

  @ApiProperty({
    type: Boolean,
    deprecated: true,
    description: 'Always false: phones on 0.15 to 0.20 require the field.',
  })
  bid_confirm_emailed: false;

  @ApiProperty({
    type: String,
    nullable: true,
    deprecated: true,
    description: ALWAYS_NULL,
  })
  bid_rescind_reason: null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    deprecated: true,
    description: ALWAYS_NULL,
  })
  bid_invite_sent: null;
}

export class RushProspectInviteDto implements RushProspectInvite {
  @ApiProperty({ format: 'date-time' })
  sent_at: string;

  @ApiProperty()
  sent_by_name: string;

  @ApiProperty({ description: 'Not used yet, and still in date.' })
  pending: boolean;
}

export class RushPipelineCandidateDto
  extends RushBidDto
  implements RushPipelineCandidate
{
  @ApiProperty()
  display_name: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  user_id: string | null;

  @ApiProperty({ description: "The key of one of the chapter's stages." })
  stage: string;

  @ApiProperty({ enum: RUSH_CLOSED_REASONS, nullable: true })
  closed_reason: RushClosedReason | null;

  @ApiProperty({ enum: ['none', 'extended'] })
  bid_status: RushBidStatus;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "Who added the candidate; null for one the PNM's own interest form created.",
  })
  created_by: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Who added the candidate, by current name; null with `created_by`.',
  })
  created_by_name: string | null;

  @ApiProperty({
    enum: ['manual', 'pnm'],
    description:
      '`manual` when a member added them, `pnm` when their interest form did (#5977).',
  })
  origin: 'manual' | 'pnm';

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  tag_ids: string[];

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Average 1-to-5 rating; null when nobody has rated. Absent without `rush:view_results`.',
  })
  rating_average?: number | null;

  @ApiPropertyOptional({
    description: 'How many members rated. Absent without `rush:view_results`.',
  })
  rating_count?: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The caller's own rating, or null.",
  })
  viewer_rating: number | null;

  @ApiPropertyOptional({
    type: Number,
    deprecated: true,
    description: 'Never sent.',
  })
  vote_count?: never;

  @ApiProperty({
    type: Boolean,
    deprecated: true,
    description: 'Always false: phones up to 0.20 require the field.',
  })
  viewer_has_voted: false;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: "The member who is the prospect's main point of contact.",
  })
  owner_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  owner_name: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The day of the newest logged contact.',
  })
  last_contact_on: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  last_contact_by: string | null;

  @ApiProperty({ type: String, nullable: true })
  last_contact_by_name: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The day the open follow-up comes due.',
  })
  follow_up_on: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What to do, such as "invite to house dinner".',
  })
  follow_up_note: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Who the follow-up is for; they get the push.',
  })
  follow_up_user_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  follow_up_user_name: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The other prospect of the same name, one added by hand and one from the sign-up form, until a member merges them or says they are different people (`/v1/rush/candidates/{id}/form/namesake`). Null for everyone else.',
  })
  possible_duplicate_id: string | null;

  @ApiProperty({
    type: RushSignUpDto,
    nullable: true,
    description:
      'Their sign-up on the interest form, one merged into a prospect added by hand too. Null for one who never signed up, or deleted their information.',
  })
  sign_up: RushSignUp | null;

  @ApiProperty({
    description:
      'They withdrew or had their information deleted, and haven’t signed up again, even if a member reopened them since. An invite sent from them is refused (409).',
  })
  withdrew: boolean;

  @ApiProperty({
    type: RushProspectInviteDto,
    nullable: true,
    description:
      'The newest invite to Frapp sent from this prospect and not turned off; null when there is none.',
  })
  invite: RushProspectInvite | null;

  @ApiProperty({
    type: [RushCandidateBidVoteDto],
    description:
      'What the chapter’s votes on them decided, oldest first. Empty on the caller’s own record.',
  })
  bid_votes: RushCandidateBidVoteDto[];
}

export class RushPipelineDto implements RushPipeline {
  @ApiProperty({
    type: [RushStageDto],
    description: 'In board order: by category, then position.',
  })
  stages: RushStageDto[];

  @ApiProperty({ type: [RushTagDto] })
  tags: RushTagDto[];

  @ApiProperty({
    type: [RushPipelineCandidateDto],
    description: 'Newest first.',
  })
  candidates: RushPipelineCandidateDto[];

  @ApiProperty({
    description:
      'Days without a logged contact before an open prospect needs a follow-up.',
  })
  stale_days: number;
}

export class RushStageInputDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'An existing stage. Omit to add a new one.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ maxLength: RUSH_STAGE_LABEL_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_STAGE_LABEL_MAX)
  label: string;

  @ApiProperty({
    enum: RUSH_STAGE_CATEGORIES,
    description: "An existing stage's category can't change.",
  })
  @IsIn(RUSH_STAGE_CATEGORIES)
  category: RushStageCategory;

  @ApiProperty()
  @IsStrictBoolean()
  hidden: boolean;
}

export class SaveRushStagesDto {
  @ApiProperty({
    type: [RushStageInputDto],
    maxItems: RUSH_STAGES_MAX,
    description:
      'Every stage, in order. Each existing stage must be included: stages are hidden, never removed. New and Closed each keep a visible stage.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RUSH_STAGES_MAX)
  @ValidateNested({ each: true })
  @Type(() => RushStageInputDto)
  stages: RushStageInputDto[];
}

export class MoveRushCandidateStageDto {
  @ApiProperty({
    description: "The key of one of the chapter's visible stages.",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  stage: string;

  @ApiPropertyOptional({
    enum: RUSH_MANUAL_CLOSED_REASONS,
    description: 'Required for a Closed stage, refused for any other.',
  })
  @IsOptional()
  @IsIn(RUSH_MANUAL_CLOSED_REASONS)
  closed_reason?: RushManualClosedReason | null;
}

export class RushCandidateStageDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  stage: string;

  @ApiProperty({ enum: RUSH_CLOSED_REASONS, nullable: true })
  closed_reason: RushClosedReason | null;
}

export class RushTagInputDto {
  @ApiProperty({ maxLength: RUSH_TAG_LABEL_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_TAG_LABEL_MAX)
  label: string;
}

export class SetRushCandidateTagsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: "The candidate's tags after the call, replacing what it had.",
  })
  @IsArray()
  @ArrayMaxSize(RUSH_TAGS_MAX)
  @IsUUID('all', { each: true })
  tag_ids: string[];
}

export class RushCandidateTagsDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  tag_ids: string[];
}

export class RateRushCandidateDto {
  @ApiProperty({ minimum: RUSH_RATING_MIN, maximum: RUSH_RATING_MAX })
  @IsInt()
  @Min(RUSH_RATING_MIN)
  @Max(RUSH_RATING_MAX)
  rating: number;
}

export class RushNoteInputDto {
  @ApiProperty({ maxLength: RUSH_NOTE_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_NOTE_MAX)
  body: string;
}

export class RushNoteDto implements RushNoteView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  candidate_id: string;

  @ApiProperty({ format: 'uuid' })
  author_id: string;

  @ApiProperty()
  author_name: string;

  @ApiProperty()
  body: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

export class RushSettingsSkippedMemberDto implements RushSettingsSkippedMember {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  display_name: string;
}

export class RushSettingsDto implements RushSettings {
  @ApiProperty({
    minimum: RUSH_STALE_DAYS_MIN,
    maximum: RUSH_STALE_DAYS_MAX,
    description:
      'Days without a logged contact before an open prospect needs a follow-up.',
  })
  stale_days: number;

  @ApiProperty({
    type: Number,
    deprecated: true,
    description:
      'Always 7: phones on 0.15 to 0.20 require the field. Bids don’t expire.',
  })
  bid_expiry_days: 7;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The role picked for someone invited from their prospect. Null means the default.',
  })
  new_member_role_id: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The default new-member role: the first role in the New members tier. Null when the chapter has no such tier or it holds no role.',
  })
  default_new_member_role_id: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    deprecated: true,
    description:
      'Retired with manual groups (#6293): always null. Phone builds already in stores read it; use `contacts_role_id`.',
  })
  contacts_group_id: null;

  @ApiProperty({
    type: [RushSettingsSkippedMemberDto],
    deprecated: true,
    description:
      'Retired with `contacts_group_id` (#6293): always empty. Use `contacts_role_skipped`.',
  })
  contacts_group_skipped: RushSettingsSkippedMemberDto[];

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The recruitment contacts role: its members who hold `rush:view` are told about each interest-form submission, with `rush:manage` holders.',
  })
  contacts_role_id: string | null;

  @ApiProperty({
    type: [RushSettingsSkippedMemberDto],
    description:
      'Members holding the contacts role who lack `rush:view` and so are skipped.',
  })
  contacts_role_skipped: RushSettingsSkippedMemberDto[];

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Where the day’s sign-ups card is posted (#5985). Null posts none.',
  })
  card_channel_id: string | null;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'The roles that vote on bids. The Actives role until others are picked; empty only when the chapter has none.',
  })
  vote_role_ids: string[];

  @ApiProperty({
    description: 'The members holding any of `vote_role_ids`, each once.',
  })
  vote_member_count: number;

  @ApiProperty({
    minimum: RUSH_BID_VOTE_QUORUM_MIN,
    maximum: RUSH_BID_VOTE_QUORUM_MAX,
    description:
      'Percent of a name’s voters who must vote for it to be settled.',
  })
  vote_quorum_percent: number;

  @ApiProperty({
    minimum: RUSH_BID_VOTE_PASS_MIN,
    maximum: RUSH_BID_VOTE_PASS_MAX,
    description:
      'Percent of the yes and no votes that must be yes to pass. 67 is two thirds exactly, and 50 is more than half.',
  })
  vote_pass_percent: number;

  @ApiProperty()
  vote_can_abstain: boolean;

  @ApiProperty({
    enum: RUSH_BID_VOTE_NAMES_SEEN_BY,
    description:
      'Who can see how each member voted, once a name is settled: nobody, whoever holds `rush:run_vote`, or everyone who can see the vote or the prospect.',
  })
  vote_names_seen_by: RushBidVoteNamesSeenBy;
}

/** A settings save: each field it names is written; one left out is kept. */
export class SaveRushSettingsDto implements RushSettingsPatch {
  @ApiPropertyOptional({
    minimum: RUSH_STALE_DAYS_MIN,
    maximum: RUSH_STALE_DAYS_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(RUSH_STALE_DAYS_MIN)
  @Max(RUSH_STALE_DAYS_MAX)
  stale_days?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 30,
    deprecated: true,
    description:
      'Accepted and changes nothing: phones on 0.15 to 0.20 send it.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  bid_expiry_days?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'A role of this chapter that the caller could invite someone into; null goes back to the default.',
  })
  @IsOptional()
  @IsUUID()
  new_member_role_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    deprecated: true,
    description:
      'Retired with manual groups (#6293). Null is accepted and changes nothing, for phone builds already in stores; a group is refused with 410.',
  })
  @IsOptional()
  @IsUUID()
  contacts_group_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "A role of this chapter whose members are told about each sign-up; null for none. A role holding everything (`*`) can't be picked.",
  })
  @IsOptional()
  @IsUUID()
  contacts_role_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'A channel everyone who can read holds `rush:view`; null posts no card.',
  })
  @IsOptional()
  @IsUUID()
  card_channel_id?: string | null;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: RUSH_BID_VOTE_ROLES_MAX,
    description:
      'Roles of this chapter. A change here or below applies to names opened after it, never to one that is open.',
  })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RUSH_BID_VOTE_ROLES_MAX)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  vote_role_ids?: string[];

  @ApiPropertyOptional({
    minimum: RUSH_BID_VOTE_QUORUM_MIN,
    maximum: RUSH_BID_VOTE_QUORUM_MAX,
  })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt()
  @Min(RUSH_BID_VOTE_QUORUM_MIN)
  @Max(RUSH_BID_VOTE_QUORUM_MAX)
  vote_quorum_percent?: number;

  @ApiPropertyOptional({
    minimum: RUSH_BID_VOTE_PASS_MIN,
    maximum: RUSH_BID_VOTE_PASS_MAX,
  })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt()
  @Min(RUSH_BID_VOTE_PASS_MIN)
  @Max(RUSH_BID_VOTE_PASS_MAX)
  vote_pass_percent?: number;

  @ApiPropertyOptional()
  @ValidateIf((_dto, value) => value !== undefined)
  @IsStrictBoolean()
  vote_can_abstain?: boolean;

  @ApiPropertyOptional({ enum: RUSH_BID_VOTE_NAMES_SEEN_BY })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsIn(RUSH_BID_VOTE_NAMES_SEEN_BY)
  vote_names_seen_by?: RushBidVoteNamesSeenBy;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class LogRushContactDto {
  @ApiProperty({ enum: RUSH_CONTACT_KINDS })
  @IsIn(RUSH_CONTACT_KINDS)
  kind: RushContactKind;

  @ApiProperty({
    format: 'date',
    description: 'The day of the contact: today or earlier.',
  })
  @IsString()
  @Matches(DAY_PATTERN)
  contacted_on: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_CONTACT_NOTE_MAX,
    description: 'Read only by roles that can read recruitment notes.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(RUSH_CONTACT_NOTE_MAX)
  note?: string | null;
}

export class RushContactDto implements RushContactView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  candidate_id: string;

  @ApiProperty({ format: 'uuid' })
  logged_by: string;

  @ApiProperty()
  logged_by_name: string;

  @ApiProperty({ enum: RUSH_CONTACT_KINDS })
  kind: RushContactKind;

  @ApiProperty({ format: 'date' })
  contacted_on: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Absent without `rush:read_notes`, and on a prospect linked to the reader.',
  })
  note?: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class SetRushOwnerDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The new owner, or null to leave the prospect unowned. Claiming an unowned prospect or letting go of your own needs `rush:add`; anything else needs `rush:manage`.',
  })
  @ValidateIf((_dto, value) => value !== null)
  @IsUUID()
  owner_id: string | null;

  @ApiPropertyOptional({
    description:
      'Take the prospect only while nobody owns them, for a caller who saw nobody there: 409 when someone claimed them since, with `rush:manage` too.',
  })
  @IsOptional()
  @IsStrictBoolean()
  only_if_unowned?: boolean;
}

export class RushOwnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  owner_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  owner_name: string | null;
}

export class SetRushFollowUpDto {
  @ApiProperty({ format: 'date', description: 'Today or later.' })
  @IsString()
  @Matches(DAY_PATTERN)
  due_on: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_FOLLOW_UP_NOTE_MAX,
    description: 'What to do, such as "invite to house dinner".',
  })
  @IsOptional()
  @IsString()
  @MaxLength(RUSH_FOLLOW_UP_NOTE_MAX)
  note?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Who it is for. Defaults to the owner, else the caller.',
  })
  @IsOptional()
  @IsUUID()
  for_user_id?: string;
}

export class RushFollowUpDto implements RushFollowUpView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  follow_up_on: string | null;

  @ApiProperty({ type: String, nullable: true })
  follow_up_note: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  follow_up_user_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  follow_up_user_name: string | null;
}

/** @driftguard */
export type RushContactDtoMissingFields = AssertNever<
  Exclude<keyof RushContactView, keyof RushContactDto>
>;

/** @driftguard */
export type RushPipelineCandidateDtoMissingFields = AssertNever<
  Exclude<keyof RushPipelineCandidate, keyof RushPipelineCandidateDto>
>;

/** @driftguard */
export type RushPipelineCandidateDtoExtraFields = AssertNever<
  Exclude<keyof RushPipelineCandidateDto, keyof RushPipelineCandidate>
>;

/** @driftguard */
export type RushStageDtoMissingFields = AssertNever<
  Exclude<keyof RushStage, keyof RushStageDto>
>;

/** @driftguard */
export type RushNoteDtoMissingFields = AssertNever<
  Exclude<keyof RushNoteView, keyof RushNoteDto>
>;
