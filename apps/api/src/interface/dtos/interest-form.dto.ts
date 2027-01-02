import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  FORM_QUESTION_TYPES,
  INTEREST_FORM_BLURB_MAX_LENGTH,
  INTEREST_FORM_CODE_LENGTH,
  INTEREST_FORM_CONSENT_VERSIONS,
  INTEREST_FORM_LABEL_MAX_LENGTH,
  INTEREST_FORM_NAME_MAX_LENGTH,
  INTEREST_FORM_PHONE_MAX_LENGTH,
  INTEREST_FORM_PHONE_MIN_LENGTH,
  INTEREST_FORM_QUESTIONS_MAX,
  INTEREST_FORM_REFERRER_MAX_LENGTH,
  TENANT_KINDS,
  type FormQuestionType,
  type TenantKind,
} from '@repo/validation';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

/** More chapters than any council has; a body past it is refused. */
const COUNCIL_FORM_PICKS_MAX = 200;

// Requests ------------------------------------------------------------------------

export class UpdateInterestFormDto {
  @ApiPropertyOptional({ description: 'Open or close the public page.' })
  @IsOptional()
  @IsStrictBoolean()
  is_open?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: INTEREST_FORM_BLURB_MAX_LENGTH,
    description: 'A few lines at the top of the form; empty or null clears it.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(INTEREST_FORM_BLURB_MAX_LENGTH)
  blurb?: string | null;

  @ApiPropertyOptional({
    type: () => [InterestFormQuestionDto],
    maxItems: INTEREST_FORM_QUESTIONS_MAX,
    description:
      "The chapter's own questions, replacing the list: the chat form card's question shape (`id`, `type`, `title`, `required`, `options`). A question on a topic Frapp never collects is refused with 400 `interest_form.question.sensitive`.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(INTEREST_FORM_QUESTIONS_MAX)
  @IsObject({ each: true })
  // Without it the pipe's implicit conversion turns every question into `[]`.
  // Its fields are the service's to check, so they reach it as they were sent.
  @Type(() => Object)
  questions?: InterestFormQuestionDto[];

  @ApiPropertyOptional({ description: 'Ask "Who referred you?".' })
  @IsOptional()
  @IsStrictBoolean()
  ask_referrer?: boolean;
}

export class UpdateCouncilFormDto {
  @ApiProperty({ description: 'False stops sign-ups; true takes them again.' })
  @IsStrictBoolean()
  is_open: boolean;
}

export class AddInterestFormLabelDto {
  @ApiProperty({
    description:
      'A QR source label, such as `tabling-quad`. Spaces and capitals are folded to dashes and lowercase.',
    maxLength: INTEREST_FORM_LABEL_MAX_LENGTH,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(INTEREST_FORM_LABEL_MAX_LENGTH)
  label: string;
}

export class MakeSignUpPageDto {
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The QR code the page carries, by its label's id. Without it, the form's own link.",
  })
  @IsOptional()
  @IsUUID()
  label_id?: string | null;
}

export class SignUpPageDto {
  @ApiProperty({
    description:
      'Signed link to the page, one letter sheet as a PDF. Works for an hour.',
  })
  url: string;

  @ApiProperty({ format: 'date-time' })
  expires_at: string;
}

export class StartInterestFormCodeDto {
  @ApiProperty({
    description:
      "The PNM's address. At a chapter with a school, only an address on one of the school's verified domains is sent a code.",
    example: 'student@rpi.edu',
    maxLength: 254,
  })
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ConfirmInterestFormCodeDto {
  @ApiProperty({ maxLength: 254 })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    description: 'The six-digit code from the email.',
    minLength: INTEREST_FORM_CODE_LENGTH,
    maxLength: INTEREST_FORM_CODE_LENGTH,
  })
  @IsString()
  @Matches(new RegExp(`^\\s*\\d{${INTEREST_FORM_CODE_LENGTH}}\\s*$`), {
    message: `code must be ${INTEREST_FORM_CODE_LENGTH} digits`,
  })
  code: string;
}

export class SubmitInterestFormDto {
  @ApiProperty({
    description:
      'The proof a matched code answered (`POST …/verify`). Spent by this submission.',
    maxLength: 100,
  })
  @IsString()
  @MaxLength(100)
  proof: string;

