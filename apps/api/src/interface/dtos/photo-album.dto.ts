import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNumber,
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
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { MAX_PHOTO_EDGE } from '../../application/services/photo-metadata';
import {
  ALBUM_ADD_MAX,
  ALBUM_PAGE_MAX,
  ALBUM_TITLE_MAX_LENGTH,
} from '@repo/validation';

// ── Reads ────────────────────────────────────────────────────────────────

/** One photo's image as a reader draws it. */
export class AlbumPhotoImageDto {
  @ApiProperty({
    description:
      'Short-lived signed URL for the full photo. It forces a download when opened directly; draw it in an image element.',
  })
  url: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Short-lived signed URL for a smaller copy, for grids. Null when the photo has none; draw `url` then.',
  })
  preview_url: string | null;

  @ApiProperty({ type: Number, nullable: true })
  width: number | null;

  @ApiProperty({ type: Number, nullable: true })
  height: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'A ThumbHash (base64) to draw while the photo loads.',
  })
  thumbhash: string | null;
}

/** The locked channel whose readers are an album's readers. */
export class AlbumLimitDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;
}

/**
 * The point of a cover to hold in view when it is cropped, in percent from
 * its left and top, as CSS `object-position` takes it.
 */
export class CoverFocusDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  x: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  y: number;
}

/** An album on the Photos page (`GET /v1/albums`). */
export class PhotoAlbumSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({
    description:
      "Photos the caller sees in it, on every page of it. One from a channel they can't read, or by someone they blocked, is not counted.",
  })
  photo_count: number;

  @ApiProperty({
    type: AlbumPhotoImageDto,
    nullable: true,
    description:
      'The cover: the photo chosen as cover while it shows, else the first one added. Null for an album with nothing to show.',
  })
  cover: AlbumPhotoImageDto | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The photo `cover` shows, so a client can key its cached image by it: the cover changes when this does.',
  })
  cover_photo_id: string | null;

  @ApiProperty({
    type: CoverFocusDto,
    nullable: true,
    description:
      'The point of the cover to hold in view when it is cropped. Null is the middle.',
  })
  cover_focus: CoverFocusDto | null;

  @ApiProperty({
    description:
      "Whether the cover is also the album's first photo, as the album reads: a client then draws the photos around it.",
  })
  cover_first: boolean;

  @ApiProperty({
    type: AlbumLimitDto,
    nullable: true,
    description:
      'The locked channel whose readers are the only ones who see this album: one a channel keeps, or one made from its photos. Null when the whole chapter sees it.',
  })
  limited_to: AlbumLimitDto | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  created_by: string | null;

  @ApiProperty({
    description:
      'Whether the caller may rename it, change its cover, remove its photos and delete it: its creator, or a holder of `albums:manage`.',
  })
  can_edit: boolean;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({ format: 'date-time' })
  updated_at: string;
}

/** One photo in an album. */
export class AlbumPhotoDto extends AlbumPhotoImageDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: ['upload', 'chat'],
    description:
      '`upload`: uploaded into the album. `chat`: pulled from a channel; it leaves the album when its message is deleted.',
  })
  source: 'upload' | 'chat';

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Who added it to the album.',
  })
  added_by: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'For a `chat` photo, the channel it was posted in.',
  })
  channel_id: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'For a `chat` photo, the message it was posted with.',
  })
  message_id: string | null;

  @ApiProperty({ format: 'date-time', description: 'When it was added.' })
  created_at: string;
}

/** Who added the photos the caller sees in an album. */
export class AlbumContributorsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Up to six who added the most, most first.',
  })
  user_ids: string[];

  @ApiProperty({ description: 'How many people added photos in all.' })
  count: number;
}

/** One album with a page of its photos (`GET /v1/albums/:id`). */
export class PhotoAlbumDto extends PhotoAlbumSummaryDto {
  @ApiProperty({
    description: 'Whether a photo was chosen as cover, rather than the first.',
  })
  cover_chosen: boolean;

