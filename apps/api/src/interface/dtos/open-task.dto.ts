import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  OPEN_TASK_SCOPES,
  POINTS_ADJUSTMENT_MAX,
  TASK_PEOPLE_MAX,
  TASK_PROOF_KINDS,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_TITLE_MAX_LENGTH,
  type OpenTaskScope,
  type TaskProofKind,
} from '@repo/validation';
import type {
  OpenTaskStatus,
  OpenTaskView,
} from '#domain/entities/open-task.entity';
import { TASK_ALSO_ROLES_MAX } from '#domain/constants/field-limits';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import type { AssertNever } from './drift-guard';

const OPEN_TASK_STATUSES = ['open', 'claimed'] as const;

/**
 * Who may claim a posting: `role_id`, `group_id`, `tier_id` or `user_ids`,
 * at most one, or none for anyone in the chapter. A new posting's body
 * carries these; an edit sends them as `claim_scope`.
 */
export class OpenTaskClaimScopeDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only this role’s holders may claim it, whatever their Tasks switches say. The chapter’s Everyone role means anyone; a role nobody holds is a 400 ("Nobody holds that role yet").',
  })
  @IsOptional()
  @IsUUID()
  role_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only this chapter group’s members (a pledge class, class year or major) may claim it, less whoever holds a role whose `included_in_tasks` is off (#8816). An empty group is a 400.',
  })
  @IsOptional()
  @IsUUID()
  group_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only the members holding a role in this tier may claim it (#5473), less whoever holds a role whose `included_in_tasks` is off. A tier holding the chapter’s Everyone role means anyone; a tier nobody holds a role in is a 400.',
  })
  @IsOptional()
  @IsUUID()
  tier_id?: string;

  @ApiPropertyOptional({
    type: [String],
    minItems: 1,
    maxItems: TASK_PEOPLE_MAX,
    description:
      'Only these people may claim it. Each must be a member of the chapter.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TASK_PEOPLE_MAX)
  @IsUUID(undefined, { each: true })
  user_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: TASK_ALSO_ROLES_MAX,
    description:
      'For anyone in the chapter only (400 with any of the others): roles whose `included_in_tasks` is off whose holders may claim it too (#8816). Without them, "anyone" is everyone those switches include.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TASK_ALSO_ROLES_MAX)
  @IsUUID(undefined, { each: true })
  also_role_ids?: string[];

  @ApiPropertyOptional({
    description:
      'For anyone in the chapter only: members who hold none of its base roles, New Member, Actives and Alumni, may claim it too (#8816). Default false.',
  })
  @IsOptional()
  @IsStrictBoolean()
  also_no_base_role?: boolean;
}

/**
 * `POST /v1/open-tasks` (2026-11-18): a task up for grabs. The task's own
 * fields are a task's; who may claim it is {@link OpenTaskClaimScopeDto}'s.
 */
export class CreateOpenTaskDto extends OpenTaskClaimScopeDto {
  @ApiProperty({ maxLength: TASK_TITLE_MAX_LENGTH })
  @IsString()
  @MaxLength(TASK_TITLE_MAX_LENGTH)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Due date (YYYY-MM-DD)' })
  @IsDateString()
  due_date: string;

  @ApiPropertyOptional({
    description:
      'The moment it is due, when it has a time of day (ISO 8601 with an offset), on `due_date` as the creator sees it.',
    format: 'date-time',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  due_at?: string;

  @ApiPropertyOptional({
    description: 'Points the claimed task awards when an officer confirms it.',
    minimum: 0,
    maximum: POINTS_ADJUSTMENT_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POINTS_ADJUSTMENT_MAX)
  point_reward?: number;

  @ApiPropertyOptional({
    enum: TASK_PROOF_KINDS,
    description: 'What Mark done needs on the claimed task. Default `none`.',
  })
  @IsOptional()
  @IsIn(TASK_PROOF_KINDS)
  proof_kind?: TaskProofKind;

  @ApiPropertyOptional({
    description:
      'The checklist the claimed task starts with, in order. Blank lines are dropped.',
    type: [String],
    maxItems: TASK_SUBTASKS_MAX,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TASK_SUBTASKS_MAX)
  @IsString({ each: true })
  @MaxLength(TASK_SUBTASK_TITLE_MAX_LENGTH, { each: true })
  subtasks?: string[];
}

/**
 * `PATCH /v1/open-tasks/:id`: an officer's edit while it is open. Omitted
 * fields stay; `null` clears `description`, `due_at` and `point_reward`.
 * `claim_scope` changes who may claim it (#6302).
 */
export class UpdateOpenTaskDto {
  @ApiPropertyOptional({ maxLength: TASK_TITLE_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(TASK_TITLE_MAX_LENGTH)
  title?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ description: 'Due date (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  due_date?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'date-time',
    description:
      'The moment it is due, or null to take its time off. Send it with `due_date`: the pair must agree.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  due_at?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: POINTS_ADJUSTMENT_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POINTS_ADJUSTMENT_MAX)
  point_reward?: number | null;

  @ApiPropertyOptional({ enum: TASK_PROOF_KINDS })
  @IsOptional()
  @IsIn(TASK_PROOF_KINDS)
  proof_kind?: TaskProofKind;

  @ApiPropertyOptional({
    description: 'The whole checklist as it should stand, in order.',
    type: [String],
    maxItems: TASK_SUBTASKS_MAX,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TASK_SUBTASKS_MAX)
  @IsString({ each: true })
  @MaxLength(TASK_SUBTASK_TITLE_MAX_LENGTH, { each: true })
  subtasks?: string[];

  @ApiPropertyOptional({
    type: () => OpenTaskClaimScopeDto,
    description:
      'Who may claim it from now on (#6302), checked as a new posting’s is; `{}` is anyone in the chapter. Members who may claim it now and couldn’t before, the editor aside, get the "Up for grabs" push.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => OpenTaskClaimScopeDto)
  claim_scope?: OpenTaskClaimScopeDto;
}

/** `POST /v1/open-tasks/:id/assign`. */
export class AssignOpenTaskDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Who gets it: any member of the chapter, eligible to claim it or not.',
  })
  @IsUUID()
  assignee_id: string;
}

/** A task up for grabs as its reads return it. */
export class OpenTaskDto implements OpenTaskView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The officer who posted it. The claimed task names them as its creator, so they review it.',
  })
  created_by: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ format: 'date' })
  due_date: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  due_at: string | null;

  @ApiProperty({ type: Number, nullable: true })
  point_reward: number | null;

  @ApiProperty({ enum: TASK_PROOF_KINDS })
  proof_kind: TaskProofKind;

  @ApiProperty({
    type: [String],
    description: 'The checklist the claimed task starts with, in order.',
  })
  subtask_titles: string[];

  @ApiProperty({
    enum: OPEN_TASK_SCOPES,
    description:
      'Who may claim it: `chapter` (anyone), `role` (its holders), `group` (its members), `tier` (everyone holding a role in it, #5473) or `people` (`scope_user_ids`). Whoever holds a role whose `included_in_tasks` is off may only when a role or person names them, or `also_role_ids` does (#8816); `viewer_can_claim` is the answer.',
  })
  scope: OpenTaskScope;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The role or group, for `role` and `group`.',
  })
  scope_id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'That role’s or group’s name as it reads now, or as it was when posted once it’s deleted. "Someone in Philanthropy Chair".',
  })
  scope_name: string | null;

  @ApiProperty({
    type: [String],
    nullable: true,
    description: 'The people who may claim it, for `people`.',
  })
  scope_user_ids: string[] | null;

  @ApiProperty({
    type: [String],
    description:
      'For `chapter`: roles whose holders may claim it though their `included_in_tasks` is off (#8816).',
  })
  also_role_ids: string[];

  @ApiProperty({
    description:
      'For `chapter`: whether members who hold none of the base roles may claim it (#8816).',
  })
  also_no_base_role: boolean;

  @ApiProperty({
    type: [String],
    description:
      'Roles whose holders can’t claim it, whatever names them: Alumni, on postings made before the switches (#8816). Empty on later ones.',
  })
  skips_role_ids: string[];

  @ApiProperty({ enum: OPEN_TASK_STATUSES })
  status: OpenTaskStatus;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  claimed_task_id: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  claimed_by: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  claimed_at: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The minutes it was suggested from (#5562), or null. Read the meeting for its name, which the reader may not be allowed to.',
  })
  meeting_id: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;

  @ApiProperty({
    description: 'How many members may claim it now.',
  })
  eligible_count: number;

  @ApiProperty({ description: 'Whether the reader may claim it now.' })
  viewer_can_claim: boolean;
}

/**
 * Fields of a task up for grabs that {@link OpenTaskDto} forgot to declare.
 * Must be `never`.
 * @driftguard
 */
export type OpenTaskDtoMissingFields = AssertNever<
  Exclude<keyof OpenTaskView, keyof OpenTaskDto>
>;

/**
 * Fields {@link OpenTaskDto} declares that the read doesn't carry. Must be
 * `never`.
 * @driftguard
 */
export type OpenTaskDtoExtraFields = AssertNever<
  Exclude<keyof OpenTaskDto, keyof OpenTaskView>
>;
