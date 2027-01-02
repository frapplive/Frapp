import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  ASSIGNMENT_TYPES,
  BACKWORK_UNSURE_KEYS,
  DOCUMENT_VARIANTS,
  MAX_BACKWORK_DRAFT_BATCH,
  MAX_BACKWORK_NAME_PAGES,
  MAX_BACKWORK_NAME_PAGE_CHARS,
  MAX_BACKWORK_SORT_FILES,
  MAX_BACKWORK_SORT_PATH,
  MAX_BACKWORK_SORT_TEXT,
  MAX_BACKWORK_UPLOAD_BATCH,
  MAX_BACKWORK_ZIP_FILES,
  MAX_COURSE_NAME_LENGTH,
  MAX_COURSE_NICKNAMES,
  MAX_COURSE_NICKNAME_LENGTH,
  SEMESTERS,
  YEAR_MAX,
} from '@repo/validation';
import { INT4_MAX } from '#domain/constants/field-limits';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { splitIdList } from './id-list-query';
import { RequestPresignedUploadUrlDto } from './presigned-upload-url.dto';

export class RequestBackworkUploadUrlDto extends RequestPresignedUploadUrlDto {}

export class BackworkUploadUrlResponseDto {
  @ApiProperty({
    description: 'Short-lived signed URL; PUT the bytes to it.',
  })
  upload_url: string;

  @ApiProperty({
    description: 'Storage path to send on the confirm-upload call.',
  })
  storage_path: string;

  @ApiProperty({
    description: 'Server-allocated resource id embedded in storage_path.',
  })
  resource_id: string;
}

/**
 * A document's metadata, shared by the confirm body and a draft edit (#5208).
 * Every field is optional. In a draft edit, a field sent as `null` clears it.
 */
