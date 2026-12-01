import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';
import { TaskStatus } from '#domain/entities/task.entity';
import type {
  ResolvedTaskMention,
  TaskMentionState,
} from '../../application/services/task-mention.service';
import type { AssertNever } from './drift-guard';
import { splitIdList } from './id-list-query';

/** The most tasks one chip read names (#6485). */
const MAX_TASK_MENTION_IDS = 40;

export class TaskMentionsQueryDto {
  @ApiProperty({
    description: `Comma-separated task ids a message mentions, at most ${MAX_TASK_MENTION_IDS}`,
    type: String,
    example:
      '3f0c1d9e-0000-4000-8000-000000000001,3f0c1d9e-0000-4000-8000-000000000002',
  })
  @Transform(({ value }: { value: unknown }) => splitIdList(value))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_TASK_MENTION_IDS)
  @IsUUID(undefined, { each: true })
  ids: string[];
}

const STATES: TaskMentionState[] = ['ok', 'hidden', 'removed'];

export class TaskMentionDto implements ResolvedTaskMention {
  @ApiProperty({ format: 'uuid' })
  task_id: string;

  @ApiProperty({
    enum: STATES,
    description:
      '`ok` when the caller may read the task; `hidden` when it is there and not theirs to read; `removed` when it is gone or never this chapter’s. Every field below is null unless `ok`, so a hidden task’s title never leaves the server.',
  })
  state: TaskMentionState;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  assignee_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  assignee_name: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  due_date: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  due_at: string | null;

  @ApiProperty({
    enum: TaskStatus,
    nullable: true,
    description: '`OVERDUE` for an open task past its due, as task reads say it.',
  })
  status: TaskStatus | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'Completed or confirmed.',
  })
  done: boolean | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Counted chat reminders (#6485): at most one per task per sender per hour.',
  })
  reminder_count: number | null;
}

/**
 * Fields the resolved mention has that the DTO forgot. Must be `never`.
 *
 * @driftguard
 */
export type TaskMentionDtoMissing = AssertNever<
  Exclude<keyof ResolvedTaskMention, keyof TaskMentionDto>
>;
