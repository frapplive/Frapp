import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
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
  ValidateNested,
} from 'class-validator';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { POSITION_MAX } from '#domain/constants/field-limits';
import {
  CHANNEL_ACCESS_ENTRY_PATTERN,
  CHANNEL_ACCESS_LIST_MAX,
  DOCUMENT_FOLDER_NAME_MAX,
  DOCUMENT_TITLE_MAX_LENGTH,
  DOCUMENT_TYPE_NAME_MAX_LENGTH,
  FOLDER_LEVELS,
  MAX_UPLOAD_BYTES,
  MEETING_TYPES,
  type FolderLevel,
  type MeetingType,
} from '@repo/validation';
import {
  ChannelAccessOptionDto,
  ChatCardNoteDto,
  ChatMessageDto,
} from './chat.dto';

/**
 * An entry that can hold Can edit or Can manage on a folder (#6449): a tier
 * or a role, never a group (the database's `document_level_list_valid`).
 */
const LEVEL_ENTRY_PATTERN =
  /^(tier|role):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The decorators a folder's Can edit and Can manage lists share. */
function LevelList(description: string): PropertyDecorator {
  return (target, key) => {
    ApiProperty({
      type: [String],
      maxItems: CHANNEL_ACCESS_LIST_MAX,
      description,
    })(target, key);
    IsArray()(target, key);
    ArrayMaxSize(CHANNEL_ACCESS_LIST_MAX)(target, key);
    IsString({ each: true })(target, key);
    Matches(LEVEL_ENTRY_PATTERN, {
      each: true,
      message: 'each entry must be tier:<id> or role:<id>',
    })(target, key);
  };
}

const ACCESS_ENTRY_MESSAGE =
  'each entry must be tier:<id>, role:<id> or group:<id>, as GET /v1/documents/access-options lists them';

/** The decorators every who-can-see field shares (#3642), as a channel's list. */
export function WhoCanSee(description: string): PropertyDecorator {
  return (target, key) => {
    ApiPropertyOptional({
      type: [String],
      nullable: true,
      maxItems: CHANNEL_ACCESS_LIST_MAX,
      description,
    })(target, key);
    IsOptional()(target, key);
    IsArray()(target, key);
    ArrayMaxSize(CHANNEL_ACCESS_LIST_MAX)(target, key);
    IsString({ each: true })(target, key);
    Matches(CHANNEL_ACCESS_ENTRY_PATTERN, {
      each: true,
      message: ACCESS_ENTRY_MESSAGE,
    })(target, key);
  };
}

export const FILE_WHO_CAN_SEE =
  "Who can see the file (#3642): null or left out for the same as its folder, or the tiers, roles and groups named, which narrow the folder's (a member passes both). Not empty. The caller's own tier and every tier above it are always kept.";
const FOLDER_WHO_CAN_SEE =
  "Who can see the folder and the files that follow it (#3642): null for everyone who can open Documents, or the tiers, roles and groups named. Not empty. The caller's own tier and every tier above it are always kept. Left out on a new top-level folder, it starts with the chapter's Actives and the caller's tier and above (#7889); send null to open it to everyone deliberately.";
const FILE_ALSO_SEEN_BY =
  "Readers the file adds past its folder's list and its own (#7890): the tiers and roles named see it, and its folder shows to them to find it. Null or empty for none. On a meeting's minutes, the meeting's invite still applies.";
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RequestPresignedUploadUrlDto } from './presigned-upload-url.dto';

export class RequestDocumentUploadUrlDto extends RequestPresignedUploadUrlDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The event the file is for (#7974). Whoever can edit the event may upload to it, with no Documents permission.',
  })
  @IsOptional()
  @IsUUID()
  event_id?: string;
}

export class DocumentUploadUrlResponseDto {
  @ApiProperty({
    description: 'Short-lived signed URL; PUT the bytes to it.',
  })
  upload_url: string;

