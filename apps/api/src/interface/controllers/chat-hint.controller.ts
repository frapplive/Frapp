import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { FALLBACK_TIME_ZONE, isSupportedTimeZone } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { TIME_ZONE_HEADER } from '#domain/constants/time-zone-header';
import { ChatHintService } from '../../application/services/act/chat-hint.service';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { ThrottleChatHint } from '../decorators/throttle-profiles.decorator';
import { ChatHintRequestDto, ChatHintResponseDto } from '../dtos/chat-hint.dto';
import { AiEnabledGuard } from '../guards/ai-enabled.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * Chat hints (#6296, `spec/behavior/ai.md` § Hints on your own message): the
 * sender's client asks, once a send is confirmed, whether Frapp has a hint
 * for the message they just sent. Needs `ai:use`, not `ai:act`: a hint only
 * offers what the member could make by hand, and makes nothing.
 */
@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(AiEnabledGuard, SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW, SystemPermissions.AI_USE)
@Controller('ai/chat-hints')
export class ChatHintController {
  constructor(private readonly hints: ChatHintService) {}

  @Post()
  @HttpCode(200)
  @ThrottleChatHint()
  @ApiOperation({
    summary: 'A hint for a message the caller just sent',
    description:
      'Reads the caller’s own message, sent in the last few minutes, for an event it names (checking the calendar) or a to-do it asks of someone. Answers `proposed` with a card only the caller can open, `on_calendar` with the event already there, or `none`. Nothing is made, and nothing is posted into chat. A message is read once: asking again returns the same card. A member who has not said yes to Frapp Intelligence, or whose chapter has Ask off, gets `none`.',
  })
  @ApiOkResponse({ type: ChatHintResponseDto })
  @ApiForbiddenResponse({
    description: 'The caller does not hold `ai:use` and `members:view`.',
  })
  @ApiNotFoundResponse({
    description:
      'AI is off on this server (`ai.not_available`), or the message is not one the caller can read in this chapter.',
  })
  async hint(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Headers(TIME_ZONE_HEADER) timeZoneHeader: string | undefined,
    @Body() dto: ChatHintRequestDto,
  ): Promise<ChatHintResponseDto> {
    return ChatHintResponseDto.from(
      await this.hints.hint({
        chapterId,
        userId,
        enabledModules,
        timeZone: isSupportedTimeZone(timeZoneHeader)
          ? timeZoneHeader
          : FALLBACK_TIME_ZONE,
        messageId: dto.message_id,
      }),
    );
  }
}
