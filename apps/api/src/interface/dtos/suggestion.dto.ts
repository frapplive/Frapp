import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  REPORT_DETAILS_MAX_LENGTH,
  SUGGESTION_COMMENT_MAX,
  SUGGESTION_DETAILS_MAX,
  SUGGESTION_SEARCH_MAX,
  SUGGESTION_STATES,
  SUGGESTION_TITLE_MAX,
  SUGGESTION_VIEWS,
  type Suggestion,
  type SuggestionCard,
  type SuggestionComment,
  type SuggestionPerson,
  type SuggestionState,
  type SuggestionView,
} from '@repo/validation';
import {
  CHAT_REPORT_REASONS,
  type ChatReportReason,
} from '#domain/entities/chat-moderation.entity';
import type { SuggestionPage } from '../../application/services/suggestion.service';

export class ListSuggestionsQueryDto {
  @ApiPropertyOptional({
    enum: SUGGESTION_VIEWS,
    enumName: 'SuggestionView',
    description:
      "Without it, the view the board opens on: `unanswered` for Frapp's team, `top` for anyone else, for whom `unanswered` is empty. Ignored with `q`, which looks through all of them.",
  })
  @IsOptional()
  @IsIn(SUGGESTION_VIEWS)
  view?: SuggestionView;

  @ApiPropertyOptional({ maxLength: SUGGESTION_SEARCH_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(SUGGESTION_SEARCH_MAX)
  q?: string;

  @ApiPropertyOptional({
    minimum: 0,
    default: 0,
    description: 'The last page’s `next_offset`.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  offset?: number;
}

export class SuggestionMatchesQueryDto {
  @ApiProperty({
    maxLength: SUGGESTION_TITLE_MAX,
    description: 'What has been typed so far.',
  })
  @IsString()
  @MaxLength(SUGGESTION_TITLE_MAX)
  text: string;
}

/** `POST /v1/suggestions` and `PATCH /v1/suggestions/{id}` (#8869). */
export class WriteSuggestionDto {
  @ApiProperty({
    maxLength: SUGGESTION_TITLE_MAX,
    example: 'Pin messages in a channel',
  })
  @IsString()
  @MaxLength(SUGGESTION_TITLE_MAX)
  title: string;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: SUGGESTION_DETAILS_MAX,
  })
  @ValidateIf((dto: WriteSuggestionDto) => dto.details !== null)
  @IsString()
  @MaxLength(SUGGESTION_DETAILS_MAX)
  details: string | null;
}

/** A comment, or Frapp's answer. */
export class WriteSuggestionCommentDto {
  @ApiProperty({ minLength: 1, maxLength: SUGGESTION_COMMENT_MAX })
  @IsString()
  @Matches(/\S/, { message: 'body must not be blank' })
  @MaxLength(SUGGESTION_COMMENT_MAX)
  body: string;
}

export class BlockSuggestionPersonDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The comment’s writer; without it, the suggestion’s.',
  })
  @IsOptional()
  @IsUUID()
  comment_id?: string;
}

export class ReportSuggestionDto extends BlockSuggestionPersonDto {
  @ApiProperty({ enum: CHAT_REPORT_REASONS })
  @IsIn(CHAT_REPORT_REASONS)
  reason: ChatReportReason;

  @ApiPropertyOptional({ maxLength: REPORT_DETAILS_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(REPORT_DETAILS_MAX_LENGTH)
  details?: string;
}

export class SetSuggestionStateDto {
  @ApiProperty({ enum: SUGGESTION_STATES, enumName: 'SuggestionState' })
  @IsIn(SUGGESTION_STATES)
  state: SuggestionState;
}

export class MergeSuggestionDto {
  @ApiProperty({ format: 'uuid', description: 'The one that stays.' })
  @IsUUID()
  into_id: string;
}

export class SuggestionPersonDto implements SuggestionPerson {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  avatar_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "Null for anyone but Frapp's team.",
  })
  chapter_name: string | null;
}

export class SuggestionCardDto implements SuggestionCard {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ enum: SUGGESTION_STATES, enumName: 'SuggestionState' })
  state: SuggestionState;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty()
  mine: boolean;

  @ApiProperty({
    type: SuggestionPersonDto,
    nullable: true,
    description:
      "Who suggested it, for their own chapter and Frapp's team; null for anyone else, with nothing else said about them.",
  })
  author: SuggestionPersonDto | null;

  @ApiProperty()
  upvotes: number;

  @ApiProperty()
  upvoted: boolean;

  @ApiProperty({
    description: "How many upvotes are the caller's own chapter's.",
  })
  own_chapter_upvotes: number;

  @ApiProperty({
    type: [SuggestionPersonDto],
    description: 'Up to three of those, the caller first.',
  })
  own_chapter_upvoters: SuggestionPersonDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "How many chapters upvoted it; null but for Frapp's team.",
  })
  upvote_chapters: number | null;

  @ApiProperty()
  comments: number;

  @ApiProperty({ description: 'Whether Frapp has answered.' })
  answered: boolean;
}

export class SuggestionPageDto implements SuggestionPage {
  @ApiProperty({ description: "Whether the caller is on Frapp's team." })
  team: boolean;

  @ApiProperty({
    enum: SUGGESTION_VIEWS,
    enumName: 'SuggestionView',
    description: 'The view these are.',
  })
  view: SuggestionView;

  @ApiProperty({ type: [SuggestionCardDto] })
  items: SuggestionCardDto[];

  @ApiProperty({ description: 'How many this view, or this search, holds.' })
  matching: number;

  @ApiProperty({ description: 'How many there are in all.' })
  total: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "How many wait on an answer; null but for Frapp's team.",
  })
  unanswered: number | null;

  @ApiProperty({ type: Number, nullable: true })
  next_offset: number | null;
}

export class SuggestionCommentDto implements SuggestionComment {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  body: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty()
  mine: boolean;

  @ApiProperty({ description: "Frapp's answer." })
  from_team: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "Tells unnamed people in one thread apart: 0 is who suggested it. Null on Frapp's answer.",
  })
  person: number | null;

  @ApiProperty({ type: SuggestionPersonDto, nullable: true })
  author: SuggestionPersonDto | null;
}

export class SuggestionChapterDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  upvotes: number;
}

export class SuggestionDto extends SuggestionCardDto implements Suggestion {
  @ApiProperty({ type: String, nullable: true })
  details: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  edited_at: string | null;

  @ApiProperty({ type: [SuggestionCommentDto] })
  thread: SuggestionCommentDto[];

  @ApiProperty({
    type: [SuggestionChapterDto],
    nullable: true,
    description:
      "Upvotes from each chapter, most first; null but for Frapp's team.",
  })
  chapters: SuggestionChapterDto[] | null;
}

export class SuggestionBlockDto {
  @ApiProperty({
    format: 'uuid',
    description: "The block's own id. Who it is stays unsaid.",
  })
  id: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}
