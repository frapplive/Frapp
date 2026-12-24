import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { splitIdList } from './id-list-query';
import { IsRepeatRule } from '../decorators/is-repeat-rule.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CHANNEL_ACCESS_ENTRY_PATTERN,
  MAX_REPEAT_RULE_LENGTH,
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_PEOPLE_MAX,
  TASK_PROOF_KINDS,
  TASK_SUGGESTION_AUDIENCES,
  TASK_TITLE_MAX_LENGTH,
  AI_SUGGESTION_DISMISS_REASONS,
  ASK_CARD_STATES,
  ASK_CARD_STATES_MAX,
  type AskCardState,
  type AiSuggestionDismissReasonCode,
  NEXT_AGENDA_OUTCOMES,
  type NextAgendaOutcomeKind,
  type TaskProofKind,
  type TaskSuggestionAudience,
  EVENT_AGENDA_ITEM_MAX,
  EVENT_ATTENDANCE_STATUSES,
  EVENT_TIMINGS,
  type EventTiming,
  type EventAttendanceStatus,
} from '@repo/validation';
import {
  AI_SUGGESTION_KINDS,
  AI_SUGGESTION_SOURCE_TYPES,
  AI_SUGGESTION_STATUSES,
  type AiSuggestion,
  type AiSuggestionKind,
  type AiSuggestionSourceType,
  type AiSuggestionStatus,
} from '#domain/entities/ai-suggestion.entity';
import { AI_SUGGESTION_DECIDE_MAX } from '../../application/services/ai-suggestion.service';
import type { NextAgendaOutcome } from '../../application/services/minutes-next-agenda.service';
import type {
  AiSuggestionDecideOutcome,
  AiSuggestionDecisionResult,
} from '../../application/services/ai-suggestion.service';
import { readEventPayload } from '../../application/services/ai-suggestion-event-kind';
import {
  readTaskPayload,
  TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH,
} from '../../application/services/ai-suggestion-task-kind';
import {
  POINTS_SUGGESTION_MAX_MEMBERS,
  readPointsPayload,
} from '../../application/services/ai-suggestion-points-kind';
import { readNewEventPayload } from '../../application/services/ai-suggestion-new-event-kind';
import {
  AGENDA_ITEMS_CARD_MAX,
  EVENT_CHANGE_FIELDS,
  canChangeSeries,
  readAgendaItemsPayload,
  readEventChangePayload,
  type EventChangeField,
} from '../../application/services/ai-suggestion-event-edit-kinds';

function changeOf(row: AiSuggestion): EventChangeSuggestionDto | null {
  const change = readEventChangePayload(row.payload);
  return change
    ? {
        event: change.event,
        repeats: change.repeats && canChangeSeries(change.changes),
        scope: change.scope,
        changes: change.changes,
      }
    : null;
}

function eventOf(row: AiSuggestion): EventSuggestionDto {
  const { name, last_year_at, last_year_date, times } = readEventPayload(
    row.payload,
  );
  return {
    name,
    last_year_at,
    ...(last_year_date ? { last_year_date } : {}),
    times,
  };
}

export class ListAiSuggestionsQueryDto {
  @ApiPropertyOptional({
    enum: AI_SUGGESTION_SOURCE_TYPES,
    description:
      'Only suggestions drawn from this source. Send with `source_id`.',
  })
  @IsOptional()
  @IsIn(AI_SUGGESTION_SOURCE_TYPES)
  source_type?: AiSuggestionSourceType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  source_id?: string;
}

/**
 * An officer's changes to a suggested task before accepting it. Omitted
 * fields stay as suggested. `point_reward` is the officer adding points by
 * hand: a task suggested from minutes never proposes any itself.
 */
export class TaskSuggestionEditsDto {
  @ApiPropertyOptional({ maxLength: TASK_TITLE_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(TASK_TITLE_MAX_LENGTH)
  title?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'Who the task is for. Required to accept when none was suggested, unless `assignee_ids` or `audience` is set. "Who" is one answer: an edit that sends any of `assignee_id`, `assignee_ids`, `audience`, `audience_role_id` and `audience_group_id` replaces it with what those say, so setting this alone clears the rest.',
  })
  @IsOptional()
  @IsUUID()
  assignee_id?: string | null;

