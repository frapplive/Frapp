import {
  Equals,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  MaxLength,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
  Matches,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CONTACT_EMAIL_CODE_LENGTH,
  BIRTH_YEAR_MAX,
  BIRTH_YEAR_MIN,
  BIRTHDAY_VISIBILITIES,
  BLANK_NAME_REFUSAL,
  type BirthdayVisibility,
  DISPLAY_NAME_MAX_LENGTH,
  GRADUATION_YEAR_MAX,
  GRADUATION_YEAR_MIN,
  isPhoneNumber,
  LEGAL_ACCEPTANCE_LABEL,
  MAJOR_MAX_LENGTH,
  PHONE_INVALID_MESSAGE,
  PHONE_MAX_LENGTH,
  PRONOUNS_MAX_LENGTH,
  REAL_NAME_COPY,
  REAL_NAME_PART_PATTERN,
  RELEASE_NOTE_VERSION_PATTERN,
  tooLongRefusal,
  USER_BIO_MAX_LENGTH,
  USER_CITY_MAX_LENGTH,
  USER_COMPANY_MAX_LENGTH,
} from '@repo/validation';
import { normalizePhone } from '@repo/formatting';
import { Trim } from '../decorators/trim.decorator';
import { RequestPresignedUploadUrlDto } from './presigned-upload-url.dto';

/**
 * A phone number as `isPhoneNumber` (`@repo/validation`) reads one: the same
 * rule both profile forms apply before sending (#3711).
 */
@ValidatorConstraint({ name: 'phoneNumber', async: false })
class PhoneNumberConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isPhoneNumber(value);
  }

  defaultMessage(): string {
    return PHONE_INVALID_MESSAGE;
  }
}

/**
 * Pronouns within `PRONOUNS_MAX_LENGTH` counted as Postgres's `char_length`
 * counts them (code points), which the `users_pronouns_length` check enforces.
 * `@MaxLength` skips emoji variation selectors, so it would pass a value the
 * column then refuses with a 500 (#6780).
 */
@ValidatorConstraint({ name: 'pronounsLength', async: false })
class PronounsLengthConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return (
      typeof value === 'string' && [...value].length <= PRONOUNS_MAX_LENGTH
    );
  }

  defaultMessage(): string {
    return tooLongRefusal('your pronouns', PRONOUNS_MAX_LENGTH);
  }
}

/**
 * A phone number stored normalized (#5798): E.164 (`+15185550142`) when it is
 * a valid number, so search and `tel:` links see one shape whatever the app
 * sent; a shipped build that sends `(518) 555-0142` still saves.
 * `normalizePhone` leaves a value `isPhoneNumber` refuses as it was, so the
 * validation below still refuses it.
 */
function normalizedPhone(value: unknown): unknown {
  const blank = blankToNull(value);
  return typeof blank === 'string' ? normalizePhone(blank) : blank;
}

/** Trims a string, and turns a blank one into null (cleared). */
function blankToNull(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class MyPermissionsDto {
  @ApiProperty({
    type: [String],
    description:
      "Caller's effective permission set for the active chapter. Contains the wildcard `*` for Presidents. Empty array means no active roles.",
    example: ['members:view', 'events:create'],
  })
  permissions: string[];
}

/**
 * Where the caller stands against the Terms the server enforces now (#2302).
 * Clients show the acceptance prompt when `required` is true and never compare
 * versions themselves; `LegalAcceptanceService` explains why.
 */
export class LegalAcceptanceDto {
  @ApiProperty({
    description: 'The Terms and Privacy Policy version this server enforces.',
    example: '2026-09',
  })
  current_version: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The version the caller last accepted. Null if they never have.',
  })
  accepted_version: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the caller accepted `accepted_version`.',
  })
  accepted_at: string | null;

  @ApiProperty({
    description:
      'True until the caller accepts `current_version`. While it is true, clients ask before anything else, and joining a chapter needs `accept_terms_privacy`.',
  })
  required: boolean;
}

export class AcceptLegalTermsDto {
  @ApiProperty({
    description: `The user ticked "${LEGAL_ACCEPTANCE_LABEL}" Must be true. The timestamp and version are recorded server-side, never from this payload.`,
  })
  @IsStrictBoolean()
  @Equals(true, {
    message: 'Terms of Service and Privacy Policy must be accepted',
  })
  accept_terms_privacy: boolean;
}

/**
 * The newest What's new entry any of the caller's devices has shown (#4043).
 * A device that would open What's new by itself checks this first: when the
 * account has seen the newest entry, it shows a mark on its What's new entry
 * instead of opening the notes again.
 */
export class WhatsNewSeenDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "A `releaseNoteVersion` (`YYYY-MM-DD#lines`): the newest entry's date and how many lines it had. Null until one of the caller's devices records one.",
    example: '2026-11-10#6',
  })
  seen_version: string | null;
}

