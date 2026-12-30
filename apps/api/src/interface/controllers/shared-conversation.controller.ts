import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { SharedConversationService } from '../../application/services/shared-conversation.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  SharedConversationListDto,
  SharedConversationPeopleDto,
  SharedDirectDto,
  StartSharedDirectDto,
} from '../dtos/shared-conversation.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * A council's job channels and its announcements, for its own officers and its
 * chapters', and conversations between two people at different chapters
 * (`spec/behavior/chat/between-chapters.md`). Kept off
 * `GET /v1/channels`: an installed app draws every row that answers as one of
 * its chapter's own channels.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@TenantKinds('chapter', 'council')
@Controller('shared-conversations')
export class SharedConversationController {
  constructor(private readonly conversations: SharedConversationService) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'The caller’s conversations with other chapters',
    description:
      'With one person each in `direct`, and by council in `councils`. A job’s channel appears once two chapters have someone in it, or something was said there the caller may read. A conversation nobody has written in yet appears only to who started it.',
  })
  @ApiOkResponse({ type: SharedConversationListDto })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedConversationListDto> {
    return this.conversations.list(chapterId, userId);
  }

  @Post()
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Start a conversation with one person at another chapter',
    description:
      'Answers the one the two already have when there is one, so sending it again is safe. The first message is then an ordinary `POST /v1/channels/{id}/messages`.',
  })
  @ApiCreatedResponse({ type: SharedDirectDto })
  @ApiForbiddenResponse({
    description:
      '`chat.shared_stopped`, `chat.shared_unchecked` or `chat.shared_too_new`, each about the caller.',
  })
  @ApiNotFoundResponse({
    description:
      'The caller can’t write to them. The same answer whatever the reason.',
  })
  @ApiTooManyRequestsResponse({ description: '`chat.shared_daily_limit`.' })
  start(
    @Body() dto: StartSharedDirectDto,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedDirectDto> {
    return this.conversations.start(chapterId, userId, {
      user_id: dto.user_id,
      chapter_id: dto.chapter_id,
    });
  }

  @Get(':id/people')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Who is in a conversation between chapters' })
  @ApiOkResponse({ type: SharedConversationPeopleDto })
  people(
    @Param('id', ParseUUIDPipe) channelId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedConversationPeopleDto> {
    return this.conversations.people(channelId, chapterId, userId);
  }
}