  @ApiPropertyOptional({
    type: [String],
    nullable: true,
    maxItems: TASK_PEOPLE_MAX,
    description:
      'Several people (2026-11-18): with no `audience`, accepting gives each their own copy; with `audience: "someone"`, it posts one task up for grabs that one of them claims. A list of one is that person.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TASK_PEOPLE_MAX)
  @IsUUID(undefined, { each: true })
  assignee_ids?: string[] | null;

  @ApiPropertyOptional({
    type: String,
    enum: TASK_SUGGESTION_AUDIENCES,
    nullable: true,
    description:
      'A task for a group instead of one person: `everyone` gives each member of it their own copy (#4295 step 3); `someone` (2026-11-18) posts one task up for grabs that one of them claims, and the accept’s result id is then the posting’s. The group is the chapter, narrowed by `audience_role_id` or `audience_group_id`, or for `someone` by `assignee_ids`.',
  })
  @IsOptional()
  @IsIn(TASK_SUGGESTION_AUDIENCES)
  audience?: TaskSuggestionAudience | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'With `audience`: only this role’s holders (2026-11-18).',
  })
  @IsOptional()
  @IsUUID()
  audience_role_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'With `audience`: only this chapter group’s members (2026-11-18).',
  })
  @IsOptional()
  @IsUUID()
  audience_group_id?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'With `audience`: only the members holding a role in this tier (#5473, 2026-11-22).',
  })
  @IsOptional()
  @IsUUID()
  audience_tier_id?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Points awarded on completion (2026-11-22); null or 0 for none.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POINTS_ADJUSTMENT_MAX)
  point_reward?: number | null;

  @ApiPropertyOptional({
    enum: TASK_PROOF_KINDS,
    nullable: true,
    description: 'What Mark done needs (2026-11-22).',
  })
  @IsOptional()
  @IsIn(TASK_PROOF_KINDS)
  proof_kind?: TaskProofKind | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The tier, role or group the task is from (#5473): `tier:<id>`, `role:<id>` or `group:<id>`, or null for none. The officer accepting must be in it.',
  })
  @IsOptional()
  @IsString()
  @Matches(CHANNEL_ACCESS_ENTRY_PATTERN)
  followed_by?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_REPEAT_RULE_LENGTH,
    description:
      'How the task repeats (#6666), in the `recurrence_rule` format of `POST /v1/tasks`, or null for a task that doesn’t repeat. Only for a task for one member with a due date, and from nobody.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPEAT_RULE_LENGTH)
  @IsRepeatRule({ task: true })
  recurrence_rule?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Due date (YYYY-MM-DD). Required to accept when none was suggested.',
  })
  @IsOptional()
  @IsDateString()
  due_date?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'date-time',
    description:
      'The moment it is due, or null for no time. A new `due_date` sent without it clears the time.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  due_at?: string | null;

  @ApiPropertyOptional({ type: [String], maxItems: TASK_SUBTASKS_MAX })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TASK_SUBTASKS_MAX)
  @IsString({ each: true })
  @MaxLength(TASK_SUBTASK_TITLE_MAX_LENGTH, { each: true })
  subtasks?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'A task the chapter already has that this suggestion is (#5562, "Already a task"). When set, nothing is made and every other field is ignored: the accept records that task as the suggestion\'s, so the action item it came from follows that task. It must be a task in the chapter.',
  })
  @IsOptional()
  @IsUUID()
  existing_task_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'An event this suggestion became (#8159): one the officer just made in New event from the card\'s Event side, or one the chapter already had ("Same event"). When set, nothing is made and every other field is ignored: the accept records that event as the suggestion\'s result, and the action item it came from shows the event. It must be an event in the chapter the officer can see. Never sent with `existing_task_id`.',
  })
  @IsOptional()
  @IsUUID()
  existing_event_id?: string;
}

/**
 * An officer's changes to a proposed points change before confirming it
 * (#718). Omitted fields stay as proposed.
 */
export class PointsSuggestionEditsDto {
  @ApiPropertyOptional({
    minimum: -POINTS_ADJUSTMENT_MAX,
    maximum: POINTS_ADJUSTMENT_MAX,
    description: 'Points for each member. Negative takes points away. Not 0.',
  })
  @IsOptional()
  @IsInt()
  @NotEquals(0)
  @Min(-POINTS_ADJUSTMENT_MAX)
  @Max(POINTS_ADJUSTMENT_MAX)
  amount?: number;