export class RecordWhatsNewSeenDto {
  @ApiProperty({
    description:
      'The `releaseNoteVersion` of the newest entry the device just showed. The account keeps the later of this and what it already holds, so an older build never lowers it.',
    example: '2026-11-10#6',
  })
  @IsString()
  @Matches(RELEASE_NOTE_VERSION_PATTERN, {
    message: 'seen_version must look like YYYY-MM-DD#lines',
  })
  seen_version: string;
}

export class RequestAvatarUploadUrlDto extends RequestPresignedUploadUrlDto {
  @ApiProperty({ description: 'Original filename for the avatar image' })
  filename: string;

  @ApiProperty({
    description: 'MIME content type (e.g. image/jpeg, image/png)',
  })
  content_type: string;
}

export class AvatarUploadUrlResponseDto {
  @ApiProperty({
    description: 'Short-lived signed URL; PUT the bytes to it.',
  })
  upload_url: string;

  @ApiProperty({
    description:
      'Storage path to send back on `POST /v1/users/me/avatar` once the PUT succeeds.',
  })
  storage_path: string;
}

export class ConfirmAvatarDto {
  @ApiProperty({
    description: 'Storage path returned from `POST /v1/users/me/avatar-url`',
  })
  @IsString()
  @MaxLength(1024)
  storage_path: string;
}

/**
 * `avatar_url` is deliberately absent (#2519): the photo is set only by
 * confirming an upload (`POST /v1/users/me/avatar`), which checks the path is
 * the caller's own object, and cleared by `DELETE /v1/users/me/avatar`.
 */
export class UpdateUserDto {
  @ApiPropertyOptional({
    description:
      "The member's name as their chapters see it. Trimmed; it may not be blank.",
    maxLength: DISPLAY_NAME_MAX_LENGTH,
  })
  // Not `@IsOptional`, which would also skip the checks for `null` and let it
  // reach the NOT NULL column as a 500: only an absent name is skipped. The
  // same rule as an officer's correction (`CorrectMemberProfileDto`), so a
  // name one route takes the other takes too.
  @ValidateIf((_obj, value) => value !== undefined)
  @Trim()
  @IsString()
  @IsNotEmpty({ message: BLANK_NAME_REFUSAL })
  @MaxLength(DISPLAY_NAME_MAX_LENGTH, {
    message: tooLongRefusal('your name', DISPLAY_NAME_MAX_LENGTH),
  })
  display_name?: string;

  @ApiPropertyOptional({
    description:
      'First name (2026-12-07). Trimmed; it may not be blank. A real name (#8209): letters from any language with spaces, hyphens, apostrophes and periods, no digits, emoji or symbols. Sent with or without `last_name`, it sets `display_name` to the two joined with a space, which the name lock judges like any rename. Sent with a last name while the account has never confirmed its name (`name_confirmed_at` null), it confirms it, and from then on only an officer holding roles:manage changes it.',
    maxLength: DISPLAY_NAME_MAX_LENGTH,
  })
  @ValidateIf((_obj, value) => value !== undefined)
  @Trim()
  @IsString()
  @IsNotEmpty({ message: BLANK_NAME_REFUSAL })
  @MaxLength(DISPLAY_NAME_MAX_LENGTH, {
    message: tooLongRefusal('your first name', DISPLAY_NAME_MAX_LENGTH),
  })
  @Matches(REAL_NAME_PART_PATTERN, { message: REAL_NAME_COPY.refusal })
  first_name?: string;

