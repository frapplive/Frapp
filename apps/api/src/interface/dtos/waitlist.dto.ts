import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  WAITLIST_EMAIL_MAX_LENGTH,
  WAITLIST_ORGANIZATION_MAX_LENGTH,
  WAITLIST_SCHOOL_MAX_LENGTH,
  WAITLIST_SITE_VERSION_MAX_LENGTH,
  WAITLIST_SITE_VERSION_PATTERN,
} from '@repo/validation';

export class JoinWaitlistDto {
  @ApiProperty({
    description: "The chapter's contact address.",
    example: 'president@example.com',
    maxLength: WAITLIST_EMAIL_MAX_LENGTH,
  })
  @IsEmail()
  @MaxLength(WAITLIST_EMAIL_MAX_LENGTH)
  email: string;

  @ApiProperty({
    description:
      'The version of the site the visitor joined from, the same stamp its page views carry.',
    example: '2026-12-a',
    maxLength: WAITLIST_SITE_VERSION_MAX_LENGTH,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(WAITLIST_SITE_VERSION_MAX_LENGTH)
  @Matches(WAITLIST_SITE_VERSION_PATTERN)
  siteVersion: string;
}

export class WaitlistJoinedDto {
  @ApiProperty({
    description:
      'Lets this visitor add the school and organization (`POST /v1/waitlist/details`). For an address already on the list it only fills details still empty.',
  })
  token: string;
}

export class SaveWaitlistDetailsDto {
  @ApiProperty({ description: 'The token the join answered.' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  token: string;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: WAITLIST_SCHOOL_MAX_LENGTH,
    description:
      'Left out, it stays as it is; blank or null clears it. A token from joining with an address already on the list only fills it while it is empty.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(WAITLIST_SCHOOL_MAX_LENGTH)
  school?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: WAITLIST_ORGANIZATION_MAX_LENGTH,
    description:
      'The chapter or organization. Left out, it stays as it is; blank or null clears it. A token from joining with an address already on the list only fills it while it is empty.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(WAITLIST_ORGANIZATION_MAX_LENGTH)
  organization?: string | null;
}
