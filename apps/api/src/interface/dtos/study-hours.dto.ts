import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  STUDY_REQUIREMENT_KINDS,
  STUDY_REQUIREMENT_MEMBERS_MAX,
  STUDY_REQUIREMENT_MINUTES_MAX,
  type StudyRequirementKind,
} from '@repo/validation';
import type {
  MyStudyHours,
  StudyOwed,
  StudyPerson,
  StudyPersonWeek,
  StudySemester,
  StudySemesterMember,
  StudySessionLine,
  StudyWeek,
  StudyWeekMember,
} from '../../application/services/study-hours.service';
import type { StudySessionStatus } from '#domain/entities/study.entity';

const PLAIN_DAY = /^\d{4}-\d{2}-\d{2}$/;

export class StudyWeekQueryDto {
  @ApiPropertyOptional({
    format: 'date',
    description:
      'The Sunday the week starts on, `YYYY-MM-DD`. Omitted: this week where the caller is (`X-Time-Zone`).',
  })
  @IsOptional()
  @Matches(PLAIN_DAY)
  week?: string;
}

export class StudySemesterQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'A past semester, from `past`. Omitted: the semester running now.',
  })
  @IsOptional()
  @IsUUID()
  semester?: string;
}

export class SetStudyRequirementsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: STUDY_REQUIREMENT_MEMBERS_MAX,
    description: 'The members to set the same hours for.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(STUDY_REQUIREMENT_MEMBERS_MAX)
  @IsUUID(undefined, { each: true })
  user_ids: string[];

  @ApiProperty({
    minimum: 1,
    maximum: STUDY_REQUIREMENT_MINUTES_MAX,
    description: 'How much study each owes, in minutes.',
  })
  @IsInt()
  @Min(1)
  @Max(STUDY_REQUIREMENT_MINUTES_MAX)
  minutes: number;

  @ApiProperty({
    enum: STUDY_REQUIREMENT_KINDS,
    description: '`weekly`: every week from this one. `once`: by `due_on`.',
  })
  @IsIn(STUDY_REQUIREMENT_KINDS)
  kind: StudyRequirementKind;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description:
      '`once` only, and needed then: the last day to get them done, `YYYY-MM-DD`.',
  })
  @IsOptional()
  @Matches(PLAIN_DAY)
  due_on?: string | null;
}

export class SetStudyRequirementsResultDto {
  @ApiProperty({
    description:
      'How many members’ hours changed. Each of them but the caller is told.',
  })
  changed: number;
}

export class StudyOwedDto implements StudyOwed {
  @ApiProperty({ enum: STUDY_REQUIREMENT_KINDS })
  kind: StudyRequirementKind;

  @ApiProperty({ description: 'How much is owed, in minutes.' })
  minutes: number;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: '`once`: the last day to get them done.',
  })
  due_on: string | null;

  @ApiProperty({
    description:
      'Minutes that count toward it: that week’s for `weekly`, or everything from the week it was set for `once`.',
  })
  done_minutes: number;
}

export class StudySessionLineDto implements StudySessionLine {
  @ApiProperty({
    enum: ['hosted', 'alone'],
    description:
      '`hosted`: a host marked them at an event. `alone`: they ran the timer.',
  })
  kind: 'hosted' | 'alone';

  @ApiProperty({
    format: 'uuid',
    description:
      'The study session’s id when `alone`, for `DELETE /v1/study-sessions/{id}`; the attendance mark’s when `hosted`.',
  })
  id: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  event_id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The event’s name; null when `alone`.',
  })
  name: string | null;

  @ApiProperty({ type: String, nullable: true })
  location: string | null;

  @ApiProperty({ format: 'date-time' })
  starts_at: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  ends_at: string | null;

  @ApiProperty()
  minutes: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who marked them; null when `alone`.',
  })
  marked_by_name: string | null;

  @ApiProperty({
    description:
      'Whether `DELETE /v1/study-sessions/{id}` takes it off: an `alone` one, unless the timer before 2026-12-22 paid points for it.',
  })
  removable: boolean;
}

class RunningStudyTimerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'date-time' })
  started_at: string;
}

export class MyStudyHoursDto implements MyStudyHours {
  @ApiProperty({
    format: 'date',
    description: 'The Sunday this week started on where the caller is.',
  })
  week_start: string;

  @ApiProperty()
  week_minutes: number;

  @ApiProperty()
  semester_minutes: number;