  @ApiProperty({
    description:
      "Whether the caller's next photos decide who sees the album: it is theirs and empty. If any of those photos is from a locked channel, only that channel's readers will see the album from then on.",
  })
  can_limit: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When its earliest photo was posted in chat, or uploaded. Null for an album with nothing to show.',
  })
  first_posted_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When its latest photo was posted in chat, or uploaded.',
  })
  last_posted_at: string | null;

  @ApiProperty({ type: AlbumContributorsDto })
  contributors: AlbumContributorsDto;

  @ApiProperty({
    type: AlbumPhotoDto,
    isArray: true,
    description:
      'A page of its photos: newest first in an album a channel keeps, else in the order they were added.',
  })
  photos: AlbumPhotoDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A cursor: pass it as `after` for the next page; null when this is the last.',
  })
  next_after: string | null;
}

/** Which page of an album's photos to read. */
export class AlbumPageQueryDto {
  @ApiPropertyOptional({
    description: 'The previous page’s `next_after`, for the page after it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  after?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: ALBUM_PAGE_MAX,
    default: ALBUM_PAGE_MAX,
    description: 'How many photos.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ALBUM_PAGE_MAX)
  limit?: number;
}

/** A channel the caller reads, for "Add from a channel". */
export class AlbumSourceChannelDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description:
      'Whether only part of the chapter reads it. Its photos show only to those people, whatever album they are in.',
  })
  locked: boolean;
}

/** The album a channel keeps, named for its settings row. */
export class ChannelAlbumRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  title: string;
}

/**
 * A channel's "Keep a photo album" switch (#6438): whether it can be on,
 * whether it is, and the album. The album's readers are exactly the
 * channel's readers (#6439 A).
 */
export class ChannelAlbumDto {
  @ApiProperty({ format: 'uuid' })
  channel_id: string;

  @ApiProperty({
    description:
      "Whether the whole chapter can read the channel. When it can't, the album shows only to the channel's readers.",
  })
  open: boolean;

  @ApiProperty({
    description:
      'Whether the channel can keep an album: any channel but a DM, a group DM or the audit log.',
  })
  can_keep: boolean;

  @ApiProperty({
    description:
      'On: every photo posted in the channel joins `album` as it is posted.',
  })
  following: boolean;

  @ApiProperty({
    type: ChannelAlbumRefDto,
    nullable: true,
    description:
      'The album made for this channel, kept while the switch is off; null when it never had one or it was deleted.',
  })
  album: ChannelAlbumRefDto | null;
}

/** One photo posted in a channel. */
export class ChannelPhotoDto extends AlbumPhotoImageDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The attachment, to send as `chat_attachment_ids`.',
  })
  attachment_id: string;

  @ApiProperty({ format: 'uuid' })
  message_id: string;

  @ApiProperty({ format: 'date-time', description: 'When it was posted.' })
  created_at: string;
}

/** A page of a channel's photos, newest first. */
export class ChannelPhotosPageDto {
  @ApiProperty({ type: ChannelPhotoDto, isArray: true })
  photos: ChannelPhotoDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A cursor: pass it as `before` for the next page; null when this is the last.',
  })
  next_before: string | null;
}

export class ChannelPhotosQueryDto {
  @ApiPropertyOptional({
    description: 'The previous page’s `next_before`, for the page after it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  before?: string;
}

// ── Writes ───────────────────────────────────────────────────────────────

export class CreatePhotoAlbumDto {
  @ApiProperty({ maxLength: ALBUM_TITLE_MAX_LENGTH })
  @IsString()
  @Matches(/\S/, { message: 'title must not be blank' })
  @MaxLength(ALBUM_TITLE_MAX_LENGTH)
  title: string;
}

export class UpdatePhotoAlbumDto {
  @ApiPropertyOptional({ maxLength: ALBUM_TITLE_MAX_LENGTH })
  // Only an absent key is "no change": `null` is not a title, so it must fail
  // `@IsString` rather than slip past `@IsOptional` to the service.
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(/\S/, { message: 'title must not be blank' })
  @MaxLength(ALBUM_TITLE_MAX_LENGTH)
  title?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'A photo in the album to show as its cover, or null to go back to the first photo. Either way `cover_focus` starts over.',
  })
  // `null` is a value here (back to the first photo); only an absent key is
  // "no change".
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID()
  cover_photo_id?: string | null;