export class BackworkFieldsDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Department code (e.g. "CS")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  department_code?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Course number (e.g. "101")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  course_number?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'The course\'s name ("Calculus I"). Saved only when the course has no name yet; an upload never renames a course.',
    maxLength: MAX_COURSE_NAME_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_COURSE_NAME_LENGTH)
  course_name?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Professor name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  professor_name?: string;

  @ApiPropertyOptional({ nullable: true, maximum: YEAR_MAX })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(YEAR_MAX)
  year?: number;

  @ApiPropertyOptional({ nullable: true, enum: SEMESTERS })
  @IsOptional()
  @IsIn(SEMESTERS)
  semester?: string;

  @ApiPropertyOptional({ nullable: true, enum: ASSIGNMENT_TYPES })
  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  assignment_type?: string;

  @ApiPropertyOptional({ nullable: true, maximum: INT4_MAX })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  assignment_number?: number;

  @ApiPropertyOptional({ nullable: true, enum: DOCUMENT_VARIANTS })
  @IsOptional()
  @IsIn(DOCUMENT_VARIANTS)
  document_variant?: string;

  @ApiPropertyOptional({ nullable: true, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    nullable: true,
    enum: BACKWORK_UNSURE_KEYS,
    isArray: true,
    description:
      'For a draft: the details that are guesses, each by the field that stands for it (`department_code` is the whole class, `semester` the whole term). An edit takes the fields it sets or clears off the list by itself. Not kept once the file is published.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(BACKWORK_UNSURE_KEYS.length)
  @IsIn(BACKWORK_UNSURE_KEYS, { each: true })
  unsure?: string[];
}

export class ConfirmBackworkUploadDto extends BackworkFieldsDto {
  @ApiProperty({ description: 'Storage path returned from upload-url' })
  @IsString()
  storage_path: string;

  @ApiProperty({
    description:
      'SHA-256 hash of the uploaded file, as 64 lowercase hex characters',
    pattern: '^[0-9a-f]{64}$',
  })
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  file_hash: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsStrictBoolean()
  is_redacted?: boolean;

  @ApiPropertyOptional({
    description:
      'Save as a draft: the fields are kept as sent, not filed, and only the uploader sees the file until it is published (POST /v1/backwork/drafts/publish).',
  })
  @IsOptional()
  @IsStrictBoolean()
  draft?: boolean;

  @ApiPropertyOptional({
    description:
      "For a draft: false when one of its pages may still show a name. Such a draft is not read by the AI fill and can't be published until POST /v1/backwork/drafts/{id}/check. Left out, the draft counts as checked.",
  })
  @IsOptional()
  @IsStrictBoolean()
  pages_checked?: boolean;
}

export class RequestBackworkUploadUrlsDto {
  @ApiProperty({
    type: [RequestBackworkUploadUrlDto],
    maxItems: MAX_BACKWORK_UPLOAD_BATCH,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_UPLOAD_BATCH)
  @ValidateNested({ each: true })
  @Type(() => RequestBackworkUploadUrlDto)
  files: RequestBackworkUploadUrlDto[];
}

export class BackworkUploadUrlsResponseDto {
  @ApiProperty({
    type: [BackworkUploadUrlResponseDto],
    description: 'One per file, in the order sent',
  })
  tickets: BackworkUploadUrlResponseDto[];
}

export class ConfirmBackworkUploadsDto {
  @ApiProperty({
    type: [ConfirmBackworkUploadDto],
    maxItems: MAX_BACKWORK_UPLOAD_BATCH,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_UPLOAD_BATCH)
  @ValidateNested({ each: true })
  @Type(() => ConfirmBackworkUploadDto)
  files: ConfirmBackworkUploadDto[];
}

export class BackworkConfirmResultDto {
  @ApiProperty({ description: 'The storage path this result is for' })
  storage_path: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: 'The saved resource or draft, when it was saved',
  })
  resource?: object;

  @ApiPropertyOptional({
    description: 'Why it was not saved, in words to show, when it was not',
  })
  error?: string;
}

export class BackworkConfirmResultsDto {
  @ApiProperty({
    type: [BackworkConfirmResultDto],
    description: 'One result per file, in the order sent',
  })
  results: BackworkConfirmResultDto[];
}

/** A draft whose pages the uploader has looked at, with the new file when they changed its boxes. */
export class CheckBackworkDraftDto {
  @ApiPropertyOptional({
    description:
      'Storage path from upload-url of the file made again with the boxes as the uploader left them. Leave out when no box changed.',
  })
  @IsOptional()
  @IsString()
  storage_path?: string;

  @ApiPropertyOptional({
    description: 'SHA-256 hash of that file. Required with storage_path.',
  })
  @ValidateIf((dto: CheckBackworkDraftDto) => dto.storage_path !== undefined)
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  file_hash?: string;

  @ApiPropertyOptional({
    default: true,
    description:
      'False when the new file was covered without the uploader looking at it, so it still waits for that before it can be published.',
  })
  @IsOptional()
  @IsStrictBoolean()
  pages_checked?: boolean;
}

export class BackworkDraftFileUrlDto {
  @ApiProperty({
    description:
      "A link to the draft's stored file, good for five minutes, for the uploader's browser to show its pages.",
  })
  url: string;
}

/** Ids of the caller's own drafts, for an edit, a publish or a delete. */
class BackworkDraftIdsDto {
  @ApiProperty({
    type: [String],
    maxItems: MAX_BACKWORK_DRAFT_BATCH,
    description: "The caller's drafts. Other ids are left out.",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_DRAFT_BATCH)
  @IsUUID(undefined, { each: true })
  ids: string[];
}

export class UpdateBackworkDraftsDto extends BackworkDraftIdsDto {
  @ApiProperty({
    type: BackworkFieldsDto,
    description:
      'Fields to set on every listed draft. Fields left out keep their value; a field sent as null clears it.',
  })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => BackworkFieldsDto)
  fields: BackworkFieldsDto;
}

export class EditBackworkDraftDto {
  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiProperty({
    type: BackworkFieldsDto,
    description:
      'Fields to set on this draft. Fields left out keep their value; a field sent as null clears it.',
  })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => BackworkFieldsDto)
  fields: BackworkFieldsDto;

  @ApiPropertyOptional({
    enum: [false],
    description:
      'False when one of its pages turned out to need a look, so it waits for POST /v1/backwork/drafts/{id}/check before it can be published.',
  })
  @IsOptional()
  @IsStrictBoolean()
  @IsIn([false])
  pages_checked?: false;
}

export class EditBackworkDraftsDto {
  @ApiProperty({
    type: [EditBackworkDraftDto],
    maxItems: MAX_BACKWORK_DRAFT_BATCH,
    description: "The caller's drafts. Other ids are left out.",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_DRAFT_BATCH)
  @ValidateNested({ each: true })
  @Type(() => EditBackworkDraftDto)
  drafts: EditBackworkDraftDto[];
}

export class PublishBackworkDraftsDto extends BackworkDraftIdsDto {}

export class BackworkDraftFailureDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'Why it stayed a draft, in words to show.' })
  message: string;
}

export class PublishBackworkDraftsResponseDto {
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: 'The filed resources.',
  })
  published: object[];

  @ApiProperty({ type: [BackworkDraftFailureDto] })
  failed: BackworkDraftFailureDto[];
}

export class DeleteBackworkDraftsDto extends BackworkDraftIdsDto {}

export class DeleteBackworkDraftsResponseDto {
  @ApiProperty({
    type: [String],
    description:
      "The drafts that were deleted. One left out wasn't the caller's draft, or was already gone.",
  })
  deleted_ids: string[];
}

