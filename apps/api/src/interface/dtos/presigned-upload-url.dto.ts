import { IsInt, IsString, MaxLength, Min, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  UPLOAD_CONTENT_TYPE_MAX_LENGTH,
  UPLOAD_FILENAME_MAX_LENGTH,
} from '#domain/constants/field-limits';

/**
 * Shared request for every upload-URL route. `@nestjs/swagger` flattens an
 * `extends` into each subclass's own schema (no `$ref`, no `allOf`, because
 * `apps/api/nest-cli.json` enables no swagger plugin). A subclass redeclares a
 * property only to give it its own description; putting a `class-validator`
 * decorator on a redeclared property replaces the base's validators on it
 * rather than adding to them.
 */
export class RequestPresignedUploadUrlDto {
  @ApiProperty({ description: 'Original filename' })
  @IsString()
  @MaxLength(UPLOAD_FILENAME_MAX_LENGTH)
  filename: string;

  @ApiProperty({ description: 'MIME content type (e.g. application/pdf)' })
  @IsString()
  @MaxLength(UPLOAD_CONTENT_TYPE_MAX_LENGTH)
  content_type: string;

  @ApiPropertyOptional({
    description:
      'File size in bytes, if known. Rejected server-side against the upload size ceiling when present.',
  })
  // Omitted is "size unknown"; `null` is not a size. `@IsOptional` would
  // let it through to the ceiling check, which then called it too large (#2913).
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  size_bytes?: number;
}