  @ApiProperty({
    description: 'Storage path to send on the confirm-upload call.',
  })
  storage_path: string;

  @ApiProperty({
    description: 'Server-allocated document id embedded in storage_path.',
  })
  document_id: string;
}

/**
 * The ticket for a new version (`POST /v1/documents/:id/version-upload-url`,
 * #6055). Same shape as an upload's, but it is confirmed differently: with
 * `PUT /v1/documents/{id}/file`, and the id in its path is not a new
 * document's.
 */
export class DocumentVersionUploadUrlResponseDto {
  @ApiProperty({
    description: 'Short-lived signed URL; PUT the new version’s bytes to it.',
  })
  upload_url: string;

  @ApiProperty({
    description:
      'Storage path to send as storage_path on PUT /v1/documents/{id}/file, once the bytes are uploaded.',
  })
  storage_path: string;

  @ApiProperty({
    description:
      'The upload id embedded in storage_path. Not the versioned document’s id: the document keeps its own id, and no new document is made.',
  })
  document_id: string;
}

export class ConfirmDocumentUploadDto {
  @ApiProperty({ description: 'Storage path returned from upload-url' })
  @IsString()
  storage_path: string;

  @ApiProperty({ description: 'Document title' })
  @IsString()
  @MaxLength(DOCUMENT_TITLE_MAX_LENGTH)
  title: string;

  @ApiPropertyOptional({ description: 'Document description' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    description: 'Folder name (one level, flat structure)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(DOCUMENT_FOLDER_NAME_MAX)
  folder?: string;

  @ApiPropertyOptional({
    description: 'MIME content type, as declared for the upload',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  content_type?: string;

  @ApiPropertyOptional({ description: 'File size in bytes' })
  @IsOptional()
  @IsInt()
  @Min(0)
  byte_size?: number;

  @ApiPropertyOptional({
    description:
      "One of the chapter's document types, matched ignoring case and stored in the list's spelling. A name the chapter doesn't have yet is added to its list.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(DOCUMENT_TYPE_NAME_MAX_LENGTH)
  document_type?: string;

  @ApiPropertyOptional({
    description:
      'Date this document took effect (ISO date), distinct from the upload timestamp',
  })
  @IsOptional()
  @IsDateString()
  effective_date?: string;

  @WhoCanSee(FILE_WHO_CAN_SEE)
  who_can_see?: string[] | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The event the file is uploaded to (#7974). It is filed in Event files and opened by whoever the event invites, as the event stands; `folder` and `who_can_see` are refused with it. Attaching it to the event is a separate write (`PATCH /v1/events/{id}`).',
  })
  @IsOptional()
  @IsUUID()
  event_id?: string;
}

/**
 * A new version of an uploaded file (`PUT /v1/documents/:id/file`, #6055):
 * the storage path `POST /v1/documents/:id/version-upload-url` minted, once
 * the bytes are there. The document keeps its id, title, folder, who can
 * see it, pin and stars; the earlier file is deleted.
 */
export class ReplaceDocumentFileDto {
  @ApiProperty({
    description:
      'Storage path returned from version-upload-url, after the bytes were PUT to its upload_url',
  })
  @IsString()
  @MaxLength(1024)
  storage_path: string;

  @ApiProperty({
    description:
      'MIME content type of the new version, as declared for its upload; it may differ from the earlier file’s',
  })
  @IsString()
  @MaxLength(255)
  content_type: string;

  @ApiPropertyOptional({ description: 'Size of the new version in bytes' })
  // Omitted is "size unknown"; `null` is not a size.
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_UPLOAD_BYTES)
  byte_size?: number;
}

/**
 * Rename or refile one document (`PATCH /v1/documents/:id`, #5563). Send
 * either or both. `folder: null` files it at the top level, outside every
 * folder; left out, the folder stays as it is.
 */
export class UpdateDocumentDto {
  @ApiPropertyOptional({
    description:
      "New title. Refused for a file added by its Google Drive link, which keeps Drive's name.",
    maxLength: DOCUMENT_TITLE_MAX_LENGTH,
  })
  // `null` is not a title; `@IsOptional` would let it through as one.
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_TITLE_MAX_LENGTH)
  title?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Folder name to move it into; null for no folder. A name the chapter has no folder for makes one, as an upload does.',
    maxLength: DOCUMENT_FOLDER_NAME_MAX,
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(DOCUMENT_FOLDER_NAME_MAX)
  folder?: string | null;

  @WhoCanSee(FILE_ALSO_SEEN_BY)
  also_seen_by?: string[] | null;
}

/** Files one move takes (`POST /v1/documents/move`): a screen of selected rows. */
const DOCUMENT_MOVE_MAX = 200;

/** Refile many documents into one folder (`POST /v1/documents/move`, #5563). */
export class MoveDocumentsDto {
  @ApiProperty({ type: [String], maxItems: DOCUMENT_MOVE_MAX })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOCUMENT_MOVE_MAX)
  @IsUUID('all', { each: true })
  document_ids: string[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Folder name to move them into; null for no folder.',
    maxLength: DOCUMENT_FOLDER_NAME_MAX,
  })
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @MaxLength(DOCUMENT_FOLDER_NAME_MAX)
  folder: string | null;
}

export class SetDocumentAccessDto {
  @WhoCanSee(FILE_WHO_CAN_SEE)
  who_can_see: string[] | null;
}

/** What the who-can-see picker offers (`GET /v1/documents/access-options`). */
export class DocumentAccessOptionsDto {
  @ApiProperty({ type: ChannelAccessOptionDto, isArray: true })
  options: ChannelAccessOptionDto[];
  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      "The tiers every list the caller sets keeps (their own and those above), shown fixed; empty for the President, null when the caller ranks outside the tiers and can't set a list",
  })
  always: string[] | null;
  @ApiProperty({
    type: [String],
    description:
      "The tiers a folder's lists keep when the caller saves them with PUT /v1/documents/folders/{id}/access (#6449): their own and those above, and every tier for a caller outside them; empty for the President",
  })
  kept_tiers: string[];
  @ApiProperty({
    type: [String],
    description:
      'The tiers and roles that outrank the caller (#6449): a folder save that takes Can edit or Can manage from one, or moves it down a level, is refused; empty for the President',
  })
  outranking: string[];
}