  @ApiPropertyOptional({
    description:
      'Last name (2026-12-07). Trimmed; null or an empty string clears it, except while confirming the name (`first_name`), which needs one. Held to the same real-name rule as `first_name`. Sets `display_name` as `first_name` does.',
    type: String,
    nullable: true,
    maxLength: DISPLAY_NAME_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(({ value }) => blankToNull(value))
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(DISPLAY_NAME_MAX_LENGTH, {
    message: tooLongRefusal('your last name', DISPLAY_NAME_MAX_LENGTH),
  })
  @Matches(REAL_NAME_PART_PATTERN, { message: REAL_NAME_COPY.refusal })
  last_name?: string | null;

  @ApiPropertyOptional({
    description: 'An empty string clears it.',
    maxLength: USER_BIO_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(USER_BIO_MAX_LENGTH, {
    message: tooLongRefusal('your bio', USER_BIO_MAX_LENGTH),
  })
  bio?: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsInt()
  @Min(GRADUATION_YEAR_MIN)
  @Max(GRADUATION_YEAR_MAX)
  graduation_year?: number | null;

  @ApiPropertyOptional({
    description:
      'Free text, like "Mechanical Engineering". An empty string clears it.',
    maxLength: MAJOR_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAJOR_MAX_LENGTH)
  major?: string;

  @ApiPropertyOptional({
    description:
      'Free text, like "she/her" or "he/they" (#6780). Trimmed; null or an empty string clears it.',
    type: String,
    nullable: true,
    maxLength: PRONOUNS_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(({ value }) => blankToNull(value))
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @Validate(PronounsLengthConstraint)
  pronouns?: string | null;

  @ApiPropertyOptional({
    description: 'An empty string clears it.',
    maxLength: USER_CITY_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(USER_CITY_MAX_LENGTH, {
    message: tooLongRefusal('your city', USER_CITY_MAX_LENGTH),
  })
  current_city?: string;

  @ApiPropertyOptional({
    description: 'An empty string clears it.',
    maxLength: USER_COMPANY_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(USER_COMPANY_MAX_LENGTH, {
    message: tooLongRefusal('your company', USER_COMPANY_MAX_LENGTH),
  })
  current_company?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: PHONE_MAX_LENGTH,
    description:
      "The member's own phone number (#3711). Any common format is accepted; it is stored normalized to E.164 (`+15185550142`, a number without `+` read as US) when it is a valid number, else trimmed as typed, a 7-digit local number as `555-0142` (#5798). Members of their chapters see it on their profile. Null or an empty string clears it.",
    example: '(518) 555-0142',
  })
  @IsOptional()
  @Transform(({ value }) => normalizedPhone(value))
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @Validate(PhoneNumberConstraint)
  phone?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: 12,
    description:
      "The member's birthday month, 1-12 (#4959). Sent with `birthday_day`; null on both clears the birthday (and its year).",
  })
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(12)
  birthday_month?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: 31,
    description:
      'The day of `birthday_month`. It must exist in that month; 29 February is taken.',
  })
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(31)
  birthday_day?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: BIRTH_YEAR_MIN,
    maximum: BIRTH_YEAR_MAX,
    description:
      'The birth year, optional. Never shown to anyone but the member. Needs a month and day.',
  })
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsInt()
  @Min(BIRTH_YEAR_MIN)
  @Max(BIRTH_YEAR_MAX)
  birthday_year?: number | null;

  @ApiPropertyOptional({
    enum: BIRTHDAY_VISIBILITIES,
    description:
      "Who may see the birthday: `chapter` (members of the member's chapters, on the profile, the calendar and the birthday post) or `nobody`, the default.",
  })
  // Not `@IsOptional()`: it skips null too, and the column is NOT NULL, so
  // a null would pass here and fail as a 500. Omit is legal; null is a 400.
  @ValidateIf((_obj, value) => value !== undefined)
  @IsIn(BIRTHDAY_VISIBILITIES)
  birthday_visibility?: BirthdayVisibility;
}

/** Ask for a code to an email to add (#8944). */
export class SendContactEmailCodeDto {
  @ApiProperty({
    description:
      "The address to add. Not one the account already has, and not one of Apple's hidden addresses.",
    example: 'jordan@example.com',
    maxLength: 254,
  })
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ConfirmContactEmailDto {
  @ApiProperty({
    description: 'The six-digit code from the email.',
    example: '123456',
    minLength: CONTACT_EMAIL_CODE_LENGTH,
    maxLength: CONTACT_EMAIL_CODE_LENGTH,
  })
  @IsString()
  @Matches(new RegExp(`^\\s*\\d{${CONTACT_EMAIL_CODE_LENGTH}}\\s*$`), {
    message: `code must be ${CONTACT_EMAIL_CODE_LENGTH} digits`,
  })
  code: string;
}

/** A code that went out. */
export class SentContactEmailCodeDto {
  @ApiProperty({ description: 'The address the code went to, in lower case.' })
  email: string;

  @ApiProperty({
    format: 'date-time',
    description: 'When the code stops working.',
  })
  expires_at: string;

  @ApiProperty({
    description: 'Seconds before another code can be asked for.',
    example: 60,
  })
  resend_after_seconds: number;
}

/** Which of the caller's emails to prefer or remove. */
export class PickContactEmailDto {
  @ApiProperty({ example: 'jordan@example.com', maxLength: 254 })
  // Not `@IsEmail()`: an Apple sign-in with no address has a stand-in.
  @IsString()
  @MaxLength(254)
  email: string;
}

/** The emails the caller added, and the one they prefer. */
export class ContactEmailsDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The one of `contact_emails` they prefer to be reached at; null is their sign-in email.',
  })
  contact_email: string | null;

  @ApiProperty({
    type: [String],
    description: 'The emails they added beside the one they sign in with.',
  })
  contact_emails: string[];
}

/** The email for after graduation, for the apps before contact emails (#8949). */
export class AlumniEmailDto {
  @ApiProperty({ type: String, nullable: true })
  alumni_email: string | null;
}