  @ApiPropertyOptional({ maxLength: POINTS_REASON_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(POINTS_REASON_MAX_LENGTH)
  reason?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: POINTS_SUGGESTION_MAX_MEMBERS,
    description:
      'The whole list of members it is for, replacing the proposed one. Each must be in the chapter when it is confirmed; one who is not is left out and counted.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(POINTS_SUGGESTION_MAX_MEMBERS)
  @IsUUID(undefined, { each: true })
  target_user_ids?: string[];
}

/**
 * How a suggested event is accepted (#3930): the officer adds the event
 * through the ordinary event form and route, then names it here. The accept
 * records it; it never makes an event.
 */
export class EventSuggestionAcceptDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The event the caller added from this suggestion. It must be in the chapter and made by the caller.',
  })
  @IsUUID()
  event_id: string;
}

/**
 * How a proposed event is accepted after the member changed it in the
 * ordinary event form (the card's Edit, #5117): the form made the event
 * through its own route, and the accept records it instead of making one.
 */
export class NewEventSuggestionAcceptDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The event the caller added from this proposal in the event form. It must be in the chapter and made by the caller. When set, nothing else is read.',
  })
  @IsOptional()
  @IsUUID()
  event_id?: string;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: POINTS_ADJUSTMENT_MAX,
    description:
      'Points for coming, typed on the card: needed when the proposal has none.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POINTS_ADJUSTMENT_MAX)
  point_value?: number;
}

/** How an agenda card is confirmed (#7997): the event picked, the items kept. */
export class AgendaItemsSuggestionAcceptDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The event to add to: one of the events the card offers. Left out, the first.',
  })
  @IsOptional()
  @IsUUID()
  event_id?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: AGENDA_ITEMS_CARD_MAX,
    description:
      'The items to add, when the member took some off: only items the card holds are kept.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(AGENDA_ITEMS_CARD_MAX)
  @IsString({ each: true })
  @MaxLength(EVENT_AGENDA_ITEM_MAX, { each: true })
  items?: string[];
}

/** How an event change is confirmed (#7997): for a repeating event, which. */
export class EventChangeSuggestionAcceptDto {
  @ApiPropertyOptional({
    enum: ['instance', 'series'],
    description:
      'For a repeating event: this meeting only, or every one from it on. Left out, this one.',
  })
  @IsOptional()
  @IsIn(['instance', 'series'])
  scope?: 'instance' | 'series';
}

export type AiSuggestionDismissReason = AiSuggestionDismissReasonCode;

export class DismissAiSuggestionDto {
  @ApiPropertyOptional({
    enum: AI_SUGGESTION_DISMISS_REASONS,
    description:
      'Why, when the member said: `already_doing` (the chapter already does what was suggested), `not_a_task`, `already_done`, `wrong_details` (wrong person, day or words) or `other`. Kept as a code in the change log (2026-12-01). Left out for a plain dismissal.',
  })
  @IsOptional()
  @IsIn(AI_SUGGESTION_DISMISS_REASONS)
  reason?: AiSuggestionDismissReason;
}

/**
 * What the card filled in where the suggestion said nothing (2026-12-01),
 * so the change log compares what the officer saved with what they were
 * shown. Never changes what the accept makes: that is the edits alone.
 */
