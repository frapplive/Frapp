import { IsArray, IsInt, Max, Min } from 'class-validator';
import { POLL_OPTIONS_MAX } from '@repo/validation';
import { ApiProperty } from '@nestjs/swagger';

export class VoteDto {
  @ApiProperty({
    description:
      'Option index(es) to vote for. Single choice: [0]. Multi choice: [0, 1].',
    type: [Number],
    example: [0],
  })
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(POLL_OPTIONS_MAX - 1, { each: true })
  option_indexes: number[];
}
