import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  NICKNAME_MAX_LENGTH,
  GIVE_ROLE_MEMBERS_MAX,
  GRADUATION_YEAR_MAX,
  GRADUATION_YEAR_MIN,
  MEMBER_DISMISSAL_KEYS,
  DISPLAY_NAME_MAX_LENGTH,
  BLANK_NAME_REFUSAL,
} from '@repo/validation';
import { Trim } from '../decorators/trim.decorator';
import type {
  GiveRoleOutcome,
  GiveRoleResult,
} from '../../application/services/member.service';

/**
 * An officer's fix to another member's profile (#4367,
 * `PATCH /v1/members/{id}/profile`): their name and graduation year only. The
 * rest of a profile is the member's own (`spec/behavior/members.md`
 * § Profiles).
 */
export class CorrectMemberProfileDto {
  @ApiPropertyOptional({
    description:
      "The member's name as the chapter knows them. Trimmed; it may not be blank.",
    maxLength: DISPLAY_NAME_MAX_LENGTH,
  })
  // Not `@IsOptional`, which would also skip the checks for `null` and let it
  // reach a NOT NULL column as a 500: only an absent name is skipped.
  @ValidateIf((_obj, value) => value !== undefined)
  @Trim()
  @IsString()
  @IsNotEmpty({ message: BLANK_NAME_REFUSAL })
  @MaxLength(DISPLAY_NAME_MAX_LENGTH)
  display_name?: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: "The member's graduation year, or null to clear it.",
  })
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsInt()
  @Min(GRADUATION_YEAR_MIN)
  @Max(GRADUATION_YEAR_MAX)
  graduation_year?: number | null;
}

export class UpdateMemberRolesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  role_ids: string[];

  @ApiPropertyOptional({
    type: [String],
    deprecated: true,
    description:
      'Deprecated. Custom roles were folded into ordinary roles (#4075); assign them through role_ids. Still accepted, as [], so a web page loaded before that deploy can save; a non-empty list means the page read the member before the fold, so its role_ids would drop the folded roles, and the save is refused with 409.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  custom_role_ids?: string[];
}

export class GiveRoleDto {
  @ApiProperty({ format: 'uuid', description: 'The role to give.' })
  @IsUUID()
  role_id: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: GIVE_ROLE_MEMBERS_MAX,
    description:
      'The members to give it to, by member id. Each is saved on its own; a repeated id is saved once.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(GIVE_ROLE_MEMBERS_MAX)
  @IsUUID(undefined, { each: true })
  member_ids: string[];
}

export class GiveRoleResultDto implements GiveRoleResult {
  @ApiProperty({ format: 'uuid' })
  member_id: string;

  @ApiProperty({
    enum: ['given', 'already_held', 'refused', 'failed'],
    description:
      'given: they hold the role now. already_held: they did before, and nothing was written. refused: a single save of this member would have been refused; `message` says why. failed: their save broke on the server and nothing changed for them; asking again is safe.',
  })
  outcome: GiveRoleOutcome;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The refusal’s stable code when it has one, as `PATCH /v1/members/:id/roles` answers it (`role.assign_out_of_reach`, `role.base_conflict` and the like). Null otherwise.',
  })
  code: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Why this member was refused, or that their save failed. Null for `given` and `already_held`.',
  })
  message: string | null;
}

export class GiveRoleResponseDto {
  @ApiProperty({
    type: () => [GiveRoleResultDto],
    description: 'One per member asked about, in the order asked.',
  })
  results: GiveRoleResultDto[];
}

export class UpdateOnboardingDto {
  @ApiProperty({
    description:
      'true marks onboarding done; the first time it does, the inviter and the officers are told who joined. Finishing is one-way: false is accepted and changes nothing (#5627).',
  })
  @IsStrictBoolean()
  has_completed_onboarding: boolean;
}

/** `PATCH /v1/members/me/nickname` (#8231). */
export class UpdateOwnNicknameDto {
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: NICKNAME_MAX_LENGTH,
    description:
      'Your nickname in this chapter: one line of at most 32 characters, no links. Empty or null clears it.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(NICKNAME_MAX_LENGTH + 64)
  nickname: string | null;
}

/** `PATCH /v1/members/me/onboarding/front-door` (#6560). */
export class FrontDoorSeenDto {
  @ApiProperty({
    format: 'date-time',
    description:
      'When the caller first walked through the front door: now, or the earlier time another device recorded. It never moves.',
  })
  front_door_seen_at: string;
}

export class DismissOpsNudgeDto {
  @ApiProperty({
    enum: [...MEMBER_DISMISSAL_KEYS],
    description:
      'Module whose ops-setup nudge to dismiss for the caller in the active chapter, or `setup-checklist` for the officer setup checklist on chat home. Validated against the shared catalog rather than accepted as free text: `members.dismissed_ops_nudges` is an unconstrained `text[]`, so an unchecked value would persist forever and suppress nothing.',
  })
  @IsString()
  @IsIn([...MEMBER_DISMISSAL_KEYS])
  module_key: string;

  @ApiProperty({
    required: false,
    default: true,
    description:
      '`false` brings the card back: the Undo beside "First steps hidden" (#6563).',
  })
  @IsOptional()
  @IsStrictBoolean()
  dismissed?: boolean;
}