  @ApiProperty({ maxLength: INTEREST_FORM_NAME_MAX_LENGTH })
  @IsString()
  @Matches(/\S/, { message: 'first_name must not be blank' })
  @MaxLength(INTEREST_FORM_NAME_MAX_LENGTH)
  first_name: string;

  @ApiProperty({ maxLength: INTEREST_FORM_NAME_MAX_LENGTH })
  @IsString()
  @Matches(/\S/, { message: 'last_name must not be blank' })
  @MaxLength(INTEREST_FORM_NAME_MAX_LENGTH)
  last_name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: INTEREST_FORM_NAME_MAX_LENGTH,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(INTEREST_FORM_NAME_MAX_LENGTH)
  preferred_name?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 2030 })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1900)
  @Max(2200)
  class_year?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: INTEREST_FORM_PHONE_MIN_LENGTH,
    maxLength: INTEREST_FORM_PHONE_MAX_LENGTH,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString()
  @Matches(/^[0-9+().\-\s]+$/, { message: 'phone must be a phone number' })
  @MinLength(INTEREST_FORM_PHONE_MIN_LENGTH)
  @MaxLength(INTEREST_FORM_PHONE_MAX_LENGTH)
  phone?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: {
      oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    },
    description:
      "Answers to the chapter's questions keyed by question id, as a chat form card's answers are.",
  })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: COUNCIL_FORM_PICKS_MAX,
    description:
      "On a council's form, every chapter ticked. Ignored on a chapter's form.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(COUNCIL_FORM_PICKS_MAX)
  @IsUUID('all', { each: true })
  chapter_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: COUNCIL_FORM_PICKS_MAX,
    description:
      "On a council's form, the chapters the page showed ticked that they unticked: each is withdrawn from, unless they joined it. Ignored on a chapter's form.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(COUNCIL_FORM_PICKS_MAX)
  @IsUUID('all', { each: true })
  left_chapter_ids?: string[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: INTEREST_FORM_REFERRER_MAX_LENGTH,
    description: '"Who referred you?", free text.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(INTEREST_FORM_REFERRER_MAX_LENGTH)
  referrer?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: INTEREST_FORM_LABEL_MAX_LENGTH,
    description:
      "The QR code's source label; one the form doesn't have is recorded as none.",
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(INTEREST_FORM_LABEL_MAX_LENGTH)
  source_label?: string | null;

  @ApiProperty({
    description: '"I agree, and I\'m 18 or older": must be true.',
  })
  @IsStrictBoolean()
  @Equals(true, { message: 'agree must be true' })
  agree: boolean;

  @ApiPropertyOptional({
    type: String,
    description:
      "The form's `consent.version`, as the page showed it: the words this person agreed to. Left out by a page opened before pages sent it, which is recorded under the first version.",
  })
  @IsOptional()
  @IsIn(INTEREST_FORM_CONSENT_VERSIONS)
  consent_version?: string;
}

export class InterestFormWithdrawTokenDto {
  @ApiProperty({
    description:
      'The token from the "Withdraw or delete my info" link in the confirmation email.',
    maxLength: 64,
  })
  @IsString()
  @MaxLength(64)
  token: string;
}

export class InterestFormWithdrawDto extends InterestFormWithdrawTokenDto {
  @ApiProperty({
    enum: ['chapter', 'everywhere'],
    description:
      "`chapter` withdraws from the form's chapter, or for a council's form from the council's list and every chapter on it but one they joined; `everywhere` deletes the recruitment information.",
  })
  @IsIn(['chapter', 'everywhere'])
  scope: 'chapter' | 'everywhere';
}

// Responses -----------------------------------------------------------------------

export class InterestFormOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  label: string;
}

export class InterestFormQuestionDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: FORM_QUESTION_TYPES })
  type: FormQuestionType;

  @ApiProperty()
  title: string;

  @ApiProperty()
  required: boolean;

  @ApiPropertyOptional({ type: [InterestFormOptionDto] })
  options?: InterestFormOptionDto[];
}