export class AiSuggestionGuessDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The member the card suggested where the suggestion named nobody.',
  })
  @IsOptional()
  @IsUUID()
  assignee_id?: string;

  @ApiPropertyOptional({
    description:
      'The due day (YYYY-MM-DD) the card suggested where the suggestion named none.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  due_date?: string;
}

export class AcceptAiSuggestionDto {
  @ApiPropertyOptional({
    type: AiSuggestionGuessDto,
    description:
      'What the card guessed where the suggestion said nothing, for the change log only (2026-12-01).',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AiSuggestionGuessDto)
  guessed?: AiSuggestionGuessDto;

  @ApiPropertyOptional({
    type: TaskSuggestionEditsDto,
    description: 'Changes to a suggested task, for edit-then-accept.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => TaskSuggestionEditsDto)
  task?: TaskSuggestionEditsDto;

  @ApiPropertyOptional({
    type: PointsSuggestionEditsDto,
    description: 'Changes to a proposed points change, for edit-then-accept.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PointsSuggestionEditsDto)
  points?: PointsSuggestionEditsDto;

  @ApiPropertyOptional({
    type: EventSuggestionAcceptDto,
    description: 'Required to accept a suggested event.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventSuggestionAcceptDto)
  event?: EventSuggestionAcceptDto;

  @ApiPropertyOptional({
    type: NewEventSuggestionAcceptDto,
    description:
      'For a proposed event the caller already added in the event form: records it instead of making one.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => NewEventSuggestionAcceptDto)
  new_event?: NewEventSuggestionAcceptDto;

  @ApiPropertyOptional({
    type: AgendaItemsSuggestionAcceptDto,
    description: 'For agenda items: the event picked and the items kept.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AgendaItemsSuggestionAcceptDto)
  agenda_items?: AgendaItemsSuggestionAcceptDto;

  @ApiPropertyOptional({
    type: EventChangeSuggestionAcceptDto,
    description: 'For a change to a repeating event: which meetings.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventChangeSuggestionAcceptDto)
  event_change?: EventChangeSuggestionAcceptDto;
}

export class AiSuggestionDecideItemDto extends AcceptAiSuggestionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id: string;

  @ApiProperty({ enum: ['accept', 'dismiss'] })
  @IsIn(['accept', 'dismiss'])
  action: 'accept' | 'dismiss';

  @ApiPropertyOptional({
    enum: AI_SUGGESTION_DISMISS_REASONS,
    description: 'With `dismiss`: why, as `POST …/dismiss` takes it.',
  })
  @IsOptional()
  @IsIn(AI_SUGGESTION_DISMISS_REASONS)
  reason?: AiSuggestionDismissReason;
}

export class DecideAiSuggestionsDto {
  @ApiProperty({
    type: [AiSuggestionDecideItemDto],
    maxItems: AI_SUGGESTION_DECIDE_MAX,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(AI_SUGGESTION_DECIDE_MAX)
  @ValidateNested({ each: true })
  @Type(() => AiSuggestionDecideItemDto)
  items: AiSuggestionDecideItemDto[];
}

export class TaskSuggestionEventDto {
  @ApiProperty({
    description:
      'The event\'s own name, as the drafter named it ("Rush postering night").',
  })
  name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date',
    description: 'Its day, when the minutes named one.',
  })
  date: string | null;
}

export class TaskSuggestionDto {
  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'Null when no name or role was said for it, or when it is for a group or several people: the screen shows "Who?" or who it is for.',
  })
  assignee_id: string | null;

  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'Several people (2026-11-18): a copy each, or with `audience: "someone"` one task that one of them claims.',
  })
  assignee_ids: string[] | null;

  @ApiProperty({
    type: String,
    enum: TASK_SUGGESTION_AUDIENCES,
    nullable: true,
    description:
      '`everyone`: accepting gives each member of the group their own copy (#4295 step 3). `someone`: accepting posts one task up for grabs (2026-11-18). The group is the chapter unless `audience_role_id`, `audience_group_id` or (for `someone`) `assignee_ids` narrows it.',
  })
  audience: TaskSuggestionAudience | null;

  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  audience_role_id: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  audience_group_id: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description:
      'With `audience`: only the members holding a role in this tier (2026-11-22).',
  })
  audience_tier_id?: string;

  @ApiPropertyOptional({
    type: Boolean,
    enum: [true],
    description:
      'Present, and `true`, only on a suggestion from minutes whose action item is for everyone the meeting invites (#6631). No other who-field is set with it. Accepting it as shown gives each invited member who can be given a task their own copy, read at that moment; an edit that names anyone replaces it.',
  })
  meeting_invited?: true;

  @ApiPropertyOptional({
    description:
      'Points on completion (2026-11-22). Only a Frapp Intelligence card proposes them, or an officer edit sets them.',
  })
  point_reward?: number;

  @ApiPropertyOptional({
    enum: TASK_PROOF_KINDS,
    description:
      'What Mark done needs, when it is more than nothing (2026-11-22).',
  })
  proof_kind?: TaskProofKind;

  @ApiPropertyOptional({
    type: String,
    description:
      'The tier, role or group the task is from (#5473): `tier:<id>`, `role:<id>` or `group:<id>`.',
  })
  followed_by?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'How the task repeats (#6666), in the `recurrence_rule` format of `POST /v1/tasks`. Only a Frapp Intelligence card proposes one, or an officer edit sets it. Absent: it doesn’t repeat.',
  })
  recurrence_rule?: string;

  @ApiProperty({ type: String, nullable: true, format: 'date' })
  due_date: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  due_at: string | null;

  @ApiProperty({ type: [String] })
  subtasks: string[];

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description:
      'Present on a "this time last year" suggestion: the day last year\'s task, its source, was due.',
  })
  last_year_on?: string;

  @ApiPropertyOptional({
    type: TaskSuggestionEventDto,
    description:
      "Present on a suggestion from minutes whose action item describes an event to hold (#8159): the card's Task / Event switch starts on Event, and Create event opens New event with this name and day. Absent: read it as a task.",
  })
  event?: TaskSuggestionEventDto;
}

export class EventSuggestionDto {
  @ApiProperty()
  name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description: 'When the source event started, last year.',
  })
  last_year_at: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description:
      "Last year's all-day or time-TBD event's first day, with no time zone: read it instead of `last_year_at`, which for such an event is only the saver's local midnight. Absent for a timed event, and on suggestions stored before it was added, so its absence doesn't mean the event was timed.",
  })
  last_year_date?: string;

  @ApiProperty({
    description: 'How many times it was held around then (a weekly series).',
  })
  times: number;
}

