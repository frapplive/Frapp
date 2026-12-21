import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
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
import { HouseClassDto } from './house.dto';
import { InviteHouseDto } from './invite.dto';
import {
  RUSH_CLOSED_REASONS,
  RUSH_CONTACT_KINDS,
  RUSH_CONTACT_NOTE_MAX,
  RUSH_FOLLOW_UP_NOTE_MAX,
  RUSH_STALE_DAYS_MAX,
  RUSH_BID_EXPIRY_DAYS_MAX,
  RUSH_BID_EXPIRY_DAYS_MIN,
  RUSH_BID_DECLINE_NOTE_MAX,
  RUSH_BID_RESCIND_REASON_MAX,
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
  type RushClosedReason,
  type RushContactKind,
  type RushManualClosedReason,
  type RushStageCategory,
} from '@repo/validation';
import type {
  RushContactView,
  RushNoteView,
  RushPipeline,
  RushPipelineCandidate,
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
import type {
  RushBidConfirmationPreview,
  RushBidResult,
} from '../../application/services/rush-bid.service';
import type { AssertNever } from './drift-guard';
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

export class RushPipelineCandidateDto implements RushPipelineCandidate {
  @ApiProperty({ format: 'uuid' })
  id: string;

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
    description: 'Ballot count. Absent without `rush:view_results`.',
  })
  vote_count?: number;

  @ApiProperty()
  viewer_has_voted: boolean;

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
    enum: RUSH_BID_STATES,
    description:
      'The bid’s full state; `bid_status` is its two-value form for shipped clients. A recorded acceptance stays `extended`, with `bid_acceptance_recorded_at` set, until it is confirmed.',
  })
  bid_state: RushBidState;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_extended_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  bid_extended_by_name: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_expires_at: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_acceptance_recorded_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  bid_acceptance_recorded_by_name: string | null;

  @ApiProperty({
    description:
      'Whether the PNM was emailed the one-tap confirmation. The address is never returned.',
  })
  bid_confirm_emailed: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_answered_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  bid_answered_by_name: string | null;

  @ApiProperty({ enum: ['member', 'pnm', 'system'], nullable: true })
  bid_answered_via: RushBidAnsweredVia | null;

  @ApiProperty({ type: String, nullable: true })
  bid_rescind_reason: string | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'On an accepted bid: whether the seat was saved (#6561), the invite bound to the PNM’s rush email that the new member walks in with. No invite email goes out. Null on any other.',
  })
  bid_invite_sent: boolean | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the PNM said “That wasn’t me” to a recorded acceptance (#6561); the bid stays extended. Always sent; optional in the contract so older builds’ fixtures still type.',
  })
  bid_disowned_at?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_BID_DECLINE_NOTE_MAX,
    description:
      'The PNM’s note with their decline (#6561). Only for a viewer holding `rush:manage`; absent for anyone else.',
  })
  bid_decline_note?: string | null;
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
    minimum: RUSH_BID_EXPIRY_DAYS_MIN,
    maximum: RUSH_BID_EXPIRY_DAYS_MAX,
    description: 'Days a bid stays open before it expires.',
  })
  bid_expiry_days: number;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The role an accepted PNM’s invite carries, as picked. Null means the default.',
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
      'Where the day’s sign-ups card is posted (#5985), and a bid’s yes (#6561). Null posts neither.',
  })
  card_channel_id: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The class a bid is extended into (#6561). Null means the chapter’s newest class, or none when it keeps no classes. Always sent; optional in the contract for older builds.',
  })
  new_member_class_id?: string | null;

  @ApiPropertyOptional({
    description:
      'Whether the bid-night screen is on (#6561): counts only, never names. On by default. Always sent; optional in the contract for older builds.',
  })
  bid_night_screen?: boolean;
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
    minimum: RUSH_BID_EXPIRY_DAYS_MIN,
    maximum: RUSH_BID_EXPIRY_DAYS_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(RUSH_BID_EXPIRY_DAYS_MIN)
  @Max(RUSH_BID_EXPIRY_DAYS_MAX)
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
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The class a bid is extended into; one of this chapter’s classes. Null means the newest.',
  })
  @IsOptional()
  @IsUUID()
  new_member_class_id?: string | null;

  @ApiPropertyOptional({
    description: 'Turn the bid-night screen on or off.',
  })
  @IsOptional()
  @IsStrictBoolean()
  bid_night_screen?: boolean;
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
  @IsBoolean()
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

