import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import {
  MEMBER_ORDER_NUMBER_MAX,
  PLEDGE_CLASS_ASSIGNMENTS_MAX,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  PLEDGE_CLASSES_MAX,
} from '@repo/validation';

export class PledgeClassDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description:
      "The class's place in the chapter's list, lowest first, which is oldest first.",
  })
  position: number;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

/** Shared by create and rename, so the two can't accept different names. */
export class PledgeClassNameDto {
  @ApiProperty({
    maxLength: PLEDGE_CLASS_NAME_MAX_LENGTH,
    description:
      'The class name as the chapter writes it ("Alpha", "Fall 2019"). Stored trimmed; unique within the chapter, ignoring case.',
  })
  @IsString()
  @MaxLength(PLEDGE_CLASS_NAME_MAX_LENGTH)
  // At least one non-whitespace character: the column's CHECK measures the
  // trimmed name, and a blank one would otherwise surface as a 500.
  @Matches(/\S/, { message: 'name must not be blank' })
  name: string;
}

export class ReorderPledgeClassesDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: PLEDGE_CLASSES_MAX,
    description:
      "Every one of the chapter's class ids, oldest class first. A list that is not exactly the chapter's current classes is refused with 409, so a stale editor can't drop a class out of order.",
  })
  @IsArray()
  @ArrayMaxSize(PLEDGE_CLASSES_MAX)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids: string[];
}

export class PledgeClassAssignmentDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The membership id (members.id).',
  })
  @IsUUID()
  member_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: "One of the chapter's pledge classes, or null for none.",
  })
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  pledge_class_id: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MEMBER_ORDER_NUMBER_MAX,
    description:
      'Ignored since #6529: the member keeps the order number they have, and the fraternal order is set by PUT /v1/pledge-classes/members-order. Still validated, because shipped phone builds send it.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(MEMBER_ORDER_NUMBER_MAX)
  order_number: number | null;
}

export class AssignPledgeClassesDto {
  @ApiProperty({
    type: [PledgeClassAssignmentDto],
    maxItems: PLEDGE_CLASS_ASSIGNMENTS_MAX,
    description:
      'Each listed member gets both values; members not listed are untouched. All of them are written or none.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PLEDGE_CLASS_ASSIGNMENTS_MAX)
  @ValidateNested({ each: true })
  @Type(() => PledgeClassAssignmentDto)
  assignments: PledgeClassAssignmentDto[];
}

/** One member's class and order number after a write. */
export class MemberPledgeClassDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The membership id (members.id).',
  })
  member_id: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  pledge_class_id: string | null;

  @ApiProperty({ type: Number, nullable: true })
  order_number: number | null;
}

/** One class's members in their new order (#6529). */
export class ClassMemberOrderDto {
  @ApiProperty({ format: 'uuid', description: 'The pledge class.' })
  @IsUUID()
  id: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: PLEDGE_CLASS_ASSIGNMENTS_MAX,
    description:
      'Every member of the class after the drop (membership ids, members.id), first place first, alumni included. A member listed here who is in another listed class moves into this one.',
  })
  @IsArray()
  @ArrayMaxSize(PLEDGE_CLASS_ASSIGNMENTS_MAX)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  member_ids: string[];
}

export class SetFraternalOrderDto {
  @ApiProperty({
    type: [ClassMemberOrderDto],
    maxItems: 2,
    description:
      'The classes a drop touched: one, or two when a member moved from one class into another. The members listed must be exactly the members of the listed classes, or the write is refused with 409 (the order changed since it was read). All or none.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => ClassMemberOrderDto)
  classes: ClassMemberOrderDto[];
}

/** One member's class and place after a fraternal order write (#6529). */
export class MemberFraternalPlaceDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The membership id (members.id).',
  })
  member_id: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  pledge_class_id: string | null;

  @ApiProperty({ type: Number, nullable: true })
  fraternal_position: number | null;
}