export class InterestFormDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'The public page is `/f/<slug>`.' })
  slug: string;

  @ApiProperty({ example: '/f/k3mz8qpt2a' })
  path: string;

  @ApiProperty()
  is_open: boolean;

  @ApiProperty({ type: String, nullable: true })
  blurb: string | null;

  @ApiProperty({ type: [InterestFormQuestionDto] })
  questions: InterestFormQuestionDto[];

  @ApiProperty()
  ask_referrer: boolean;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

export class InterestFormLabelDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'tabling-quad' })
  label: string;

  @ApiProperty({
    example: '/f/k3mz8qpt2a?src=tabling-quad',
    description: "The path the label's QR code opens.",
  })
  path: string;
}

export class InterestFormSettingsDto {
  @ApiProperty({
    description:
      'False for an NPHC chapter, which never gets an interest form.',
  })
  offered: boolean;

  @ApiProperty({ type: InterestFormDto, nullable: true })
  form: InterestFormDto | null;

  @ApiProperty({ type: [InterestFormLabelDto] })
  labels: InterestFormLabelDto[];
}

export class CouncilFormLinkDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'The public page is `/f/<slug>`.' })
  slug: string;

  @ApiProperty({ example: '/f/k3mz8qpt2a' })
  path: string;

  @ApiProperty({ description: 'False once an officer stopped sign-ups.' })
  is_open: boolean;
}

export class CouncilFormSettingsDto {
  @ApiProperty({ type: CouncilFormLinkDto })
  form: CouncilFormLinkDto;

  @ApiProperty({ type: [InterestFormLabelDto] })
  labels: InterestFormLabelDto[];

  @ApiProperty({ description: 'Whether Frapp has approved the council.' })
  approved: boolean;

  @ApiProperty({
    description:
      'Whether the page takes sign-ups now: approved, not stopped, and in an open season.',
  })
  takes_signups: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the next season opens, while none is open.',
  })
  opens_at: string | null;

  @ApiProperty({ description: 'How many chapters the form lists.' })
  chapters: number;

  @ApiProperty({
    type: [String],
    description:
      "Accepted chapters the form can't list because Recruitment is off there, by name.",
  })
  left_off: string[];
}

export class CouncilFormChapterDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  mark_text: string | null;

  @ApiProperty({ type: String, nullable: true })
  accent_color: string | null;
}

export class PublicInterestFormChapterDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  university: string;

  @ApiProperty({ type: String, nullable: true })
  mark_text: string | null;

  @ApiProperty({ type: String, nullable: true })
  accent_color: string | null;
}

export class PublicInterestFormVerifyDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The school whose address gets the code; null takes any address.',
  })
  school_name: string | null;

  @ApiProperty({ type: [String] })
  domains: string[];
}

export class ConsentRunDto {
  @ApiProperty()
  text: string;

  @ApiPropertyOptional({ description: 'A name shown in bold.' })
  strong?: boolean;
}

export class PublicInterestFormConsentDto {
  @ApiProperty({ description: 'Stored with each submission.' })
  version: string;

  @ApiProperty({
    type: [ConsentRunDto],
    description:
      'The approved consent text (`ifc-recruitment.md` § Consent and privacy text), shown above the submit button.',
  })
  runs: ConsentRunDto[];

  @ApiProperty({ example: "I agree, and I'm 18 or older" })
  agree_label: string;
}

export class PublicInterestFormDto {
  @ApiProperty()
  slug: string;

  @ApiProperty({
    enum: TENANT_KINDS,
    description:
      "Whose form it is. `chapter` below is the council for a council's.",
  })
  kind: TenantKind;

  @ApiProperty({ description: 'False shows "Recruitment isn\'t open".' })
  is_open: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: "When a council's sign-ups open, while they aren't.",
  })
  opens_at: string | null;

  @ApiProperty({
    type: [CouncilFormChapterDto],
    description: "The chapters to pick from; empty on a chapter's form.",
  })
  chapters: CouncilFormChapterDto[];

  @ApiProperty({ type: PublicInterestFormChapterDto })
  chapter: PublicInterestFormChapterDto;

  @ApiProperty({ type: String, nullable: true })
  blurb: string | null;

  @ApiProperty({
    type: [InterestFormQuestionDto],
    description: 'Empty while the form is closed.',
  })
  questions: InterestFormQuestionDto[];

  @ApiProperty()
  ask_referrer: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The `src` label, when it's one of the form's QR codes.",
  })
  source_label: string | null;

  @ApiProperty({ type: PublicInterestFormVerifyDto })
  verify: PublicInterestFormVerifyDto;

  @ApiProperty({ type: PublicInterestFormConsentDto })
  consent: PublicInterestFormConsentDto;
}

