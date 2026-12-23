import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  ASK_ATTACHED_KINDS,
  ASK_HISTORY_MADE,
  ASK_HISTORY_RENAME_MAX_LENGTH,
  type AskAnswer,
  type AskAttachedKind,
  type AskAttachedShown,
  type AskConversation,
  type AskConversationListItem,
  type AskConversationSummary,
  type AskHistoryMade,
  type AskConversationTurn,
} from '@repo/validation';
import { Trim } from '../decorators/trim.decorator';

/** One of the caller's kept chats with Frapp (#7363). */
export class AskConversationSummaryDto implements AskConversationSummary {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    description:
      'The chat’s name: cut from its first question, or what the member renamed it to.',
  })
  title: string;

  @ApiProperty({ format: 'date-time' })
  created_at: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'When a turn was last added. Opening or renaming the chat does not move it.',
  })
  updated_at: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'When the member last opened it or asked in it. The chat is deleted 90 days after this.',
  })
  last_opened_at: string;
}

/** One row of History: the chat, how long it is and what it made (#7369). */
export class AskConversationListItemDto
  extends AskConversationSummaryDto
  implements AskConversationListItem
{
  @ApiProperty({ minimum: 0, description: 'How many questions it holds.' })
  questions: number;

  @ApiProperty({
    enum: ASK_HISTORY_MADE,
    isArray: true,
    description:
      'The kinds of card it turned into real records (`event`, `task`, `points`), in that order, read live: a card dismissed, expired or still waiting adds nothing. Empty for chats saved before cards were counted.',
  })
  made: AskHistoryMade[];
}

export class AskConversationListDto {
  @ApiProperty({
    type: [AskConversationListItemDto],
    description:
      'The caller’s chats in this chapter, newest opened first. Only the caller’s own: no route lists another member’s.',
  })
  conversations: AskConversationListItemDto[];
}

export class AskConversationCardDto {
  @ApiProperty({
    description:
      'What the card was: `proposed`, `needs_event` or `unclear`, open on the wire.',
  })
  status: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The suggestion the card was, when one was made (`proposed`). Read it back by listing the caller’s waiting requests; one that is gone is no longer waiting.',
  })
  suggestion_id: string | null;
}

/** A record attached to a kept question, named as the server read it then. */
export class AskAttachedShownDto implements AskAttachedShown {
  @ApiProperty({ enum: ASK_ATTACHED_KINDS })
  kind: AskAttachedKind;

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'Its name when it was asked about.' })
  name: string;
}

/** A photo kept with a saved question (#8327). */
export class AskConversationPhotoDto {
  @ApiProperty({ description: 'A link to the photo that works for an hour.' })
  url: string;
}

export class AskConversationTurnDto implements AskConversationTurn {
  @ApiProperty({ minimum: 0 })
  position: number;

  @ApiProperty({ description: 'What the member asked, as they asked it.' })
  question: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description:
      'The answer as it was shown, in the shape the stream’s `done` carries (`AskAnswerSchema` in `@repo/validation`), without its report receipt, contact cards, card notes or ask id, which are live only. Null on a turn that ended in a card.',
  })
  answer: AskAnswer | null;

  @ApiProperty({
    type: AskConversationCardDto,
    nullable: true,
    description: 'The card the turn ended in, in place of an answer.',
  })
  card: AskConversationCardDto | null;

  @ApiProperty({
    description:
      'The answer was taken out: it used channel messages whose author no longer shares them with AI, or, when the chat was opened, something the caller can no longer open (a channel, a message, a document, minutes, backwork, a live read their role no longer allows, or a member they have blocked). Its text is empty and it has no sources; the question and any card ids stay. A client shows `ASK_THREADS_COPY.removedAnswer` in its place. When a check could not be read (a database error), the answer comes back the same way in that response only, and a later open may show it again.',
  })
  removed: boolean;

  @ApiPropertyOptional({
    type: [AskAttachedShownDto],
    description:
      'The records attached to the question, or the channel it was asked from, named as they were when it was asked. Absent on turns from before attaching, on a turn whose answer was taken out, and on a turn that ended in a card once the caller can no longer open one of them.',
  })
  attached?: AskAttachedShownDto[];

  @ApiPropertyOptional({
    type: [AskConversationPhotoDto],
    description:
      'Photos attached to the question (#8327), shown over it. Each link works for an hour. Absent on turns with none; a photo whose link could not be made is left out.',
  })
  photos?: AskConversationPhotoDto[];

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}

export class AskConversationDto
  extends AskConversationSummaryDto
  implements AskConversation
{
  @ApiProperty({ type: [AskConversationTurnDto] })
  turns: AskConversationTurnDto[];
}

export class RenameAskConversationDto {
  @ApiProperty({ minLength: 1, maxLength: ASK_HISTORY_RENAME_MAX_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ASK_HISTORY_RENAME_MAX_LENGTH)
  title: string;
}

export class AskConversationsDeletedDto {
  @ApiProperty({ description: 'How many chats were deleted.' })
  deleted: number;
}