  @ApiProperty({
    type: StudyOwedDto,
    nullable: true,
    description: 'What the caller owes now, or null for nothing.',
  })
  owed: StudyOwedDto | null;

  @ApiProperty({
    description:
      'Whether the caller can start the timer: false when one of their roles has Study hours off, or they hold no base role.',
  })
  can_start: boolean;

  @ApiProperty({
    type: RunningStudyTimerDto,
    nullable: true,
    description: 'The caller’s timer while it runs, or null.',
  })
  running: RunningStudyTimerDto | null;

  @ApiProperty({
    type: [StudySessionLineDto],
    description: 'This semester’s, newest first.',
  })
  sessions: StudySessionLineDto[];
}

class StudyMemberDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;
}

export class StudyWeekMemberDto
  extends StudyMemberDto
  implements StudyWeekMember
{
  @ApiProperty({ type: StudyOwedDto })
  owed: StudyOwedDto;

  @ApiProperty({
    type: [StudySessionLineDto],
    description: 'What counted toward it, newest first.',
  })
  sessions: StudySessionLineDto[];
}

export class StudyWeekDto implements StudyWeek {
  @ApiProperty({ format: 'date' })
  week_start: string;

  @ApiProperty({
    type: [StudyWeekMemberDto],
    description: 'Everyone who owes hours in that week, by name.',
  })
  members: StudyWeekMemberDto[];
}

export class StudySemesterMemberDto
  extends StudyMemberDto
  implements StudySemesterMember
{
  @ApiProperty()
  sessions: number;

  @ApiProperty()
  minutes: number;
}

class PastStudySemesterDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  label: string;
}

export class StudySemesterDto implements StudySemester {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null for the semester running now.',
  })
  id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The past semester’s name; null for the one running now.',
  })
  label: string | null;

  @ApiProperty({ description: 'Events at which someone earned hours.' })
  hosted_sessions: number;

  @ApiProperty({ description: 'Members with any study time.' })
  people: number;

  @ApiProperty()
  minutes: number;

  @ApiProperty({
    type: [StudySemesterMemberDto],
    description:
      'Everyone whose roles count in study hours, and anyone else who studied that semester, most time first, then by name.',
  })
  members: StudySemesterMemberDto[];

  @ApiProperty({
    type: [PastStudySemesterDto],
    description: 'Past semesters, newest first.',
  })
  past: PastStudySemesterDto[];
}

export class StudyPersonWeekDto implements StudyPersonWeek {
  @ApiProperty({ format: 'date' })
  week_start: string;

  @ApiProperty()
  minutes: number;

  @ApiProperty({
    type: StudyOwedDto,
    nullable: true,
    description: 'What they owed in that week, or null for nothing.',
  })
  owed: StudyOwedDto | null;

  @ApiProperty({ type: [StudySessionLineDto] })
  sessions: StudySessionLineDto[];
}

export class StudyPersonDto extends StudyMemberDto implements StudyPerson {
  @ApiProperty({
    description:
      'Whether hours can be set for them. False when their roles leave them out of study hours, and for someone who has left.',
  })
  can_owe: boolean;

  @ApiProperty({
    type: StudyOwedDto,
    nullable: true,
    description: 'What they owe now, or null for nothing.',
  })
  owed: StudyOwedDto | null;

  @ApiProperty({
    type: [StudyPersonWeekDto],
    description:
      'The semester’s weeks with study in them, or owed, newest first.',
  })
  weeks: StudyPersonWeekDto[];
}

const STUDY_SESSION_STATUSES = [
  'ACTIVE',
  'COMPLETED',
  'EXPIRED',
  'PAUSED_EXPIRED',
  'LOCATION_INVALID',
] as const satisfies readonly StudySessionStatus[];

/**
 * What builds from before 2026-12-22 send to start: the study zone they stood
 * in and where. Accepted so their request isn't refused, and read by nothing.
 */
export class StartStudySessionDto {
  @ApiPropertyOptional({ format: 'uuid', deprecated: true })
  @IsOptional()
  @IsUUID()
  geofence_id?: string;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsNumber()
  lat?: number;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsNumber()
  lng?: number;
}

/** A timer's session, as it is stored. */
export class StudySessionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    enum: STUDY_SESSION_STATUSES,
    description:
      '`ACTIVE` while it runs, then `COMPLETED`. The others are only on sessions from before 2026-12-22.',
  })
  status: StudySessionStatus;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  end_time: string | null;

  @ApiProperty({ description: 'The minutes it counts for once stopped.' })
  total_foreground_minutes: number;
}
