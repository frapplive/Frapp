import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';
import {
  AWAY_SUMMARY_MAX_DAYS,
  AWAY_SUMMARY_POINT_KINDS,
  AWAY_SUMMARY_STATUSES,
  AWAY_SUMMARY_UNAVAILABLE_REASONS,
} from '@repo/validation';

export class AwaySummaryRequestDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: `When the member was last in Frapp. Nothing older is read, and nothing older than ${AWAY_SUMMARY_MAX_DAYS} days.`,
  })
  @IsISO8601({ strict: true })
  since: string;
}

export class AwaySummaryPointDto {
  @ApiProperty({
    description: `What the line is. One of ${AWAY_SUMMARY_POINT_KINDS.join(', ')} today; a client shows a kind it does not know as a topic.`,
    example: 'decision',
  })
  kind: string;

  @ApiProperty({ description: 'One sentence, plain text.' })
  text: string;

  @ApiProperty({ format: 'uuid', description: 'The channel it was said in.' })
  channel_id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The message the line rests on, which it opens. The server found the words it was drawn from in that message.',
  })
  message_id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Set when that message is a thread reply: the thread to open.',
  })
  thread_root_id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who wrote the message.',
  })
  author_name: string | null;
}

export class AwaySummaryDto {
  @ApiProperty({
    description: `How the request ended: ${AWAY_SUMMARY_STATUSES.join(', ')}. \`summarized\` carries points; every other status carries none, and a client then shows each channel's last message.`,
    example: 'summarized',
  })
  status: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: `Why nothing was attempted, when \`status\` is \`unavailable\`: ${AWAY_SUMMARY_UNAVAILABLE_REASONS.join(', ')}.`,
  })
  reason: string | null;

  @ApiProperty({
    type: [AwaySummaryPointDto],
    description: "The lines, the reader's own first.",
  })
  points: AwaySummaryPointDto[];

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "This summary's id, for `POST /v1/ai/reports` (subject `chat_summary`). Set only when `status` is `summarized`. Nothing is stored under it unless the member reports the summary.",
  })
  summary_id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The exchange, sealed by the server and opaque to clients, to hand back unchanged with a report. Null when the server cannot keep reported text.',
  })
  report_receipt: string | null;
}
