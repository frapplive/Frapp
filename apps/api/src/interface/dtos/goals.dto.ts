import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GOAL_ROLE_LIMIT, GOAL_TARGET_MAX } from '@repo/validation';
import {
  GOAL_METRICS,
  type GoalSet,
  type RoleGoal,
} from '#domain/entities/chapter-goal.entity';
import type { ChapterGoals } from '../../application/services/chapter-goal.service';

/**
 * The largest target any measure takes. The DTO can't see which measure the
 * path names, so it caps at the widest; `ChapterGoalService.setGoals` then
 * holds each measure to its own ceiling (`GOAL_TARGET_MAX`).
 */
const TARGET_CEILING = Math.max(...Object.values(GOAL_TARGET_MAX));

/** `study` stays in the path only for the mobile builds already in the stores. */
const GOAL_PATH_METRICS = [...GOAL_METRICS, 'study'] as const;
export type GoalPathMetric = (typeof GOAL_PATH_METRICS)[number];

export class GoalMetricParamDto {
  @ApiProperty({
    enum: GOAL_PATH_METRICS,
    description:
      '`study` answers 410: what a member owes is set at `PUT /v1/study-hours/requirements`.',
  })
  @IsIn(GOAL_PATH_METRICS)
  metric!: GoalPathMetric;
}

export class RoleGoalDto implements RoleGoal {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  role_id!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Points for a points goal; minutes for a service goal. Null holds the role to no goal.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(TARGET_CEILING)
  target!: number | null;
}

export class GoalSetDto implements GoalSet {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "Every member's goal (points, or minutes for hours), or null for none.",
  })
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(TARGET_CEILING)
  everyone!: number | null;

  @ApiProperty({
    type: [RoleGoalDto],
    description:
      'Roles held to a different goal. A member with several is held to the one on their highest-ranked role.',
  })
  @IsArray()
  @ArrayMaxSize(GOAL_ROLE_LIMIT)
  @ValidateNested({ each: true })
  @Type(() => RoleGoalDto)
  roles!: RoleGoalDto[];
}

export class ChapterGoalsDto implements ChapterGoals {
  @ApiProperty({ type: GoalSetDto, description: 'Points this semester.' })
  points!: GoalSetDto;

  @ApiProperty({
    type: GoalSetDto,
    description: 'Approved service minutes this semester.',
  })
  service!: GoalSetDto;

  @ApiProperty({
    type: GoalSetDto,
    deprecated: true,
    description: 'Always none: see `GET /v1/study-hours/week`.',
  })
  study!: GoalSetDto;
}

export class MyGoalsDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The caller's points goal this semester, or null.",
  })
  points!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "The caller's approved service minutes goal this semester, or null.",
  })
  service!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    deprecated: true,
    description: 'Always null: see `owed` in `GET /v1/study-hours/mine`.',
  })
  study!: null;
}
