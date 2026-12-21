import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ASK_ATTACHED_KINDS,
  ASK_ATTACHED_MAX,
  ASK_DICTATION_MAX_LENGTH,
  ASK_DOORS,
  ASK_EFFORTS,
  ASK_HISTORY_ANSWER_MAX_LENGTH,
  ASK_HISTORY_MAX_TURNS,
  ASK_PHOTO_MAX_BYTES,
  ASK_PHOTOS_MAX,
  ASK_PHOTO_PATH_PATTERN,
  ASK_PHOTO_TYPES,
  ASK_PROPOSALS_MAX,
  ASK_QUESTION_MAX_LENGTH,
  type AskAttachedKind,
  type AskDoor,
  type AskEffort,
} from '@repo/validation';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { Trim } from '../decorators/trim.decorator';

export class AskHistoryTurnDto {
  @ApiProperty({
    description: 'What the member typed in that turn.',
    maxLength: ASK_QUESTION_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ASK_QUESTION_MAX_LENGTH)
  question: string;

  @ApiProperty({
    description:
      'What Ask answered, or empty when the turn had no answer to carry (a proposal, nothing found, or an answer that drew on channel messages).',
    maxLength: ASK_HISTORY_ANSWER_MAX_LENGTH,
  })
  @IsString()
  @MaxLength(ASK_HISTORY_ANSWER_MAX_LENGTH)
  answer: string;

  @ApiPropertyOptional({
    description:
      'True when the member tapped one of the opening suggestions instead of typing. A suggestion can name a record another member wrote, so a turn marked this way is never read when working out whether later words ask for something to be done.',
  })
  @IsOptional()
  @IsStrictBoolean()
  suggested?: boolean;

  @ApiPropertyOptional({
    description:
      'How many cards that turn came with. A count only: the server writes the line that stands for them, so a follow-up is read knowing cards are already in front of the member.',
    minimum: 1,
    maximum: ASK_PROPOSALS_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(ASK_PROPOSALS_MAX)
  cards?: number;
}

export class AskFromDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The channel the member had open.',
  })
  @IsOptional()
  @IsUUID()
  channel_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The event the member had open.',
  })
  @IsOptional()
  @IsUUID()
  event_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The task the member had open.',
  })
  @IsOptional()
  @IsUUID()
  task_id?: string;
}

export class AskAttachedDto {
  @ApiProperty({
    enum: ASK_ATTACHED_KINDS,
    description: 'What kind of record: a channel, an event or a task.',
  })
  @IsIn(ASK_ATTACHED_KINDS)
  kind!: AskAttachedKind;

  @ApiProperty({ format: 'uuid', description: 'The record’s id.' })
  @IsUUID()
  id!: string;
}