export class PointsSuggestionDto {
  @ApiProperty({ description: 'Points for each member. Negative takes away.' })
  amount: number;

  @ApiProperty()
  reason: string;

  @ApiProperty({ type: [String], description: 'The members it is for.' })
  target_user_ids: string[];

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'The event whose attendance the members were read from, when it was.',
  })
  event_id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "That event's name, for the card to say whose attendance it is.",
  })
  event_name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description: 'When that event started.',
  })
  event_start_time: string | null;
}

export class NewEventPointsFromDto {
  @ApiProperty({
    enum: ['type', 'event'],
    description:
      '`type`: the chapter event type of that name. `event`: its latest event of that name.',
  })
  kind: 'type' | 'event';

  @ApiProperty()
  name: string;
}

/** Who a proposed event invites (#5853): the event form's draft. */
export class NewEventAttendanceDto {
  @ApiProperty({
    enum: EVENT_ATTENDANCE_STATUSES,
    description: 'What the event asks of a member set apart by no entry.',
  })
  everyone: EventAttendanceStatus;

  @ApiProperty({
    type: 'object',
    additionalProperties: {
      type: 'string',
      enum: [...EVENT_ATTENDANCE_STATUSES],
    },
    description:
      'Each role (by id) set apart from `everyone`, with its status. A tier is listed as its roles.',
  })
  roles: Record<string, EventAttendanceStatus>;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Roles in `roles` that an event for everyone leaves out (`included_in_events` off, #8816), so each is invited even where its answer matches `everyone`. Absent reads as none.',
  })
  off?: readonly string[];

  @ApiPropertyOptional({
    description:
      'On the calendar only (#6099): nobody attends, `everyone` is `optional` and a role can only be `not_invited`.',
  })
  calendarOnly?: boolean;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: {
      type: 'string',
      enum: [...EVENT_ATTENDANCE_STATUSES],
    },
    description:
      "Members named one by one (#6304), by user id, with their own answer, which beats every role's. Absent reads as none.",
  })
  people?: Record<string, EventAttendanceStatus>;
}