/**
 * A folder's three lists together (`PUT /v1/documents/folders/{id}/access`,
 * #6449). Every field is sent: a list left out would read as "nobody".
 */
export class SetDocumentFolderAccessDto {
  @ApiProperty({
    type: [String],
    nullable: true,
    maxItems: CHANNEL_ACCESS_LIST_MAX,
    description:
      'Who can see the folder: null when everyone who can open Documents sees it ("Everyone else: Can view"), or the tiers, roles and pledge classes named ("Everyone else: No access"). Anyone given Can edit or Can manage is added to a list, and so are the caller\'s own tier and every tier above it.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsArray()
  @ArrayMaxSize(CHANNEL_ACCESS_LIST_MAX)
  @IsString({ each: true })
  @Matches(CHANNEL_ACCESS_ENTRY_PATTERN, {
    each: true,
    message: ACCESS_ENTRY_MESSAGE,
  })
  who_can_see: string[] | null;

  @LevelList(
    'The tiers and roles that can edit: add files and folders, rename, move and delete what was added in Frapp, and upload new versions. Empty for none.',
  )
  can_edit: string[];

  @LevelList(
    'The tiers and roles that can manage: everything Can edit allows, plus pinning and changing these lists. An entry in both lists is stored as Can manage. Empty for none.',
  )
  can_manage: string[];

  @ApiPropertyOptional({
    description:
      'Also save the lists on the folders inside this one (named under it, "Rush / Flyers") that held the same lists. A folder inside with lists of its own keeps them. Default false.',
  })
  @IsOptional()
  @IsStrictBoolean()
  include_folders_inside?: boolean;
}

/**
 * Files one batch call takes: a folder import (#2242) mints its upload links
 * and files its documents 25 at a time, so the fan-out throttle (10 calls a
 * minute) still lets it move up to 250 files a minute: it mints links ahead
 * in full batches and gathers filings into batches.
 */
const DOCUMENT_BATCH_MAX = 25;

export class RequestDocumentUploadUrlsDto {
  @ApiProperty({
    type: [RequestDocumentUploadUrlDto],
    description: `One to ${DOCUMENT_BATCH_MAX} files, each checked as the single upload-url route checks it`,
    maxItems: DOCUMENT_BATCH_MAX,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOCUMENT_BATCH_MAX)
  // A list inside the list would pass `ValidateNested` and skip the count.
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => RequestDocumentUploadUrlDto)
  files: RequestDocumentUploadUrlDto[];
}

export class DocumentUploadUrlsResponseDto {
  @ApiProperty({
    type: [DocumentUploadUrlResponseDto],
    description: 'One ticket per file, in the order sent',
  })
  tickets: DocumentUploadUrlResponseDto[];
}

export class ConfirmDocumentUploadsDto {
  @ApiProperty({
    type: [ConfirmDocumentUploadDto],
    description: `One to ${DOCUMENT_BATCH_MAX} uploads to file, each as the single confirm route takes it`,
    maxItems: DOCUMENT_BATCH_MAX,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOCUMENT_BATCH_MAX)
  // A list inside the list would pass `ValidateNested` and skip the count.
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ConfirmDocumentUploadDto)
  documents: ConfirmDocumentUploadDto[];
}

export class CreateDocumentFolderDto {
  @ApiProperty({ description: 'Folder name (unique within the chapter)' })
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_FOLDER_NAME_MAX)
  name: string;

  @ApiPropertyOptional({
    description: 'Display position. Defaults to the end of the list.',
    maximum: POSITION_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POSITION_MAX)
  sort_order?: number;

  @WhoCanSee(FOLDER_WHO_CAN_SEE)
  who_can_see?: string[] | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Make the folder inside this one (#6449): it is named under it ("Rush / Flyers") and starts with its lists, so `who_can_see` is not sent with it. For anyone who may add a file there. Not inside a folder from Google Drive.',
  })
  @IsOptional()
  @IsUUID()
  inside_folder_id?: string;
}

export class UpdateDocumentFolderDto {
  @ApiPropertyOptional({
    description:
      'New folder name. Renaming re-files every document in the folder.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_FOLDER_NAME_MAX)
  name?: string;

  @ApiPropertyOptional({
    description: 'New display position',
    maximum: POSITION_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POSITION_MAX)
  sort_order?: number;

  @WhoCanSee(
    `${FOLDER_WHO_CAN_SEE} Left out, it stays as it is; null opens it to everyone.`,
  )
  who_can_see?: string[] | null;
}

export class CreateDocumentTypeDto {
  @ApiProperty({
    description: 'Type name (unique within the chapter, ignoring case)',
    maxLength: DOCUMENT_TYPE_NAME_MAX_LENGTH,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_TYPE_NAME_MAX_LENGTH)
  name: string;

  @ApiPropertyOptional({
    description: 'Display position. Defaults to the end of the list.',
    maximum: POSITION_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POSITION_MAX)
  sort_order?: number;
}

export class UpdateDocumentTypeDto {
  @ApiPropertyOptional({
    description:
      'New type name. Renaming renames the type on every document of that type.',
    maxLength: DOCUMENT_TYPE_NAME_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_TYPE_NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    description: 'New display position',
    maximum: POSITION_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(POSITION_MAX)
  sort_order?: number;
}

/** A document type as the type routes return it (#3642). */
export class DocumentTypeDto {
  @ApiProperty() id: string;
  @ApiProperty() chapter_id: string;
  @ApiProperty() name: string;
  @ApiProperty() sort_order: number;
  @ApiProperty() created_at: string;
}

/** `GET /documents/any` (#7112): whether the caller sees any file. */
export class DocumentsAnyDto {
  @ApiProperty({
    description:
      'True when the caller sees at least one file, as `GET /v1/documents` with no folder, search or minutes would list',
  })
  any: boolean;
}

/** The caller's own starred folders and documents (#3934). */
export class DocumentStarsDto {
  @ApiProperty({
    type: [String],
    description: 'Ids of the folders the caller starred, oldest star first',
  })
  folder_ids: string[];

  @ApiProperty({
    type: [String],
    description: 'Ids of the documents the caller starred, oldest star first',
  })
  document_ids: string[];
}

/** What a minutes row shows of its minutes (#5949). */
export class DocumentMinutesDto {
  @ApiProperty() meeting_id: string;
  @ApiProperty({ description: "The meeting's name as the minutes hold it" })
  event_name: string;
  @ApiProperty({ format: 'date-time' }) event_start_time: string;
  @ApiProperty({ enum: MEETING_TYPES }) meeting_type: MeetingType;
  @ApiProperty({ type: String, nullable: true }) other_label: string | null;
  @ApiProperty() decision_count: number;
  @ApiProperty() action_item_count: number;
  @ApiProperty({
    description: "Whether a recording's transcript is kept with the minutes",
  })
  recorded: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "The TL;DR's first line",
  })
  gist: string | null;
  @ApiProperty({
    type: [String],
    description:
      "The TL;DR's first lines, four at most, each with its bullet taken off and cut at 140 characters",
  })
  in_short: string[];
  @ApiProperty({
    type: [String],
    description:
      'What the meeting decided, twelve at most: each decision’s headline, else its words, cut at 140 characters',
  })
  decided: string[];
}

/**
 * A document row as the list and pin routes return it. Declared so the SDK
 * types `pinned_at` (#3934) rather than leaving the body untyped.
 */
export class ChapterDocumentDto {
  @ApiProperty() id: string;
  @ApiProperty() chapter_id: string;
  @ApiProperty() title: string;
  @ApiProperty({ type: String, nullable: true }) description: string | null;
  @ApiProperty({ type: String, nullable: true }) folder: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The stored file's path. Null only on a row that files a meeting's minutes (`meeting_id`), which the list returns only when asked with `minutes=true`.",
  })
  storage_path: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Who uploaded the file. Null only on a row that files a meeting's minutes.",
  })
  uploaded_by: string | null;
  @ApiProperty() created_at: string;
  @ApiProperty({ type: String, nullable: true }) content_type: string | null;
  @ApiProperty({ type: Number, nullable: true }) byte_size: number | null;
  @ApiProperty({ type: String, nullable: true }) document_type: string | null;
  @ApiProperty({ type: String, nullable: true }) effective_date: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'When an officer pinned it for the whole chapter, or null',
  })
  pinned_at: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The Google Drive file this is a copy of, or null for an upload. Drive owns a copy: it cannot be deleted in Frapp (#5157)',
  })
  drive_file_id: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "The Drive file's modified time when it was last copied",
  })
  drive_modified_at: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "The file's page in Google Drive",
  })
  drive_url: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Set on a Drive copy that Drive moved into a folder more people may see (#5220): that folder's id. The copy stays in its folder until someone who manages documents opens it up (`POST /v1/google-drive/copies/:id/open-up`).",
  })
  drive_held_folder_id: string | null;
  @ApiProperty({
    enum: ['active', 'no_access'],
    nullable: true,
    description:
      "Set on a Google Drive file added by its link (#5434), which Frapp keeps matching Drive: `active`, or `no_access` once Google answers that Frapp can't see it any more (the copy stays as it was). Null on an upload or a folder copy.",
  })
  drive_link_status: 'active' | 'no_access' | null;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description:
      'When a linked document last matched its Google Drive file. Null unless `drive_link_status` is set.',
  })
  drive_synced_at: string | null;
  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      "Who can see it (#3642): null for the same as its folder, else its own list, which narrows the folder's",
  })
  who_can_see: string[] | null;
  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      "Readers it adds past its folder's list and its own (#7890); null for none. On a meeting's minutes, the meeting's invite still applies.",
  })
  also_seen_by: string[] | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Set on the row that files a meeting's posted minutes (#5949): the minutes' id, which the row opens instead of a file. Seen only by members the meeting invites who also pass the row's lists (#7889).",
  })
  meeting_id: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The event this file was uploaded to (#7974), or null. Whoever the event invites opens it in place of its folder's list; the event may since have been deleted.",
  })
  event_id: string | null;
  @ApiPropertyOptional({
    type: () => DocumentMinutesDto,
    nullable: true,
    description:
      'On the list and a single read: what a minutes row shows of its minutes. Null on a file.',
  })
  minutes?: DocumentMinutesDto | null;
}

