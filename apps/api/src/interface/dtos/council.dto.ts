import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  COUNCIL_NAME_MAX,
  COUNCIL_REFERENCE_MAX,
  COUNCIL_REVIEW_DECISIONS,
  COUNCIL_REVIEW_STATUSES,
  COUNCIL_STANDINGS,
  COUNCIL_TITLE_MAX,
  COUNCIL_TYPES,
  RECRUITMENT_MODELS,
  TENANT_KINDS,
  type CouncilReviewDecision,
  type CouncilReviewState,
  type CouncilReviewStatus,
  type CouncilStanding,
  type CouncilType,
  type RecruitmentModel,
  type TenantKind,
} from '@repo/validation';
import type { CouncilReviewPage } from '../../application/services/council-review.service';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

/** `POST /v1/councils` (#5933, `school-layer.md` § 5.3). */
export class CreateCouncilDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The school the council is at. The caller must hold a verified school email there.',
  })
  @IsUUID()
  school_id: string;

  @ApiProperty({ enum: COUNCIL_TYPES })
  @IsIn(COUNCIL_TYPES)
  council_type: CouncilType;

  @ApiProperty({ example: 'RPI IFC', maxLength: COUNCIL_NAME_MAX })
  @IsString()
  @MaxLength(COUNCIL_NAME_MAX)
  name: string;

  @ApiProperty({
    description:
      "The founder's title: a seeded title's key from the type's role pack (`pickableCouncilTitles` in `@repo/validation`), or `custom` with `custom_title`.",
    example: 'vp_recruitment',
    maxLength: 40,
  })
  @IsString()
  @MaxLength(40)
  title_key: string;

  @ApiPropertyOptional({
    description:
      "With `title_key: 'custom'`: the founder's own title, a new role in the Executive board.",
    example: 'Recruitment Chair',
    maxLength: COUNCIL_TITLE_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUNCIL_TITLE_MAX)
  custom_title?: string;

  @ApiPropertyOptional({
    description:
      "The council's website or Instagram, which the Frapp team checks it by.",
    example: '@northfieldifc',
    maxLength: COUNCIL_REFERENCE_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUNCIL_REFERENCE_MAX)
  reference?: string;

  @ApiProperty({
    description:
      'The founder accepted the Terms of Service and Privacy Policy, for the council and for themselves. Must be true, as chapter onboarding requires (spec/behavior/legal.md).',
  })
  @IsStrictBoolean()
  @Equals(true, {
    message: 'Terms of Service and Privacy Policy must be accepted',
  })
  accept_terms_privacy: boolean;
}

/** What `POST /v1/councils` answers: the new tenant, for the switcher. */
export class CreatedCouncilDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: TENANT_KINDS, example: 'council' })
  kind: TenantKind;
}

export class CouncilSchoolDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Rensselaer Polytechnic Institute' })
  name: string;

  @ApiProperty({ example: 'RPI' })
  short_name: string;
}

/** Where the Frapp team's check of the council stands (#8756). */
export class CouncilReviewStateDto implements CouncilReviewState {
  @ApiProperty({
    enum: COUNCIL_REVIEW_STATUSES,
    description:
      '`waiting` on the Frapp team, `asked` while the team waits on the council, or `approved`.',
  })
  status: CouncilReviewStatus;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decided_at: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Where the caller hears the answer: their school address, only for the person who started the council and only until it is approved.',
  })
  notify_email: string | null;
}

/** `GET /v1/council`: the active council's own profile. */
export class CouncilProfileDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: COUNCIL_TYPES })
  council_type: CouncilType;

  @ApiProperty({ enum: RECRUITMENT_MODELS })
  recruitment_model: RecruitmentModel;

  @ApiProperty({
    description:
      'Whether Frapp staff verified the council (`council_verified_at`). Every council starts unverified.',
  })
  verified: boolean;

  @ApiProperty({ type: CouncilReviewStateDto, nullable: true })
  review: CouncilReviewStateDto | null;

  @ApiProperty({ type: CouncilSchoolDto, nullable: true })
  school: CouncilSchoolDto | null;
}

