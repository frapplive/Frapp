import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_UPLOAD_BYTES } from '@repo/validation';

/** What the uploader's device says about the file (#6313). */
export class MinutesFileUploadDto {
  @ApiProperty({
    maxLength: 255,
    description:
      'The file’s own name. Its extension must be one Documents takes.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  filename: string;

  @ApiProperty({
    maxLength: 200,
    description: 'The file’s type, one Documents takes.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  content_type: string;

  @ApiProperty({
    maximum: MAX_UPLOAD_BYTES,
    description: 'The file’s size in bytes.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_BYTES)
  size_bytes: number;
}

export class ConfirmMinutesFileDto extends MinutesFileUploadDto {
  @ApiProperty({
    maxLength: 400,
    description: 'The `storage_path` the upload URL came with.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(400)
  storage_path: string;
}

export class MinutesFileUploadUrlDto {
  @ApiProperty({
    description: 'PUT the file’s bytes here, with its content type.',
  })
  upload_url: string;
  @ApiProperty({ description: 'Send it back once the upload finishes.' })
  storage_path: string;
}

export class MinutesFileDto {
  @ApiProperty() file_name: string;
  @ApiProperty() content_type: string;
  @ApiProperty() size_bytes: number;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Who uploaded it. A deleted account keeps its id, named Deleted User in `uploaded_by_name`.',
  })
  uploaded_by: string | null;
  @ApiProperty() uploaded_by_name: string;
  @ApiProperty({ format: 'date-time' }) uploaded_at: string;
  @ApiProperty({
    description:
      'Serves the file as stored, for an hour. For a viewer that draws it (pdf.js, an image), never for loading it as a page.',
  })
  url: string;
  @ApiProperty({
    description: 'The same file saved under its name, for an hour.',
  })
  download_url: string;
}

export class MinutesFileStateDto {
  @ApiProperty({ type: MinutesFileDto, nullable: true })
  file: MinutesFileDto | null;
  @ApiProperty({
    description:
      'Whether the reader may upload, replace or remove it: whoever may edit the minutes.',
  })
  can_manage: boolean;
  @ApiProperty({
    description:
      'Whether the reader may remove it: whoever may edit the minutes, or the member who uploaded it.',
  })
  can_remove: boolean;
}