/** One document as `GET /v1/documents/{id}` returns it: its row and its links. */
export class OpenedDocumentDto extends ChapterDocumentDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Signed link that shows the file in place; null on a row that files minutes',
  })
  downloadUrl: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Signed link that saves the file; null on a row that files minutes',
  })
  forcedDownloadUrl: string | null;
}

/** What a viewer draws for a Word, Excel or PowerPoint file (#3889). */
export class DocumentPreviewDto {
  @ApiProperty({
    enum: ['ready', 'converting', 'none', 'failed'],
    description:
      '`ready`: the PDF copy is at `url`. `converting`: ask again in a second. `none`: the file has no preview. `failed`: it went wrong, and asking again starts over.',
  })
  state: 'ready' | 'converting' | 'none' | 'failed';
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Signed link to the PDF copy; null unless `ready`',
  })
  url: string | null;
}

/** A folder as the folder list and pin routes return it (#3934). */
export class DocumentFolderDto {
  @ApiProperty() id: string;
  @ApiProperty() chapter_id: string;
  @ApiProperty() name: string;
  @ApiProperty() sort_order: number;
  @ApiProperty() created_at: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'When an officer pinned it for the whole chapter, or null',
  })
  pinned_at: string | null;
  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'Who can see the folder and the files that follow it (#3642): null for everyone who can open Documents',
  })
  who_can_see: string[] | null;
  @ApiProperty({
    type: [String],
    description:
      'The tiers and roles that can edit in the folder (#6449): add, rename, move and delete files, and upload new versions',
  })
  can_edit: string[];
  @ApiProperty({
    type: [String],
    description:
      'The tiers and roles that can manage the folder (#6449): also pin, and change its lists',
  })
  can_manage: string[];
  @ApiProperty({
    enum: FOLDER_LEVELS,
    description:
      "The caller's own level in the folder (#6449): `manage` for chapter_docs:manage and the President wherever they see",
  })
  my_level: FolderLevel;
  @ApiProperty({
    description:
      'Whether the caller may add a file here: Can edit, or chapter_docs:upload, which adds wherever its holder sees',
  })
  my_can_add: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The Google Drive folder it mirrors, or null (#5220). Its name follows Drive, so it is renamed and deleted there, not here.',
  })
  drive_folder_id: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "Set on a folder the minutes flow files into (#5949): `root` for the chapter's Minutes folder, or a repeating meeting's series for that series' folder.",
  })
  minutes_series_key: string | null;
}

