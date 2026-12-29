import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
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
import {
  SharedConversationListDto,
  SharedConversationPeopleDto,
} from '../dtos/shared-conversation.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * A council's job channels and its announcements, for its own officers and its
 * chapters' (`spec/behavior/chat/between-chapters.md`). Kept off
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
    summary: 'The caller’s conversations with other chapters, by council',
    description:
      'A job’s channel appears once two chapters have someone in it, or something was said there the caller may read. Empty for anyone who isn’t an officer in one.',
  })
  @ApiOkResponse({ type: SharedConversationListDto })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<SharedConversationListDto> {
    return this.conversations.list(chapterId, userId);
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