export class RushBidDto implements RushBidResult {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: RUSH_BID_STATES,
    description:
      'The bid’s full state. A recorded acceptance stays `extended`, with `bid_acceptance_recorded_at` set, until it is confirmed.',
  })
  bid_state: RushBidState;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_extended_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  bid_extended_by_name: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_expires_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Set while a recorded acceptance waits for confirmation.',
  })
  bid_acceptance_recorded_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  bid_acceptance_recorded_by_name: string | null;

  @ApiProperty({
    description:
      'Whether the PNM was emailed the one-tap confirmation. The address is never returned.',
  })
  bid_confirm_emailed: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  bid_answered_at: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Who recorded the decline, confirmed or rescinded; null for the PNM and for an expiry.',
  })
  bid_answered_by_name: string | null;

  @ApiProperty({
    enum: ['member', 'pnm', 'system'],
    nullable: true,
    description:
      '`member` by a member, `pnm` by the PNM’s own tap, `system` by expiry.',
  })
  bid_answered_via: RushBidAnsweredVia | null;

  @ApiProperty({ type: String, nullable: true })
  bid_rescind_reason: string | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'On an accepted bid: whether the seat was saved (#6561), the invite bound to the PNM’s rush email that the new member walks in with. No invite email goes out. Null on any other.',
  })
  bid_invite_sent: boolean | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the PNM said “That wasn’t me” to a recorded acceptance (#6561); the bid stays extended. Always sent; optional in the contract so older builds’ fixtures still type.',
  })
  bid_disowned_at?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_BID_DECLINE_NOTE_MAX,
    description:
      'The PNM’s note with their decline (#6561). Only for a viewer holding `rush:manage`; absent for anyone else.',
  })
  bid_decline_note?: string | null;

  @ApiPropertyOptional({
    description:
      'On a confirmation: whether the accepted PNM’s seat was saved (#6561). No invite email goes out.',
  })
  invite_sent?: boolean;
}

export class RecordRushAcceptanceDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 320,
    description:
      'The PNM’s email for the one-tap confirmation and the invite. Omit to use a linked member’s account email; with neither, only `rush:manage` can confirm. Never shown to members.',
  })
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null;
}

export class RescindRushBidDto {
  @ApiProperty({ maxLength: RUSH_BID_RESCIND_REASON_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(RUSH_BID_RESCIND_REASON_MAX)
  reason: string;
}

export class RushBidConfirmTokenDto {
  @ApiProperty({ description: 'The token from the emailed link’s fragment.' })
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token: string;
}

export class RushBidConfirmationPreviewDto implements RushBidConfirmationPreview {
  @ApiProperty()
  chapter_name: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The bid’s chapter (#6561): after Yes and sign-in, the page looks for a waiting invite (`GET /v1/invites/mine`) in it, else says Wrong account.',
  })
  chapter_id?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The address the seat is saved for (the email the member typed), masked ("l•••@state.edu"), for the Wrong account line.',
  })
  masked_email?: string | null;

  @ApiProperty({ type: String, nullable: true })
  recorded_by_name: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expires_at: string | null;

  @ApiProperty({
    enum: ['waiting', 'confirmed', 'closed'],
    description:
      '`waiting`: confirming will accept. `confirmed`: this request confirmed it. `closed`: nothing to confirm.',
  })
  status: 'waiting' | 'confirmed' | 'closed';

  @ApiPropertyOptional({
    description:
      'On the tap that confirmed it: whether the seat was saved (#6561). No invite email goes out.',
  })
  invite_sent?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'The page’s read only (#6561): when the member recorded the yes ("Dev Patel marked your paper bid · February 10, 9:14 PM").',
  })
  recorded_at?: string | null;

  @ApiPropertyOptional({
    type: HouseClassDto,
    nullable: true,
    description: 'The page’s read only (#6561): the bid’s class.',
  })
  class?: HouseClassDto | null;

  @ApiPropertyOptional({
    description:
      'The page’s read only (#6561): the class’s bids accepted ("3 of 5 in Spring 2027 have said yes"), only while the confirm is waiting; 0 otherwise.',
  })
  class_yes?: number;

  @ApiPropertyOptional({
    description:
      'The page’s read only (#6561): the class’s bids in play, accepted and still out, only while the confirm is waiting; 0 otherwise.',
  })
  class_size?: number;

  @ApiPropertyOptional({
    type: InviteHouseDto,
    nullable: true,
    description:
      'The page’s read only (#6561): the chapter’s house with no names, sent only while the confirm is waiting.',
  })
  house?: InviteHouseDto | null;
}

/** `POST /v1/rush/bid-confirmations/disown`: "That wasn't me" (#6561). */
export class RushBidDisownResultDto {
  @ApiProperty({ enum: ['disowned'] })
  status: 'disowned';

  @ApiProperty()
  chapter_name: string;
}