/** A folder as Resources opens with it: what it holds, in place of its files. */
export class CountedDocumentFolderDto extends DocumentFolderDto {
  @ApiProperty({
    description:
      'How many files directly in it the caller sees, the rows that file minutes among them',
  })
  files: number;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description: 'When one of those files last changed; null when it has none',
  })
  changed_at: string | null;
}

/** What Resources opens with (`GET /v1/documents/summary`, #7680). */
export class DocumentsSummaryDto {
  @ApiProperty({ type: () => CountedDocumentFolderDto, isArray: true })
  folders: CountedDocumentFolderDto[];
  @ApiProperty({
    type: () => ChapterDocumentDto,
    isArray: true,
    description:
      "Not every file: those in no folder, pinned, starred by the caller, that file a meeting's minutes, or that have a who-can-see list of their own, and the last few to change under each folder of the first level. `GET /v1/documents?folder=` has all of a folder's.",
  })
  documents: ChapterDocumentDto[];
  @ApiProperty({
    description:
      "Whether who opens the connected Google Drive folder's files in Drive follows who sees their folders here (#6598). While it does, one of those files can't have a who-can-see list of its own.",
  })
  drive_follows: boolean;
  @ApiProperty({
    description:
      'Whether the caller has to link a Google account before those files open for them in Google Drive',
  })
  link_google: boolean;
}