export class UpdateDepartmentDto {
  @ApiPropertyOptional({ description: 'Full department name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;
}

export class BackworkCourseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({ format: 'uuid' })
  department_id: string;

  @ApiProperty({ description: 'Course number as first saved, e.g. "1010"' })
  course_number: string;

  @ApiProperty({
    description:
      'The course number trimmed and lowercased; files join a course by department_id and this.',
  })
  course_key: string;

  @ApiProperty({ type: String, nullable: true, example: 'Calculus I' })
  name: string | null;

  @ApiProperty({ type: [String], example: ['Calc 1', 'Calc I'] })
  nicknames: string[];

  @ApiProperty()
  created_at: string;

  @ApiProperty()
  updated_at: string;
}

/**
 * A change to a course's name and nicknames, creating its entry on first
 * write. Nicknames travel as a change (remove, then add) that one SQL
 * statement applies to the row as it is when it runs, so an edit never drops a
 * nickname someone else saved and two first writes don't collide. Who
 * may change what is `courseEditRefusal` (domain/utils/backwork-course-rules).
 */
export class UpsertBackworkCourseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  department_id: string;

  @ApiProperty({ description: 'Course number (e.g. "1010")', maxLength: 20 })
  @IsString()
  @MaxLength(20)
  @Matches(/\S/, { message: 'course_number must not be blank' })
  course_number: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_COURSE_NAME_LENGTH,
    description:
      'Omit to keep the stored name. A blank or null clears it (backwork:admin).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_COURSE_NAME_LENGTH)
  name?: string | null;

  @ApiPropertyOptional({
    type: [String],
    maxItems: MAX_COURSE_NICKNAMES,
    description:
      'Nicknames to add to the list as stored. Open to backwork:upload; a list past the cap is a 400.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_COURSE_NICKNAMES)
  @IsString({ each: true })
  @MaxLength(MAX_COURSE_NICKNAME_LENGTH, { each: true })
  add_nicknames?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: MAX_COURSE_NICKNAMES,
    description:
      'Nicknames to remove from the list as stored, matched case-insensitively. Needs backwork:admin.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_COURSE_NICKNAMES)
  @IsString({ each: true })
  @MaxLength(MAX_COURSE_NICKNAME_LENGTH, { each: true })
  remove_nicknames?: string[];
}

export class UpdateProfessorDto {
  @ApiPropertyOptional({ description: 'Professor name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;
}

export class MergeBackworkTaxonomyDto {
  @ApiProperty({
    description: 'Id of the row to merge into; the source is deleted',
  })
  @IsUUID()
  target_id: string;
}

export class MergeBackworkTaxonomyResponseDto {
  @ApiProperty({
    description: 'Count of resources reassigned from source to target',
  })
  reassigned: number;
}

export class BackworkDownloadUrlsQueryDto {
  @ApiProperty({
    description: `Comma-separated resource ids to sign, at most ${MAX_BACKWORK_ZIP_FILES}`,
    type: String,
    example:
      '3f0c1d9e-0000-4000-8000-000000000001,3f0c1d9e-0000-4000-8000-000000000002',
  })
  @Transform(({ value }: { value: unknown }) => splitIdList(value))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_ZIP_FILES)
  @IsUUID(undefined, { each: true })
  ids: string[];
}

export class BackworkDownloadUrlDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    description: 'Short-lived signed URL that downloads the file',
  })
  download_url: string;
}

export class BackworkDownloadUrlsResponseDto {
  @ApiProperty({
    type: [BackworkDownloadUrlDto],
    description:
      'In the order asked. An id not in this chapter, or that could not be signed, is left out.',
  })
  files: BackworkDownloadUrlDto[];
}

export class BackworkDraftFillResponseDto {
  @ApiProperty({
    enum: [
      'filled',
      'nothing_found',
      'unreadable',
      'not_redacted',
      'not_checked',
      'refused',
      'unavailable',
      'invalid_output',
    ],
    description:
      '`filled`: fields were set. `nothing_found`: the file was read and nothing new could be told. `unreadable`: too little text to read (likely a scan) or too large to open. A draft an earlier fill already answered (`draft_fields.ai_fill` set) gets that outcome again, with `filled` empty, and nothing is read. The rest leave the draft unchanged: `not_redacted` (uploaded as-is, so its file is never read), `not_checked` (saved without its pages being looked at, so it waits for the uploader to check it), `refused` (the provider declined), `unavailable` (a spend cap, `reason` says which), `invalid_output` (try again).',
  })
  status: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'The fields this fill set: empty when an earlier fill had already answered the draft. Absent when the draft is unchanged.',
  })
  filled?: string[];

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'The draft as it now stands. `draft_fields.ai_filled` lists the fields an AI fill set that nobody has edited since.',
  })
  draft?: object;

  @ApiPropertyOptional()
  reason?: string;
}

const BACKWORK_AI_STATUSES = [
  'ok',
  'refused',
  'unavailable',
  'invalid_output',
] as const;