export class AskRequestDto {
  @ApiProperty({
    description: 'The question, in the member’s own words.',
    example: 'What do the bylaws say about quorum?',
    maxLength: ASK_QUESTION_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ASK_QUESTION_MAX_LENGTH)
  question: string;

  @ApiPropertyOptional({
    description:
      'True when the client showed the "answers are being saved" line before sending. An exchange is kept by the beta diagnostics window only when this is true.',
  })
  @IsOptional()
  @IsStrictBoolean()
  saved_notice_shown?: boolean;

  @ApiPropertyOptional({
    type: [AskHistoryTurnDto],
    maxItems: ASK_HISTORY_MAX_TURNS,
    description:
      'The conversation before this question, oldest first, so a follow-up is understood. The client holds the conversation and sends it; the server does not read a saved chat (`conversation_id`) back as history.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASK_HISTORY_MAX_TURNS)
  // An array is an object to the nested check, and one inside this list
  // would pass with no question or answer on it.
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AskHistoryTurnDto)
  history?: AskHistoryTurnDto[];

  @ApiPropertyOptional({
    description:
      'True when the client can show a proposal card. Then, for a caller who also holds `ai:act` and `members:view`, words that ask for something to be done end the stream with a `proposal` event in place of `done`. Nothing is changed by it: the card is confirmed with `POST /v1/ai/suggestions/{id}/accept`.',
  })
  @IsOptional()
  @IsStrictBoolean()
  actions?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the client draws the cards an answer comes with (`answer.proposals` on `done`). Read only with `actions`, by a server that answers through the tool loop: a turn can then be an answer with cards under it, or cards alone: up to five, or up to `ASK_PROPOSALS_MAX` (ten) with `card_shapes`. Without it a turn comes with at most one card, sent as a `proposal` event in place of the answer.',
  })
  @IsOptional()
  @IsStrictBoolean()
  answer_cards?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the client, with `answer_cards`, draws up to ten cards and the event shapes of #6099 on an event card (`timing`, `start_date`, `end_date`, `is_tentative`, `calendar_only`, `end_guessed`). Without it a turn comes with at most five cards, which is all a build from before it parses, and every event card is timed.',
  })
  @IsOptional()
  @IsStrictBoolean()
  card_shapes?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the client, with `card_shapes`, draws the cards that change an existing event (`agenda_items` and `event_change`, #7997). Without it Ask is not offered them.',
  })
  @IsOptional()
  @IsStrictBoolean()
  card_edits?: boolean;

  @ApiPropertyOptional({
    enum: ASK_DOORS,
    description:
      'Where the member asked from: Ask’s own screen (`ask`, the default), or `@Frapp` typed in a chat composer and answered to the asker alone (`chat_private`). It is counted and changes nothing about the answer. A question from `chat_private` is never kept in the beta diagnostics window, whatever `saved_notice_shown` says, because a channel shows no notice, and it is saved as a thread when `save_history` or `conversation_id` is sent. No door writes to a channel: this route never posts a message.',
  })
  @IsOptional()
  @IsIn(ASK_DOORS)
  door?: AskDoor;

  @ApiPropertyOptional({
    description:
      'Save this turn to the caller’s threads (#7363, #8548): a new thread, named from this question, unless `conversation_id` names one. The stream then carries a `conversation` event with the thread’s id and name just before `done` or `proposal`. Applies to both `ask` and `chat_private`. Left out, nothing is saved, which is every build from before saving.',
  })
  @IsOptional()
  @IsStrictBoolean()
  save_history?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The caller’s thread to add this turn to, from an earlier `conversation` event or `GET /v1/ai/ask/conversations`. Implies `save_history`. A thread that is no longer there (deleted, or past its 90 days) is not an error: the turn starts a new one, and the `conversation` event names it.',
  })
  @IsOptional()
  @IsUUID()
  conversation_id?: string;

  @ApiPropertyOptional({
    type: AskFromDto,
    nullable: true,
    description:
      'What the member had open when they asked, so "this channel" or "this event" means something. Each id is looked up as the caller, and one they cannot open is dropped. Read by the tool loop: a channel’s `@Frapp` sends its channel, the web’s Frapp Intelligence beside a page sends the event, task or channel that page has open, and the phone’s sends the event, task or channel whose ⋯ opened it.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AskFromDto)
  from?: AskFromDto | null;

  @ApiPropertyOptional({
    type: [AskAttachedDto],
    maxItems: ASK_ATTACHED_MAX,
    description:
      'Records attached to the question with the field’s +, the record a screen opened Ask with first. Each is looked up as the caller, as `from` is, and one they cannot open is dropped. A saved turn keeps them, named as the server read them (`attached` on a History turn). A build that sends these sends no `from`.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASK_ATTACHED_MAX)
  @ValidateNested({ each: true })
  @Type(() => AskAttachedDto)
  attached?: AskAttachedDto[];

  @ApiPropertyOptional({
    enum: ASK_EFFORTS,
    description:
      'How hard to work on the question: `default`, or `more` when the member asked Frapp to think harder. Accepted from any client; not read yet.',
  })
  @IsOptional()
  @IsIn(ASK_EFFORTS)
  effort?: AskEffort;

  @ApiPropertyOptional({
    type: [String],
    maxItems: ASK_PHOTOS_MAX,
    description:
      'Photos attached to the question, each by the `storage_path` `POST /v1/ai/ask/photos` returned once its upload finished. Only the caller’s own photos are read; one that is not theirs, never arrived or is not an image refuses the question with 400 before the stream opens. The model sees them with this question only. A saved turn keeps them with its chat (`photos` on a History turn) until the chat is deleted.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASK_PHOTOS_MAX)
  @IsString({ each: true })
  @Matches(ASK_PHOTO_PATH_PATTERN, { each: true })
  photos?: string[];
}

/** `POST /v1/ai/ask/photos`. */
export class AskPhotoUploadRequestDto {
  @ApiProperty({
    enum: ASK_PHOTO_TYPES,
    description: 'The photo’s type. A HEIC is turned into a JPEG first.',
  })
  @IsIn(ASK_PHOTO_TYPES)
  content_type!: (typeof ASK_PHOTO_TYPES)[number];

  @ApiProperty({ description: 'The photo’s size in bytes, at most 5 MB.' })
  @IsInt()
  @Min(1)
  @Max(ASK_PHOTO_MAX_BYTES)
  size_bytes!: number;

  @ApiPropertyOptional({
    description: 'The file’s name on the device. Not stored.',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  filename?: string;
}

export class AskPhotoUploadResponseDto {
  @ApiProperty({ description: 'PUT the photo here, with its Content-Type.' })
  upload_url!: string;

  @ApiProperty({
    description: 'Send this in `photos` with the question.',
  })
  storage_path!: string;
}

export class AskDiagnosticsDto {
  @ApiProperty({
    description:
      'Whether this chapter is the one the beta diagnostics window may be turned on for.',
  })
  offered: boolean;

  @ApiProperty({
    description:
      'Whether the caller may turn it on or off: the chapter’s president.',
  })
  can_change: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the open window ends, or null when nothing is being kept.',
  })
  ends_at: string | null;
}

export class AskStatusDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'While the beta diagnostics window is on for this chapter: questions and answers in Ask are kept until this time, and the client must say so before a question is sent. Null when nothing is kept.',
  })
  saved_until: string | null;

  @ApiProperty({ type: AskDiagnosticsDto })
  diagnostics: AskDiagnosticsDto;
}

export class AskSuggestionDto {
  @ApiProperty({
    description:
      'What the suggestion is about. A client shows the text and does not need to know every kind.',
    example: 'event',
  })
  kind: string;

  @ApiProperty({
    description: 'The words to show, and to send when the member taps it.',
    example: 'When and where is Chapter meeting on Sunday?',
  })
  text: string;

  @ApiProperty({
    description:
      'False for a question: send it with `actions` false and mark its turn `suggested` in later history. True for the one request, which holds nothing from a record but weekday names and is sent like words the member typed.',
  })
  request: boolean;
}

export class AskSuggestionsDto {
  @ApiProperty({
    type: [AskSuggestionDto],
    description:
      'At most three questions, then at most one request. Empty when the member’s account holds nothing to ask about.',
  })
  suggestions: AskSuggestionDto[];
}

export class AskDictationRequestDto {
  @ApiProperty({
    description:
      'What the phone’s speech recogniser heard, as it heard it. Treated as words to tidy, never as instructions.',
    example: 'um so when is the uh chapter meeting thursday no friday',
    maxLength: ASK_DICTATION_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ASK_DICTATION_MAX_LENGTH)
  text: string;
}

export class AskDictationResponseDto {
  @ApiProperty({
    description:
      'The words tidied: fillers and false starts out, the last version of a self-correction kept, punctuation in. The words as sent, trimmed, when they could not be cleaned up.',
    example: 'When is the chapter meeting Friday?',
  })
  text: string;
}