/** What `PUT /v1/documents/folders/{id}/access` answers (#6449). */
export class DocumentFolderAccessSavedDto {
  @ApiProperty({ type: () => DocumentFolderDto })
  folder: DocumentFolderDto;
  @ApiProperty({
    description:
      'Folders inside it that held the same lists and took the new ones (0 unless include_folders_inside was sent)',
  })
  folders_inside_changed: number;
  @ApiProperty({
    description:
      'Folders inside it that had lists of their own and kept them (0 unless include_folders_inside was sent)',
  })
  folders_inside_kept: number;
}

export class DocumentConfirmResultDto {
  @ApiProperty({ description: 'The storage path this result is for' })
  storage_path: string;

  @ApiPropertyOptional({
    type: ChapterDocumentDto,
    description: 'The filed document, when it was filed',
  })
  document?: ChapterDocumentDto;

  @ApiPropertyOptional({
    description: 'Why it was not filed, when it was not',
  })
  error?: string;
}

export class DocumentConfirmResultsDto {
  @ApiProperty({
    type: [DocumentConfirmResultDto],
    description: 'One result per upload, in the order sent',
  })
  results: DocumentConfirmResultDto[];
}

/**
 * `POST /v1/documents/{id}/send` (#8187): send a file to a channel or DM as
 * the member's own message, its link followed by their note. Sending never
 * changes who may open the file.
 */
