import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { BlockedPersonView } from '../../application/services/person-block.service';

export class CreateBlockDto {
  @ApiProperty({ format: 'uuid', description: 'Whom to block.' })
  @IsUUID()
  user_id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'A conversation between chapters that the caller is in, and that the other person is in or wrote in.',
  })
  @IsUUID()
  channel_id: string;
}

export class BlockedPersonDto implements BlockedPersonView {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Their chapter when they were blocked; null once it is gone.',
  })
  chapter_name: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

/** `GET /v1/blocks`. */
export class BlockListDto {
  @ApiProperty({
    type: [BlockedPersonDto],
    description:
      'Everyone the caller blocked, in any chapter, newest first. In a conversation between chapters a client masks these people, and holds what it can’t mask while this read fails.',
  })
  people: BlockedPersonDto[];
}