/** An event the acting agent proposes to create (#718). */
export class NewEventSuggestionDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  location: string | null;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ format: 'date-time' })
  end_time: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Points for coming. Null when the caller did not say and nothing could be copied: accepting then needs `new_event.point_value`.',
  })
  point_value: number | null;

  @ApiProperty({
    type: NewEventPointsFromDto,
    nullable: true,
    description:
      'Where points the caller did not say were copied from. Null when they were said, typed, or are missing.',
  })
  points_from: NewEventPointsFromDto | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The chapter event type the event is one of, when one matched.',
  })
  event_type_id: string | null;

  @ApiProperty({
    description:
      'Whether everyone not set apart by `attendance` must attend. On a card with no `attendance`, whether everyone must.',
  })
  is_mandatory: boolean;

  @ApiProperty({
    type: NewEventAttendanceDto,
    nullable: true,
    description:
      "Who it invites, as the event form's draft. Null on a card made before invite lists, which invites everyone as `is_mandatory` says.",
  })
  attendance: NewEventAttendanceDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'One line for who is invited, in the chapter\'s names when the card was made ("Cabinet required, nobody else invited").',
  })
  attendance_line: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Who the roles and tiers on the card bring in, as people, by answer ("3 required: Alex Kim, Jordan Pike, Sam Lee"), so a role that brings in more people than meant shows before Confirm (#6359). A dozen names per answer, then "+N". Null when `attendance_line` already names everyone set apart, or on a card made before it.',
  })
  invitees_line: string | null;

  @ApiProperty({
    type: NewEventPointsFromDto,
    nullable: true,
    description:
      'The earlier event the invite list was copied from (`kind` is `event`), when nobody chose one.',
  })
  attendance_from: NewEventPointsFromDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The repeat the series is made with (the `recurrence_rule` format of `POST /v1/events`), or null for one event.',
  })
  recurrence_rule: string | null;

  @ApiProperty({
    enum: EVENT_TIMINGS,
    description:
      "How it happens (#6099): `timed`, `all_day` or `time_tbd`, as `POST /v1/events` takes it. A dated one's `start_time` and `end_time` are the midnights around its days in `time_zone`; draw `start_date` and `end_date`. `timed` on a card made before it.",
  })
  timing: EventTiming;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "A dated event's first day, YYYY-MM-DD. Null when timed.",
  })
  start_date: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "A dated event's last day, YYYY-MM-DD (its first for one day). Null when timed.",
  })
  end_date: string | null;

  @ApiProperty({
    description: 'The source hedged: it might not happen.',
  })
  is_tentative: boolean;

  @ApiProperty({
    description:
      'On the calendar only: nobody attends and it is worth no points. `attendance.calendarOnly` agrees.',
  })
  calendar_only: boolean;

  @ApiProperty({
    description:
      'A timed event whose end nobody gave: `end_time` is an hour after the start, and the card says the end was not given.',
  })
  end_guessed: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The IANA zone a dated event's days are midnights in: the asking member's. Null on a card made before #6099.",
  })
  time_zone: string | null;
}

/** An event an edit card names (#7997). */
export class EditedEventDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ format: 'date-time' })
  end_time: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A dated event’s first day (all day, or time to be set), YYYY-MM-DD.',
  })
  start_date: string | null;

  @ApiProperty({ type: String, nullable: true })
  end_date: string | null;
}

export class AgendaItemsSuggestionDto {
  @ApiProperty({ type: [String], description: 'The items to add, in order.' })
  items: string[];

  @ApiProperty({
    type: [EditedEventDto],
    description:
      'The events the member may have meant, likeliest first. None is over.',
  })
  events: EditedEventDto[];

  @ApiProperty({
    format: 'uuid',
    description: 'The event the items go to unless the member picks another.',
  })
  event_id: string;
}

export class EventChangeDto {
  @ApiProperty({ enum: EVENT_CHANGE_FIELDS })
  field: EventChangeField;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the event held when the card was made.',
  })
  before: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What it will hold.',
  })
  after: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Notes only: the text added to the end. Null when the notes are replaced.',
  })
  added: string | null;
}

export class EventChangeSuggestionDto {
  @ApiProperty({ type: EditedEventDto })
  event: EditedEventDto;

  @ApiProperty({
    description:
      'The event is one meeting of a repeating series and this change can go to every meeting from it on, so the card asks which. False for a new time or notes added to, which stay with this meeting.',
  })
  repeats: boolean;

  @ApiProperty({
    enum: ['instance', 'series'],
    description:
      'Where the change goes as prepared: this meeting, or every meeting from it on. The card starts from it; `series` only when `repeats`.',
  })
  scope: 'instance' | 'series';

  @ApiProperty({ type: [EventChangeDto] })
  changes: EventChangeDto[];
}

export class AiSuggestionSourceDto {
  @ApiProperty({ enum: AI_SUGGESTION_SOURCE_TYPES })
  type: AiSuggestionSourceType;

  @ApiProperty({ format: 'uuid' })
  id: string;
}

