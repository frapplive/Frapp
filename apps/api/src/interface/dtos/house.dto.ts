import { ApiProperty } from '@nestjs/swagger';

/** One floor's class, as the house names it. */
export class HouseClassDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: "The class's name as the chapter writes it." })
  name: string;
}

/**
 * One member who lives in the house: an active member of the chapter, never
 * an alumnus (alumni move out of the house, 2026-11-30). Only what a room
 * shows: who, their face, their floor and when they moved in.
 */
export class HouseMemberDto {
  @ApiProperty({ format: 'uuid', description: 'The membership id.' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  display_name: string;

  @ApiProperty({ type: String, nullable: true })
  first_name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "For the Directory's order within a floor (A to Z by last name).",
  })
  last_name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'A signed address for their photo, or null for initials.',
  })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Their class, one of `classes`, or null: they sit on the unlabelled floor.',
  })
  pledge_class_id: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "Their place inside their class (#6529), or null: a floor reads in the Directory's fraternal order.",
  })
  fraternal_position: number | null;

  @ApiProperty({
    format: 'date-time',
    description:
      'When they joined the chapter, so a member back after time away sees who is new.',
  })
  joined_at: string;
}

/**
 * The house of rooms (onboarding, #6559): the chapter's classes in order and
 * who lives on each floor, read once for the house both apps draw.
 */
export class HouseDto {
  @ApiProperty({
    type: HouseClassDto,
    isArray: true,
    description:
      "The chapter's classes, oldest first: the top floor first, the newest on the ground floor.",
  })
  classes: HouseClassDto[];

  @ApiProperty({
    type: HouseMemberDto,
    isArray: true,
    description:
      "The chapter's active members, in no order: a client orders each floor as the Directory does.",
  })
  members: HouseMemberDto[];

  @ApiProperty({
    description:
      'How many people hold a personal invite that is not used, revoked or expired: one dark room each. A chapter link names no one, so it counts no one. Only a count, never who.',
  })
  invited_pending: number;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The caller's own membership, whose room is by the door, or null when the caller is an alumnus.",
  })
  viewer_member_id: string | null;
}