export class InterestFormCodeSentDto {
  @ApiProperty()
  email: string;

  @ApiProperty({ format: 'date-time' })
  expires_at: string;

  @ApiProperty()
  resend_after_seconds: number;
}

export class InterestFormPrefillDto {
  @ApiProperty()
  first_name: string;

  @ApiProperty()
  last_name: string;

  @ApiProperty({ type: String, nullable: true })
  preferred_name: string | null;

  @ApiProperty({ type: Number, nullable: true })
  class_year: number | null;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;
}

export class InterestFormVerifiedDto {
  @ApiProperty()
  email: string;

  @ApiProperty({
    description:
      'Send with the submission. Good for 30 minutes and spent once.',
  })
  proof: string;

  @ApiProperty({
    type: InterestFormPrefillDto,
    nullable: true,
    description:
      'The details this address last gave, filled in only after the code matched.',
  })
  prefill: InterestFormPrefillDto | null;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      "On a council's form, the listed chapters they already picked, on any form.",
  })
  chapter_ids: string[];
}

export class InterestFormSubmittedDto {
  @ApiProperty()
  chapter_name: string;

  @ApiProperty({
    type: [String],
    description:
      "The chapters a council's form gave their details to, by name; empty for a chapter's.",
  })
  chapters: string[];
}

export class CandidateFormAnswerDto {
  @ApiProperty()
  question: string;

  @ApiProperty()
  answer: string;
}

export class CandidateFormReferrerDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  display_name: string;
}

export class CandidateFormSubmissionDto {
  @ApiProperty({ format: 'date-time' })
  submitted_at: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  first_name: string;

  @ApiProperty()
  last_name: string;

  @ApiProperty({ type: String, nullable: true })
  preferred_name: string | null;

  @ApiProperty({ type: Number, nullable: true })
  class_year: number | null;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  @ApiProperty({ type: String, nullable: true })
  source_label: string | null;

  @ApiProperty({ type: String, nullable: true })
  referrer_text: string | null;

  @ApiProperty({
    type: CandidateFormReferrerDto,
    nullable: true,
    description: 'The member the referrer text names, when exactly one does.',
  })
  referrer_suggestion: CandidateFormReferrerDto | null;

  @ApiProperty({
    description:
      'Whether a member confirmed `referrer_suggestion`; false when there is none.',
  })
  referrer_confirmed: boolean;

  @ApiProperty({
    type: () => CandidateFormNamesakeDto,
    nullable: true,
    description:
      'A hand-added prospect of the same name the chapter is asked to link (`rush:add`); null for none.',
  })
  namesake: CandidateFormNamesakeDto | null;

  @ApiProperty({ type: [CandidateFormAnswerDto] })
  answers: CandidateFormAnswerDto[];
}

export class CandidateFormNamesakeDto {
  @ApiProperty({ format: 'uuid' })
  candidate_id: string;

  @ApiProperty()
  display_name: string;
}

export class LinkedCandidateDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The hand-added prospect that remains; the form one is gone.',
  })
  candidate_id: string;
}

export class CandidateFormDto {
  @ApiProperty({
    type: CandidateFormSubmissionDto,
    nullable: true,
    description: "The candidate's newest form submission; null for none.",
  })
  submission: CandidateFormSubmissionDto | null;
}

export class InterestFormWithdrawalPreviewDto {
  @ApiProperty({ enum: TENANT_KINDS })
  kind: TenantKind;

  @ApiProperty({ description: "The chapter's name, or the council's." })
  chapter_name: string;

  @ApiProperty({
    description:
      'Whether the address has a school-wide recruitment record that `everywhere` deletes.',
  })
  at_school: boolean;
}