export class AiSuggestionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: AI_SUGGESTION_KINDS })
  kind: AiSuggestionKind;

  @ApiProperty({ enum: AI_SUGGESTION_STATUSES })
  status: AiSuggestionStatus;

  @ApiProperty({ type: AiSuggestionSourceDto })
  source: AiSuggestionSourceDto;

  @ApiProperty({
    format: 'uuid',
    description: 'Suggestions made together (one push) share it.',
  })
  batch_id: string;

  @ApiProperty({
    type: TaskSuggestionDto,
    nullable: true,
    description:
      'The suggested task, while it waits. Null for another kind, and once decided or expired (a decided suggestion keeps no text).',
  })
  task: TaskSuggestionDto | null;

  @ApiPropertyOptional({
    type: EventSuggestionDto,
    nullable: true,
    description:
      'The suggested event, while it waits. Null for another kind, and once decided or expired.',
  })
  event?: EventSuggestionDto | null;

  @ApiProperty({
    type: PointsSuggestionDto,
    nullable: true,
    description:
      'The proposed points change, while it waits. Null for another kind, and once decided or expired.',
  })
  points: PointsSuggestionDto | null;

  @ApiProperty({
    type: NewEventSuggestionDto,
    nullable: true,
    description:
      'The event the acting agent proposes to create, while it waits. Null for another kind, and once decided or expired.',
  })
  new_event: NewEventSuggestionDto | null;

  @ApiPropertyOptional({
    type: AgendaItemsSuggestionDto,
    nullable: true,
    description:
      'Items Ask proposes adding to an event’s agenda, while it waits. Null for another kind, and once decided or expired.',
  })
  agenda_items?: AgendaItemsSuggestionDto | null;

  @ApiPropertyOptional({
    type: EventChangeSuggestionDto,
    nullable: true,
    description:
      'A change Ask proposes to an existing event, while it waits. Null for another kind, and once decided or expired.',
  })
  event_change?: EventChangeSuggestionDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The words it came from, exactly as they appear in the source. Null when there are none to show.',
  })
  quote: string | null;

  @ApiProperty({ description: 'Accepted with changes.' })
  edited: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'What accepting made (a task id), once accepted.',
  })
  result_id: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  expires_at: string;

  static from(row: AiSuggestion): AiSuggestionDto {
    const waiting = row.status === 'pending';
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      source: { type: row.source_type, id: row.source_id },
      batch_id: row.batch_id,
      task:
        waiting && row.kind === 'task' ? readTaskPayload(row.payload) : null,
      points:
        waiting && row.kind === 'points'
          ? readPointsPayload(row.payload)
          : null,
      event: waiting && row.kind === 'event' ? eventOf(row) : null,
      new_event:
        waiting && row.kind === 'new_event'
          ? readNewEventPayload(row.payload)
          : null,
      agenda_items:
        waiting && row.kind === 'agenda_items'
          ? readAgendaItemsPayload(row.payload)
          : null,
      event_change:
        waiting && row.kind === 'event_change' ? changeOf(row) : null,
      quote: waiting ? row.quote : null,
      edited: row.edited,
      result_id: row.result_id,
      created_at: row.created_at,
      expires_at: row.expires_at,
    };
  }
}

/** The caller's own Ask cards to read the state of (#7740). */
export class AskCardStatesQueryDto {
  @ApiProperty({
    description: `Comma-separated suggestion ids, at most ${ASK_CARD_STATES_MAX}`,
    type: String,
    example:
      '3f0c1d9e-0000-4000-8000-000000000001,3f0c1d9e-0000-4000-8000-000000000002',
  })
  @Transform(({ value }: { value: unknown }) => splitIdList(value))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ASK_CARD_STATES_MAX)
  @IsUUID(undefined, { each: true })
  ids: string[];
}

export class AskCardStateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: ASK_CARD_STATES,
    description:
      '`pending` still waiting; `accepted` or `dismissed` decided; `expired` ran out; `unavailable` waiting but the caller can no longer act on it.',
  })
  state: AskCardState;

  @ApiProperty({
    type: () => AiSuggestionDto,
    nullable: true,
    description:
      'The card itself, when it is still waiting and the caller can act on it; null otherwise (and while it is being confirmed).',
  })
  suggestion: AiSuggestionDto | null;
}

