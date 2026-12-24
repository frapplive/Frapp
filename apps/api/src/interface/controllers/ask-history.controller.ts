import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { AskHistoryService } from '../../application/services/ask/ask-history.service';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  AskConversationDto,
  AskConversationListDto,
  AskConversationSummaryDto,
  AskConversationsDeletedDto,
  RenameAskConversationDto,
} from '../dtos/ask-history.dto';
import { AiEnabledGuard } from '../guards/ai-enabled.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

const NOT_FOUND = {
  description:
    'AI is off on this server (`ai.not_available`), or the caller has no chat with this id in this chapter (`ai.ask.conversation.not_found`): one that is someone else’s, one deleted, and one past its 90 days answer the same.',
};

/**
 * Ask History (#7363, #7364, `spec/behavior/ai.md` § Threads): the
 * caller's kept chats with Frapp. Only the caller's own, by every route:
 * the service keys each read and write by the caller and their chapter.
 *
 * `AiEnabledGuard` first, as for every AI route, then the member, their
 * chapter and `ai:use`. Deleting is `AskHistoryDeleteController`, below.
 */
@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(AiEnabledGuard, SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.AI_USE)
@Controller('ai/ask/conversations')
export class AskHistoryController {
  constructor(private readonly history: AskHistoryService) {}

  @Get()
  @ApiOperation({
    summary: 'The caller’s kept chats with Frapp',
    description:
      'Newest opened first, in this chapter. A chat is kept 90 days after it was last opened, or less when the member deletes it, turns AI off, leaves the chapter or deletes their account. Empty when the server holds no key to open them.',
  })
  @ApiOkResponse({ type: AskConversationListDto })
  @ApiNotFoundResponse({ description: 'AI is off (`ai.not_available`).' })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<AskConversationListDto> {
    return {
      conversations: await this.history.list({ userId, chapterId }, new Date()),
    };
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One kept chat, with its turns',
    description:
      'Opening a chat restarts its 90 days. Turns come in the order they were asked. Each answer is checked again first, as the caller now: one that read something they can no longer open (a channel, a message, a document, minutes, backwork or a live read their role no longer allows, or a member they have blocked) comes back taken out, with `removed` true, no text and no sources.',
  })
  @ApiOkResponse({ type: AskConversationDto })
  @ApiNotFoundResponse(NOT_FOUND)
  read(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AskConversationDto> {
    return this.history.read(
      id,
      { userId, chapterId },
      new Date(),
      enabledModules,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a kept chat' })
  @ApiOkResponse({ type: AskConversationSummaryDto })
  @ApiNotFoundResponse(NOT_FOUND)
  rename(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenameAskConversationDto,
  ): Promise<AskConversationSummaryDto> {
    return this.history.rename(
      id,
      { userId, chapterId },
      dto.title,
      new Date(),
    );
  }
}

/**
 * Deleting kept chats (#7364). Its own controller, without `AiEnabledGuard`
 * or `ai:use`, so a member can delete what Frapp kept of theirs whatever the
 * server's AI setting is, whatever their role now holds and whatever the
 * chapter pays. It deletes only
 * the caller's own chats, in the chapter they act in.
 */
@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard)
@FreeTier()
@Controller('ai/ask/conversations')
export class AskHistoryDeleteController {
  constructor(private readonly history: AskHistoryService) {}

  @Delete()
  @ApiOperation({
    summary: 'Delete all of the caller’s kept chats in this chapter',
    description: 'Succeeds whether or not there were any.',
  })
  @ApiOkResponse({ type: AskConversationsDeletedDto })
  async removeAll(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<AskConversationsDeletedDto> {
    return {
      deleted: await this.history.removeAll({ userId, chapterId }),
    };
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete one kept chat' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({
    description:
      'The caller has no chat with this id in this chapter (`ai.ask.conversation.not_found`). Answers the same whether or not AI is on.',
  })
  remove(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.history.remove(id, { userId, chapterId });
  }
}
