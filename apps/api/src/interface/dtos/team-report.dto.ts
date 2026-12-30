import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  COUNCIL_JOBS,
  SHARED_STOP_LENGTHS,
  TEAM_REPORT_KINDS,
  TEAM_REPORT_STATUSES,
  TEAM_REPORT_VIEWS,
  type CouncilJob,
  type SharedStopLength,
  type TeamReportKind,
  type TeamReportStatus,
  type TeamReportViewName,
} from '@repo/validation';
import { IsIn, IsISO8601, IsOptional } from 'class-validator';
import {
  CHAT_REPORT_REASONS,
  type ChatReportReason,
  type ReportedAttachmentWithUrl,
} from '#domain/entities/chat-moderation.entity';
import type {
  TeamReportPageView,
  TeamReportPersonView,
  TeamReportView,
} from '../../application/services/team-report.service';

export class ListTeamReportsQueryDto {
  @ApiPropertyOptional({ enum: TEAM_REPORT_VIEWS, default: 'open' })
  @IsOptional()
  @IsIn(TEAM_REPORT_VIEWS)
  view?: TeamReportViewName;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'The `next` of the page above, for the one after it.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  before?: string;
}

export class SetTeamReportStopDto {
  @ApiProperty({ enum: SHARED_STOP_LENGTHS })
  @IsIn(SHARED_STOP_LENGTHS)
  for: SharedStopLength;
}

export class TeamReportPersonDto implements TeamReportPersonView {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  chapter_name: string | null;
}

export class TeamReportAttachmentsDto {
  @ApiProperty({ type: 'integer' })
  count: number;

  @ApiProperty({
    type: [String],
    description: 'Their content types, each once.',
  })
  kinds: string[];
}

export class TeamReportWhereDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null once the council is deleted, with `direct`, and for `request` and `declines`.',
  })
  council_name: string | null;

  @ApiProperty({
    enum: COUNCIL_JOBS,
    nullable: true,
    description: 'Null for the council’s announcements.',
  })
  job: CouncilJob | null;

  @ApiProperty({
    description:
      'A conversation between two people, which has no council and no job.',
  })
  direct: boolean;

  @ApiProperty({ description: 'In a group with people of several chapters.' })
  group: boolean;
}

export class TeamReportMessageDto {
  @ApiProperty()
  words: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class TeamReportStopDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null until it is lifted.',
  })
  until: string | null;
}

/** One report, without an email or a user id. */
export class TeamReportDto implements TeamReportView {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    enum: TEAM_REPORT_STATUSES,
    description:
      '`reviewed` was closed with nothing done; `actioned` had its message removed.',
  })
  status: TeamReportStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null while it is open.',
  })
  closed_at: string | null;

  @ApiProperty({ enum: CHAT_REPORT_REASONS })
  reason: ChatReportReason;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the person who reported it added.',
  })
  note: string | null;

  @ApiProperty({
    enum: TEAM_REPORT_KINDS,
    description:
      'Only a `message` can be removed. `conversation` is about the other person in a conversation of two, `request` about one someone was sent, and `declines` about someone who had 5 of their last 10 requests declined or blocked, which nobody reported.',
  })
  kind: TeamReportKind;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The message or request as it read when it was reported. Null for a conversation and for `declines`.',
  })
  words: string | null;

  @ApiProperty({
    type: [TeamReportMessageDto],
    maxItems: 10,
    description:
      'For a conversation, the last that person wrote in it, oldest first, as it read when it was reported.',
  })
  messages: TeamReportMessageDto[];

  @ApiProperty({ type: TeamReportAttachmentsDto })
  attachments: TeamReportAttachmentsDto;

  @ApiProperty({
    description:
      'The message is deleted. True for `request` and `declines`, which have none.',
  })
  message_gone: boolean;

  @ApiProperty({ type: TeamReportWhereDto })
  where: TeamReportWhereDto;

  @ApiProperty({
    type: TeamReportPersonDto,
    nullable: true,
    description: 'Who wrote it; null once their account is deleted.',
  })
  person: TeamReportPersonDto | null;

  @ApiProperty({
    type: TeamReportPersonDto,
    nullable: true,
    description: 'Null for `declines`.',
  })
  reported_by: TeamReportPersonDto | null;

  @ApiProperty({
    type: TeamReportStopDto,
    nullable: true,
    description: 'Set while who wrote it can’t write to other chapters.',
  })
  stop: TeamReportStopDto | null;

  @ApiProperty({ description: 'False when there is no account left to stop.' })
  can_stop: boolean;
}

export class TeamReportFileDto implements ReportedAttachmentWithUrl {
  @ApiProperty()
  filename: string;

  @ApiProperty({ type: String, nullable: true })
  content_type: string | null;

  @ApiProperty({ type: Number, nullable: true })
  byte_size: number | null;

  @ApiProperty({
    description: 'Signed download URL, valid for an hour.',
  })
  download_url: string;
}

/** `GET /v1/team/reports`: 50 a page, newest first. */
export class TeamReportPageDto implements TeamReportPageView {
  @ApiProperty({ type: [TeamReportDto] })
  reports: TeamReportDto[];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Send it as `before` for the next page; null on the last.',
  })
  next: string | null;
}