const AI_STATUS_DESCRIPTION =
  '`ok` when anything was answered. Otherwise the list is empty: `refused` (the provider declined), `unavailable` (a spend cap), `invalid_output` (try again).';

/** A caller's own name for an item, sent back with its answer. */
const MAX_REF_LENGTH = 64;

export class BackworkSortFileDto {
  @ApiProperty({
    maxLength: MAX_REF_LENGTH,
    description:
      "The caller's own name for the file, sent back with its answer",
  })
  @IsString()
  @MaxLength(MAX_REF_LENGTH)
  ref: string;

  @ApiProperty({
    maxLength: MAX_BACKWORK_SORT_PATH,
    description: 'Its folders and name, as they are on the device',
    example: 'CHEM 1010/Exams/exam 2 key.pdf',
  })
  @IsString()
  @MaxLength(MAX_BACKWORK_SORT_PATH)
  path: string;

  @ApiPropertyOptional({
    maxLength: MAX_BACKWORK_SORT_TEXT,
    description:
      'Its opening words. The device leaves out every word under a box.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_BACKWORK_SORT_TEXT)
  text?: string;
}

export class SortBackworkFilesDto {
  @ApiProperty({
    type: [BackworkSortFileDto],
    maxItems: MAX_BACKWORK_SORT_FILES,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_SORT_FILES)
  @ValidateNested({ each: true })
  @Type(() => BackworkSortFileDto)
  files: BackworkSortFileDto[];

  @ApiPropertyOptional({
    maxLength: 60,
    description: 'The class the upload was opened from, such as "CHEM 1010"',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  course?: string;
}

export class BackworkSortedFileDto {
  @ApiProperty()
  ref: string;

  @ApiProperty({ type: BackworkFieldsDto })
  fields: object;

  @ApiProperty({
    enum: BACKWORK_UNSURE_KEYS,
    isArray: true,
    description: 'The details among `fields` that are guesses',
  })
  unsure: string[];
}

export class SortBackworkFilesResponseDto {
  @ApiProperty({
    enum: BACKWORK_AI_STATUSES,
    description: AI_STATUS_DESCRIPTION,
  })
  status: string;

  @ApiProperty({
    type: [BackworkSortedFileDto],
    description: 'A file that could not be sorted is left out',
  })
  files: BackworkSortedFileDto[];
}

export class BackworkNamesPageDto {
  @ApiProperty({
    maxLength: MAX_REF_LENGTH,
    description:
      "The caller's own name for the page, sent back with its answer",
  })
  @IsString()
  @MaxLength(MAX_REF_LENGTH)
  ref: string;

  @ApiProperty({
    maxLength: MAX_BACKWORK_NAME_PAGE_CHARS,
    description: 'The page as a JPEG, base64, without a data: prefix',
  })
  @IsString()
  @MaxLength(MAX_BACKWORK_NAME_PAGE_CHARS)
  @Matches(/^\/9j\//, { message: 'image must be a base64 JPEG' })
  image: string;

  @ApiProperty({ description: "The picture's width in pixels", maximum: 2000 })
  @IsInt()
  @Min(1)
  @Max(2000)
  width: number;

  @ApiProperty({ description: "The picture's height in pixels", maximum: 2000 })
  @IsInt()
  @Min(1)
  @Max(2000)
  height: number;
}

export class FindBackworkNamesDto {
  @ApiProperty({
    type: [BackworkNamesPageDto],
    maxItems: MAX_BACKWORK_NAME_PAGES,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BACKWORK_NAME_PAGES)
  @ValidateNested({ each: true })
  @Type(() => BackworkNamesPageDto)
  pages: BackworkNamesPageDto[];
}

export class BackworkNameBoxDto {
  @ApiProperty({ description: "Share of the page's width from its left" })
  x: number;

  @ApiProperty({ description: "Share of the page's height from its top" })
  y: number;

  @ApiProperty()
  width: number;

  @ApiProperty()
  height: number;
}

export class BackworkNamesFoundDto {
  @ApiProperty()
  ref: string;

  @ApiProperty({ type: [BackworkNameBoxDto] })
  boxes: BackworkNameBoxDto[];

  @ApiProperty({
    description:
      'False when something on the page may be a name and could not be read, so a person should look',
  })
  sure: boolean;

  @ApiProperty({
    description: 'Someone wrote answers, working or a score on it',
  })
  filled_in: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "What its printed top says it is, without anyone's name",
  })
  heading: string | null;
}

export class FindBackworkNamesResponseDto {
  @ApiProperty({
    enum: BACKWORK_AI_STATUSES,
    description: AI_STATUS_DESCRIPTION,
  })
  status: string;

  @ApiProperty({
    type: [BackworkNamesFoundDto],
    description: 'A page that could not be read is left out',
  })
  pages: BackworkNamesFoundDto[];
}