/** `POST /v1/council/review`: the council's answer to Ask for more. */
export class AnswerCouncilReviewDto {
  @ApiProperty({
    description:
      "The council's page on the school's site, or its advisor's email.",
    maxLength: COUNCIL_REFERENCE_MAX,
  })
  @IsString()
  @Matches(/\S/, { message: 'Add a page or an email.' })
  @MaxLength(COUNCIL_REFERENCE_MAX)
  proof: string;
}

const REVIEW_TOKEN =
  'The token from the review link’s fragment (`/council-review#<token>`). In the body, never a URL.';

/** `POST /v1/council-reviews/open`. */
export class OpenCouncilReviewDto {
  @ApiProperty({ description: REVIEW_TOKEN })
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token: string;
}

/** `POST /v1/council-reviews/decide`. */
export class DecideCouncilReviewDto extends OpenCouncilReviewDto {
  @ApiProperty({ enum: COUNCIL_REVIEW_DECISIONS })
  @IsIn(COUNCIL_REVIEW_DECISIONS)
  decision: CouncilReviewDecision;
}

export class ReviewedCouncilDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  approved: boolean;
}

/** What the Frapp team checks a council by. */
export class CouncilReviewDto implements CouncilReviewPage {
  @ApiProperty()
  council_name: string;

  @ApiProperty({ enum: COUNCIL_TYPES })
  council_type: CouncilType;

  @ApiProperty()
  school_name: string;

  @ApiProperty({ enum: COUNCIL_REVIEW_STATUSES })
  status: CouncilReviewStatus;

  @ApiProperty({ format: 'date-time' })
  started_at: string;

  @ApiProperty({ type: String, nullable: true })
  started_by_name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The school address they proved with a code.',
  })
  started_by_email: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The email domain approving adds for the school, from that address. Null when the school already has one.',
  })
  adds_domain: string | null;

  @ApiProperty({ type: String, nullable: true })
  started_title: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The council's website or Instagram, as typed.",
  })
  reference: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the council sent after Ask for more, as typed.',
  })
  proof: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decided_at: string | null;

  @ApiProperty({ type: String, nullable: true })
  decided_by_name: string | null;

  @ApiProperty()
  chapters_on_frapp: number;

  @ApiProperty({
    description:
      'Chapters the council invited, which hear of it once it is approved.',
  })
  invites_waiting: number;

  @ApiProperty({
    type: [ReviewedCouncilDto],
    description: "The school's other councils on Frapp.",
  })
  other_councils: ReviewedCouncilDto[];
}

/** One of a school's councils, for someone verified there (#8757). */
export class SchoolCouncilDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'RPI IFC' })
  name: string;

  @ApiProperty({ enum: COUNCIL_TYPES })
  council_type: CouncilType;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Who started it; null once their account is gone.',
  })
  started_by_name: string | null;

  @ApiProperty({
    enum: COUNCIL_STANDINGS,
    description:
      'Where the caller stands: in it, asked to join within the last week, or neither.',
  })
  standing: CouncilStanding;
}

/** `POST /v1/schools/:schoolId/councils/:councilId/join-requests`. */
export class AskToJoinDto {
  @ApiPropertyOptional({
    description:
      'True when the user agreed to the current Terms of Service and Privacy Policy: the page that asks sends it on every ask, under its one-line Terms notice. Needed only if they have not accepted the current version.',
  })
  @IsOptional()
  @IsStrictBoolean()
  @Equals(true, {
    message: 'Terms of Service and Privacy Policy must be accepted',
  })
  accept_terms_privacy?: boolean;
}

/** Someone asking to join the council (#8757). */
export class JoinRequestDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ nullable: true, type: String, example: 'Jordan Reyes' })
  name: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'The school address they proved.',
  })
  school_email: string | null;

  @ApiProperty({ format: 'date-time' })
  asked_at: string;
}
