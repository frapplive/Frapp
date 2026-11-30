import { IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import type { ChatHintResult } from '../../application/services/act/chat-hint.service';
import { AiSuggestionDto } from './ai-suggestion.dto';

export class ChatHintRequestDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'A message the caller sent in the last few minutes, as the send answered it.',
  })
  @IsUUID()
  message_id: string;
}

export class ChatHintEventDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ format: 'date-time' })
  start_time: string;

  @ApiProperty({ format: 'date-time' })
  end_time: string;
}

export class ChatHintResponseDto {
  @ApiProperty({
    description:
      '`proposed` (an event or task card waits in `suggestion`), `on_calendar` (the event the message names is already there, in `event`), or `none`. Open: a reader shows nothing for a status it does not know.',
  })
  status: string;

  @ApiProperty({
    type: AiSuggestionDto,
    nullable: true,
    description:
      'The proposal, when `proposed`. Only the caller can open it. Confirm it with `POST /v1/ai/suggestions/{id}/accept`, or drop it with `.../dismiss`.',
  })
  suggestion: AiSuggestionDto | null;

  @ApiProperty({
    type: AiSuggestionDto,
    nullable: true,
    description:
      'When `proposed` and the chapter has met weekly under this name with no series: a second card, the same meeting repeating weekly. Only the caller can open it. Accepting either card leaves the other for the caller to dismiss; the clients dismiss it.',
  })
  weekly_suggestion: AiSuggestionDto | null;

  @ApiProperty({
    type: ChatHintEventDto,
    nullable: true,
    description:
      'The event already on the calendar, when `on_calendar`: near the time the message names, or of the same name on that day at another time.',
  })
  event: ChatHintEventDto | null;

  static from(result: ChatHintResult): ChatHintResponseDto {
    switch (result.status) {
      case 'proposed':
        return {
          status: 'proposed',
          suggestion: AiSuggestionDto.from(result.suggestion),
          weekly_suggestion: result.weekly
            ? AiSuggestionDto.from(result.weekly)
            : null,
          event: null,
        };
      case 'on_calendar':
        return {
          status: 'on_calendar',
          suggestion: null,
          weekly_suggestion: null,
          event: { ...result.event },
        };
      default:
        return {
          status: 'none',
          suggestion: null,
          weekly_suggestion: null,
          event: null,
        };
    }
  }
}
