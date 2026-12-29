import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PickType,
} from '@nestjs/swagger';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  PNM_RETENTION_DEFAULT_DAYS,
  RECRUITMENT_TERM_MAX,
} from '@repo/validation';

const SEASON_STATUSES = ['planned', 'open', 'closed'] as const;
const PNM_SOURCES = [
  'interest_form',
  'council_registration',
  'council_import',
] as const;

// Seasons -----------------------------------------------------------------------

export class RecruitmentSeasonDto {
  @ApiProperty({ example: 'Spring 2027' })
  term: string;

  @ApiProperty({ format: 'date-time' })
  opens_at: string;

  @ApiProperty({ format: 'date-time' })
  closes_at: string;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  bid_window_opens_at: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  bid_window_closes_at: string | null;

  @ApiProperty({
    enum: SEASON_STATUSES,
    description: 'Set by its dates: `planned`, then `open`, then `closed`.',
  })
  status: (typeof SEASON_STATUSES)[number];

  @ApiProperty({
    description:
      'Days after `closes_at` a PNM record is kept (default and most 180).',
    example: PNM_RETENTION_DEFAULT_DAYS,
  })
  pnm_retention_days: number;
}

export class CreateRecruitmentSeasonDto {
  @ApiProperty({ example: 'Spring 2027', maxLength: RECRUITMENT_TERM_MAX })
  @IsString()
  @Matches(/\S/, { message: 'term must not be blank' })
  @MaxLength(RECRUITMENT_TERM_MAX)
  term: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  opens_at: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  closes_at: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @IsOptional()
  @IsISO8601({ strict: true })
  bid_window_opens_at?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @IsOptional()
  @IsISO8601({ strict: true })
  bid_window_closes_at?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: PNM_RETENTION_DEFAULT_DAYS })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(PNM_RETENTION_DEFAULT_DAYS)
  pnm_retention_days?: number;
}

export class UpdateRecruitmentSeasonDto {
  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  opens_at?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  closes_at?: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsISO8601({ strict: true })
  bid_window_opens_at?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsISO8601({ strict: true })
  bid_window_closes_at?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: PNM_RETENTION_DEFAULT_DAYS })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(PNM_RETENTION_DEFAULT_DAYS)
  pnm_retention_days?: number;
}

export class SeasonTermParamDto {
  @ApiProperty({ example: 'Spring 2027', maxLength: RECRUITMENT_TERM_MAX })
  @IsString()
  @MaxLength(RECRUITMENT_TERM_MAX)
  term: string;
}

// PNMs --------------------------------------------------------------------------

export class PnmSharedDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  first_name: string;

  @ApiProperty()
  last_name: string;

  @ApiProperty({ nullable: true, type: String })
  preferred_name: string | null;

  @ApiProperty({ example: 'student@rpi.edu' })
  school_email: string;

  @ApiProperty({ nullable: true, type: Number, example: 2030 })
  class_year: number | null;

  @ApiProperty({
    description:
      "Whether the person proved the school address. An imported record that hasn't reaches no chapter.",
  })
  email_verified: boolean;

  @ApiProperty({ enum: PNM_SOURCES })
  source: (typeof PNM_SOURCES)[number];
}

export class MasterListQueryDto {
  @ApiPropertyOptional({
    example: 'Spring 2027',
    maxLength: RECRUITMENT_TERM_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(RECRUITMENT_TERM_MAX)
  term?: string;
}

export class CouncilCandidateFormDto {
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: "The chapter whose form it was; null for the council's own.",
  })
  chapter_id: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'quad-table',
    description: "The QR code's label it came from.",
  })
  label: string | null;

  @ApiProperty({ format: 'date-time' })
  filled_at: string;
}

export class CouncilCandidateDto extends OmitType(PnmSharedDto, [
  'source',
] as const) {
  @ApiProperty({ format: 'date-time' })
  registered_at: string;

  @ApiProperty({
    description:
      'Whether a phone number is on file. Reading it is `GET …/phone`, logged.',
  })
  has_phone: boolean;

  @ApiProperty({
    type: [CouncilCandidateFormDto],
    description: 'Every form they filled out, the first one first.',
  })
  forms: CouncilCandidateFormDto[];

  @ApiProperty({
    type: [String],
    description: 'The member chapters they picked, by id.',
  })
  chapter_ids: string[];

  @ApiProperty({
    type: [String],
    description: 'The member chapters whose bid they accepted, by id.',
  })
  joined_chapter_ids: string[];
}

export class CouncilChapterCountsDto {
  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Its short name, else the letters it shows, else null.',
  })
  mark_text: string | null;

  @ApiProperty({
    example: '#6C2D7E',
    description:
      "What its mark is cut from: the color it picked, else its organization's, else Frapp's gold.",
  })
  color: string;

  @ApiProperty({
    description:
      'Invited by email and not in the council yet: `chapter_id` is the invite, and it has no bids.',
  })
  invited: boolean;

  @ApiProperty({ description: 'How many candidates picked it.' })
  interested: number;

  @ApiProperty({ description: 'Every bid it sent, whatever came of it.' })
  bids: number;

  @ApiProperty({ description: 'Bids waiting for an answer.' })
  bids_out: number;

  @ApiProperty({ description: 'Bids accepted.' })
  joined: number;
}

export class MasterListDto {
  @ApiProperty({
    type: RecruitmentSeasonDto,
    nullable: true,
    description: "The season shown; null for a council that hasn't made one.",
  })
  season: RecruitmentSeasonDto | null;

  @ApiProperty({
    type: [RecruitmentSeasonDto],
    description: 'Every season the council has, newest first.',
  })
  seasons: RecruitmentSeasonDto[];

  @ApiProperty({
    type: [CouncilChapterCountsDto],
    description: 'The member chapters, by name.',
  })
  chapters: CouncilChapterCountsDto[];

  @ApiProperty({
    type: [CouncilCandidateDto],
    description: 'Newest sign-up first.',
  })
  candidates: CouncilCandidateDto[];
}

export class RecruitmentCountsDto extends PickType(MasterListDto, [
  'season',
  'chapters',
] as const) {
  @ApiProperty({ description: "Everyone on the season's list." })
  signed_up: number;
}

export class PnmPhoneDto {
  @ApiProperty({ nullable: true, type: String })
  phone: string | null;
}

export class DuplicatePairDto {
  @ApiProperty({ type: PnmSharedDto })
  a: PnmSharedDto;

  @ApiProperty({ type: PnmSharedDto })
  b: PnmSharedDto;

  @ApiProperty({
    type: [String],
    enum: ['same_name_and_phone', 'same_name_and_class_year'],
    isArray: true,
  })
  reasons: ('same_name_and_phone' | 'same_name_and_class_year')[];
}

export class MergePnmsDto {
  @ApiProperty({ format: 'uuid', description: 'The record that stays.' })
  @IsUUID()
  survivor_id: string;

  @ApiProperty({ format: 'uuid', description: 'The record merged into it.' })
  @IsUUID()
  loser_id: string;
}

export class MergedPnmsDto {
  @ApiProperty({ format: 'uuid' })
  survivor_id: string;

  @ApiProperty({
    description:
      'Chapters that already had a candidate for each record keep both until they merge them themselves.',
  })
  candidate_conflicts: number;
}

export class DismissDuplicateDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  a: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  b: string;
}

export class ChapterPnmDto extends PnmSharedDto {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Only when the PNM chose to share it.',
  })
  phone: string | null;
}
