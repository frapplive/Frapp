import { ApiProperty } from '@nestjs/swagger';
import { ROWS_PER_POST } from '@repo/observability';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsISO8601, IsUUID } from 'class-validator';

export class SendRowsDto {
  @ApiProperty({
    description:
      'The signed-in account that recorded the rows, as Supabase Auth names it. Anyone else’s are refused, and the device keeps them.',
  })
  @IsUUID()
  account: string;

  @ApiProperty({
    description:
      'The device’s clock as it sends them, so a wrong clock can’t misdate a row.',
  })
  @IsISO8601()
  sent_at: string;

  @ApiProperty({
    description:
      'What the app recorded (`ClientRow` in `@repo/observability`). A row the API can’t read is dropped, not refused.',
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    maxItems: ROWS_PER_POST,
  })
  @IsArray()
  @ArrayMaxSize(ROWS_PER_POST)
  // Without it the pipe's implicit conversion turns every row into `[]`.
  @Type(() => Object)
  rows: unknown[];
}