  @ApiPropertyOptional({
    type: CoverFocusDto,
    nullable: true,
    description:
      'Sent with its `cover_photo_id`: the point of the photo to hold in view. Null, or left out, is the middle.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => CoverFocusDto)
  cover_focus?: CoverFocusDto | null;
}

export class SetChannelAlbumDto {
  @ApiProperty({
    description:
      "On: link the channel's album (made the first time, named after the channel), add the channel's photos once, and add every photo posted from now on. Off: stop adding; the album and its photos stay.",
  })
  @IsStrictBoolean()
  following: boolean;
}

export class AlbumUploadFileDto {
  @ApiProperty({ description: 'Original filename' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  filename: string;

  @ApiProperty({ description: 'MIME type: a JPEG, PNG, GIF or WebP image' })
  @IsString()
  @MaxLength(255)
  content_type: string;

  @ApiPropertyOptional({
    description:
      'File size in bytes, if known. Refused against the upload size ceiling when present.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  size_bytes?: number;

  @ApiPropertyOptional({
    description:
      'Also mint an upload URL for a smaller JPEG copy, drawn in grids. The client makes the copy.',
  })
  @IsOptional()
  @IsStrictBoolean()
  with_preview?: boolean;
}

export class RequestAlbumUploadUrlsDto {
  @ApiProperty({ type: [AlbumUploadFileDto], maxItems: ALBUM_ADD_MAX })
  @IsArray()
  @ArrayMaxSize(ALBUM_ADD_MAX)
  @ValidateNested({ each: true })
  @Type(() => AlbumUploadFileDto)
  files: AlbumUploadFileDto[];
}

export class AlbumUploadTicketDto {
  @ApiProperty({ description: 'Short-lived signed URL; PUT the photo to it.' })
  upload_url: string;

  @ApiProperty({ description: 'Send back as `storage_path` when adding.' })
  storage_path: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Signed URL for the smaller JPEG copy, when asked for and minted.',
  })
  preview_upload_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Send back as `preview_storage_path` once the copy is uploaded.',
  })
  preview_storage_path: string | null;
}

export class AlbumUploadTicketsDto {
  @ApiProperty({
    type: AlbumUploadTicketDto,
    isArray: true,
    description: 'One per file, in the order asked.',
  })
  tickets: AlbumUploadTicketDto[];
}

export class AlbumUploadedPhotoDto {
  @ApiProperty({ description: 'The `storage_path` its ticket gave.' })
  @IsString()
  @MaxLength(1024)
  storage_path: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The `preview_storage_path` its ticket gave, once the copy is uploaded. Any other path is ignored.',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1024)
  preview_storage_path?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_PHOTO_EDGE)
  width?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_PHOTO_EDGE)
  height?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'A ThumbHash of the photo, base64. A malformed one is dropped.',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(64)
  thumbhash?: string | null;
}

export class AddAlbumPhotosDto {
  @ApiPropertyOptional({
    type: [AlbumUploadedPhotoDto],
    description:
      'Photos uploaded through `POST /v1/albums/upload-urls`. One already in the album is skipped.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALBUM_ADD_MAX)
  @ValidateNested({ each: true })
  @Type(() => AlbumUploadedPhotoDto)
  uploads?: AlbumUploadedPhotoDto[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Photos posted in a channel the caller can read (`GET /v1/albums/channels/:channelId/photos`). One already in the album is skipped.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALBUM_ADD_MAX)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  chat_attachment_ids?: string[];

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The locked channel whose readers the caller was told are the only ones who see the album once these photos are in it, or null when they were told of none. If that isn't who would see it, nothing is added and the answer is 409. Left out, nothing is checked.",
  })
  @IsOptional()
  @IsUUID()
  limited_to_channel_id?: string | null;
}