export class AskCardStatesDto {
  @ApiProperty({
    type: [AskCardStateDto],
    description:
      "One per id that is one of the caller's own Ask cards; any other id is left out.",
  })
  items: AskCardStateDto[];
}

export class AiSuggestionListDto {
  @ApiProperty({ type: [AiSuggestionDto] })
  items: AiSuggestionDto[];

  @ApiProperty({
    description: 'More waiting suggestions exist than one list returns.',
  })
  has_more: boolean;
}

export class AiSuggestionOutcomeDto {
  @ApiPropertyOptional({
    description: 'A points change: how many members’ points were changed.',
  })
  adjusted?: number;

  @ApiPropertyOptional({
    description:
      'A points change: how many members were left out (no longer in the chapter).',
  })
  skipped?: number;
}

export class AiSuggestionResultDto {
  @ApiProperty({ enum: AI_SUGGESTION_KINDS })
  kind: AiSuggestionKind;

  @ApiProperty({
    format: 'uuid',
    description: 'What was made (the first one, when it made several).',
  })
  id: string;

  @ApiPropertyOptional({
    type: AiSuggestionOutcomeDto,
    description: 'Counts, when accepting made more than one change.',
  })
  outcome?: AiSuggestionOutcomeDto;
}

export class AiSuggestionDecisionDto {
  @ApiProperty({ type: AiSuggestionDto })
  suggestion: AiSuggestionDto;

  @ApiProperty({
    type: AiSuggestionResultDto,
    nullable: true,
    description: 'What accepting made. Null for a dismissal.',
  })
  result: AiSuggestionResultDto | null;

  static from(decided: AiSuggestionDecisionResult): AiSuggestionDecisionDto {
    return {
      suggestion: AiSuggestionDto.from(decided.suggestion),
      result: decided.result,
    };
  }
}

export class AiSuggestionDecideOutcomeDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  ok: boolean;

  @ApiPropertyOptional({ type: AiSuggestionDecisionDto })
  decision?: AiSuggestionDecisionDto;

  @ApiPropertyOptional({
    description: 'The HTTP status the single-item route would have answered.',
  })
  status?: number;

  @ApiPropertyOptional({
    description: 'Why it was refused, e.g. ai.suggestion.decided.',
  })
  code?: string;

  @ApiPropertyOptional()
  message?: string;

  static from(
    outcome: AiSuggestionDecideOutcome,
  ): AiSuggestionDecideOutcomeDto {
    if (outcome.ok) {
      return {
        id: outcome.id,
        ok: true,
        decision: AiSuggestionDecisionDto.from(outcome),
      };
    }
    return {
      id: outcome.id,
      ok: false,
      status: outcome.status,
      code: outcome.code,
      message: outcome.message,
    };
  }
}

export class AiSuggestionDecideResponseDto {
  @ApiProperty({ type: [AiSuggestionDecideOutcomeDto] })
  outcomes: AiSuggestionDecideOutcomeDto[];
}

/** The meeting an item sent to the next agenda went to (#5790). */
export class NextAgendaMeetingDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ format: 'date-time' })
  start_time: string;
}

/** What Add to next meeting's agenda did (#5790). */
export class SendToNextAgendaResponseDto {
  @ApiProperty({
    enum: NEXT_AGENDA_OUTCOMES,
    description:
      '`placed`: on `meeting`’s agenda. `offered`: under Suggested on `meeting` (the caller can’t edit it, or its agenda is full). `waiting`: no such meeting yet; it goes onto the next one created, for 30 days.',
  })
  outcome: NextAgendaOutcomeKind;

  @ApiProperty({
    type: NextAgendaMeetingDto,
    nullable: true,
    description: 'Where it went; null while it waits.',
  })
  meeting: NextAgendaMeetingDto | null;

  @ApiProperty({
    description:
      'The name of the minutes’ own meeting, for “the next Chapter Meeting”.',
  })
  source_name: string;

  @ApiProperty({ description: 'The words, as the agenda holds them.' })
  text: string;

  static from(outcome: NextAgendaOutcome): SendToNextAgendaResponseDto {
    const { item, event } = outcome;
    return {
      outcome: item.state,
      meeting: event
        ? { id: event.id, name: event.name, start_time: event.start_time }
        : null,
      source_name: outcome.sourceName,
      text: item.text,
    };
  }
}
