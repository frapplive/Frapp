import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  SCHOOL_PIECES,
  type SchoolPage,
  type SchoolPageCandidate,
  type SchoolPageChapter,
  type SchoolPageChapterRow,
  type SchoolPageForm,
  type SchoolPiece,
} from '@repo/validation';
import type { CouncilSchoolSettings } from '../../application/services/council-school.service';

/** `PATCH /v1/council/school-shares/{id}` (#8827). */
export class ChangeSchoolShareDto {
  @ApiProperty({
    enum: SCHOOL_PIECES,
    enumName: 'SchoolPiece',
    isArray: true,
    description:
      'What the address sees. `emails`, `phones`, `joined` and `picks` are columns of the candidate list, so they count only with `names`.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SCHOOL_PIECES.length)
  @IsIn(SCHOOL_PIECES, { each: true })
  pieces: SchoolPiece[];
}

/** `POST /v1/council/school-shares` (#8827). */
export class AddSchoolShareDto extends ChangeSchoolShareDto {
  @ApiProperty({ example: 'fsl@northfield.edu', maxLength: 320 })
  @IsString()
  @MaxLength(320)
  email: string;
}

export class SchoolShareDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ enum: SCHOOL_PIECES, enumName: 'SchoolPiece', isArray: true })
  pieces: SchoolPiece[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The name of whoever last opened it, signed in with this address; null until someone has.',
  })
  opened_by_name: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  opened_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      "When the email about it goes next; null once it went. It waits while the council isn't approved.",
  })
  mail_due_at: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class CouncilSchoolSharesDto implements CouncilSchoolSettings {
  @ApiProperty({
    type: [String],
    description: 'The domains an address must be on.',
  })
  domains: string[];

  @ApiProperty({
    description:
      'Whether the council recruits. One that does not has only `chapters` and `officers` to share.',
  })
  recruits: boolean;

  @ApiProperty({ type: [SchoolShareDto], description: 'First added first.' })
  shares: SchoolShareDto[];
}

export class SchoolPageChapterDto implements SchoolPageChapter {
  @ApiProperty()
  name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What its mark shows; null for its initials.',
  })
  mark_text: string | null;
}

export class SchoolPageChapterRowDto
  extends SchoolPageChapterDto
  implements SchoolPageChapterRow
{
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Null unless `chapter_numbers` is shared.',
  })
  interested: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Null unless `chapter_numbers` is shared.',
  })
  joined: number | null;
}

export class SchoolPageFormDto implements SchoolPageForm {
  @ApiProperty({
    type: SchoolPageChapterDto,
    nullable: true,
    description: "Whose form it was; null for the council's own.",
  })
  chapter: SchoolPageChapterDto | null;

  @ApiProperty({ format: 'date-time' })
  filled_at: string;
}

export class SchoolPageCandidateDto implements SchoolPageCandidate {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  first_name: string;

  @ApiProperty()
  last_name: string;

  @ApiProperty({ type: String, nullable: true })
  preferred_name: string | null;

  @ApiProperty({ type: Number, nullable: true })
  class_year: number | null;

  @ApiProperty({ format: 'date-time' })
  registered_at: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null unless `emails` is shared.',
  })
  school_email: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null unless `phones` is shared, and always on the preview.',
  })
  phone: string | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      "On the council's preview, whether there is a number the school would see; null on the school's page.",
  })
  has_phone: boolean | null;

  @ApiProperty({
    type: [SchoolPageChapterDto],
    nullable: true,
    description: 'Null unless `joined` is shared.',
  })
  joined: SchoolPageChapterDto[] | null;

  @ApiProperty({
    type: [SchoolPageFormDto],
    nullable: true,
    description: 'Null unless `picks` is shared.',
  })
  forms: SchoolPageFormDto[] | null;

  @ApiProperty({
    type: [SchoolPageChapterDto],
    nullable: true,
    description: 'Null unless `picks` is shared.',
  })
  picked: SchoolPageChapterDto[] | null;
}

export class SchoolPageNumbersDto {
  @ApiProperty()
  signed_up: number;

  @ApiProperty()
  joined: number;
}

export class SchoolPageOfficerDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;
}

export class SchoolPageDto implements SchoolPage {
  @ApiProperty({ format: 'uuid' })
  council_id: string;

  @ApiProperty()
  council_name: string;

  @ApiProperty({ type: String, nullable: true })
  council_mark_text: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The open season, else the next, else the last.',
  })
  term: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who added the address.',
  })
  shared_by: string | null;

  @ApiProperty({ enum: SCHOOL_PIECES, enumName: 'SchoolPiece', isArray: true })
  pieces: SchoolPiece[];

  @ApiProperty({ type: SchoolPageNumbersDto, nullable: true })
  numbers: SchoolPageNumbersDto | null;

  @ApiProperty({
    type: [SchoolPageChapterRowDto],
    nullable: true,
    description: 'The member chapters by name; null when not shared.',
  })
  chapters: SchoolPageChapterRowDto[] | null;

  @ApiProperty({
    type: [SchoolPageCandidateDto],
    nullable: true,
    description: 'Newest sign-up first; null when not shared.',
  })
  candidates: SchoolPageCandidateDto[] | null;

  @ApiProperty({
    type: [SchoolPageOfficerDto],
    nullable: true,
    description: 'Null when not shared.',
  })
  officers: SchoolPageOfficerDto[] | null;
}
