import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  EVENT_TYPE_COLOR_KEYS,
  EVENT_TYPE_HUES,
  EVENT_TYPE_NAME_MAX_LENGTH,
  POINTS_ADJUSTMENT_MAX,
} from '@repo/validation';

const COLOR_DESCRIPTION =
  'The type’s hue on Activity and the Calendar, one of the six event-type hues (`EVENT_TYPE_HUES`). Null when nobody picked one: clients then give the type the chapter’s next unused hue, in list order.';
const COLOR_KEY_DESCRIPTION =
  'The type’s colour in the new look: one of eight keys (`EVENT_TYPE_COLOR_KEYS`), each a token in `@repo/theme/tokens` (`eventTypeColor`). Every type carries one. Separate from `color`, which only the screens before the new look read.';
const COUNTS_STUDY_HOURS_DESCRIPTION =
  'Whether being marked Here or Late at an event of this type earns study hours.';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import type { EventType } from '#domain/entities/event-type.entity';

export class EventTypeDto implements EventType {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    minimum: 0,
    maximum: POINTS_ADJUSTMENT_MAX,
    description:
      'Points for attending, copied onto an event made as this type.',
  })
  point_value: number;

  @ApiProperty({
    description:
      'Whether everyone must attend, copied onto an event made as this type.',
  })
  is_mandatory: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: EVENT_TYPE_HUES,
    description: COLOR_DESCRIPTION,
  })
  color: string | null;

  @ApiProperty({
    type: String,
    enum: EVENT_TYPE_COLOR_KEYS,
    description: COLOR_KEY_DESCRIPTION,
  })
  color_key: string;

  @ApiProperty({ description: COUNTS_STUDY_HOURS_DESCRIPTION })
  counts_study_hours: boolean;

  @ApiProperty({
    description: "The type's place in the chapter's list, lowest first.",
  })
  position: number;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

export class CreateEventTypeDto {
  @ApiProperty({
    maxLength: EVENT_TYPE_NAME_MAX_LENGTH,
    description:
      'The type as the chapter calls it ("Chapter meeting", "Work party"). Stored trimmed; unique within the chapter, ignoring case.',
  })
  @IsString()
  @MaxLength(EVENT_TYPE_NAME_MAX_LENGTH)
  // At least one non-whitespace character: the column's CHECK measures the
  // trimmed name, and a blank one would otherwise surface as a 500.
  @Matches(/\S/, { message: 'name must not be blank' })
  name: string;

  @ApiPropertyOptional({
    default: 0,
    minimum: 0,
    maximum: POINTS_ADJUSTMENT_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  // Copied onto events, whose point_value carries the same ceiling.
  @Max(POINTS_ADJUSTMENT_MAX)
  point_value?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsStrictBoolean()
  is_mandatory?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    enum: EVENT_TYPE_HUES,
    description: COLOR_DESCRIPTION,
  })
  @IsOptional()
  @IsIn(EVENT_TYPE_HUES)
  color?: string | null;

  @ApiPropertyOptional({
    type: String,
    enum: EVENT_TYPE_COLOR_KEYS,
    description: `${COLOR_KEY_DESCRIPTION} Left out, the type takes the key the chapter’s types wear least, the first of the eight among equals.`,
  })
  // Not @IsOptional(): that would let null through, and a type never has
  // no colour.
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(EVENT_TYPE_COLOR_KEYS)
  color_key?: string;

  @ApiPropertyOptional({ description: COUNTS_STUDY_HOURS_DESCRIPTION })
  @IsOptional()
  @IsStrictBoolean()
  counts_study_hours?: boolean;
}

export class UpdateEventTypeDto {
  @ApiPropertyOptional({ maxLength: EVENT_TYPE_NAME_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(EVENT_TYPE_NAME_MAX_LENGTH)
  @Matches(/\S/, { message: 'name must not be blank' })
  name?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: POINTS_ADJUSTMENT_MAX })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POINTS_ADJUSTMENT_MAX)
  point_value?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsStrictBoolean()
  is_mandatory?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    enum: EVENT_TYPE_HUES,
    description: `${COLOR_DESCRIPTION} Send null to go back to the derived hue.`,
  })
  @IsOptional()
  @IsIn(EVENT_TYPE_HUES)
  color?: string | null;

  @ApiPropertyOptional({
    type: String,
    enum: EVENT_TYPE_COLOR_KEYS,
    description: COLOR_KEY_DESCRIPTION,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(EVENT_TYPE_COLOR_KEYS)
  color_key?: string;

  @ApiPropertyOptional({ description: COUNTS_STUDY_HOURS_DESCRIPTION })
  @IsOptional()
  @IsStrictBoolean()
  counts_study_hours?: boolean;
}
