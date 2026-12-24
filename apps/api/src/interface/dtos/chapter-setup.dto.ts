import { ApiProperty } from '@nestjs/swagger';
import { SETUP_LINE_KEYS, type SetupLineKey } from '@repo/validation';

export class ChapterSetupLineDto {
  @ApiProperty({ enum: [...SETUP_LINE_KEYS], enumName: 'SetupLineKey' })
  key: SetupLineKey;

  @ApiProperty()
  done: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      '`members` and `council-officers`: how many are in it. `roles`: how many hold an office. `council-chapters`: how many chapters joined. `council-school`: how many addresses it shares with. Null on the other lines.',
  })
  count: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      '`members`, `council-officers` and `council-chapters`: invites still waiting. Null on the other lines.',
  })
  waiting: number | null;

  @ApiProperty({
    description: '`roles`: the caller is the only one who holds an office.',
  })
  only_you: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'What finished the line: the event, the document, the season, or the one school address.',
  })
  name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '`event`: when the named event starts, as an instant, or as a plain `YYYY-MM-DD` for one with no time.',
  })
  starts_at: string | null;
}

export class ChapterSetupDto {
  @ApiProperty({
    type: [ChapterSetupLineDto],
    description:
      'Only the lines the caller can do, while their module is on; empty for a member who can do none.',
  })
  lines: ChapterSetupLineDto[];
}