export class SendDocumentDto extends ChatCardNoteDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel or DM to send the file to.',
  })
  @IsUUID()
  channel_id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Client-generated idempotency key, as on a send: a retry with the same key in the same channel answers the message already sent.',
  })
  @IsUUID()
  client_message_id: string;
}

/**
 * What `POST /v1/documents/{id}/send` answers (#8187): the new message as a
 * read would serve it, and whether a retry answered it.
 */
export class SendDocumentResultDto extends ChatMessageDto {
  @ApiProperty({
    type: Boolean,
    description:
      'True when a retry on the same `client_message_id` answered the message already sent, rather than sending another.',
  })
  deduplicated: boolean;
}

/** `GET /v1/documents/{id}/channel-reach`'s query (#8187). */
export class DocumentChannelReachQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The channel or DM the file would be sent to.',
  })
  @IsUUID()
  channel_id: string;
}

/**
 * Who in a channel could open a file sent there (#8187), so the composer can
 * say before Send that some can't. Sending changes no one's access.
 */
export class DocumentChannelReachDto {
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Everyone who reads the channel, the caller included.',
  })
  members: number;

  @ApiProperty({
    type: Number,
    minimum: 0,
    description:
      'How many of them can’t open the file: its own or its folder’s who can see leaves them out, or they can’t open Documents at all.',
  })
  cant_open: number;
}
