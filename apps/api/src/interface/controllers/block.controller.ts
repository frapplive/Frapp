import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import { PersonBlockService } from '../../application/services/person-block.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { FeatureEvent } from '../decorators/feature-event.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  BlockedPersonDto,
  BlockListDto,
  CreateBlockDto,
} from '../dtos/block.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * Whom the caller blocked in the conversations between chapters
 * (`spec/behavior/chat/between-chapters.md`). `ChatBlockController` keeps a
 * chapter's own chat, and its rules hold here: the list is the caller's alone,
 * and nothing answers differently because a block exists.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
@TenantKinds('chapter', 'council')
@Controller('blocks')
export class BlockController {
  constructor(private readonly blocks: PersonBlockService) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Everyone the caller blocked, in any chapter' })
  @ApiOkResponse({ type: BlockListDto })
  async list(@CurrentUser('id') userId: string): Promise<BlockListDto> {
    return { people: await this.blocks.list(userId) };
  }

  @Post()
  @ApiOperation({
    summary: 'Block someone from another chapter (idempotent)',
    description:
      '404 unless they are in the conversation, or wrote something in it the caller can read.',
  })
  @ApiCreatedResponse({ type: BlockedPersonDto })
  @FeatureEvent('shared-person-blocked')
  block(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateBlockDto,
  ): Promise<BlockedPersonDto> {
    return this.blocks.block(chapterId, userId, {
      userId: dto.user_id,
      channelId: dto.channel_id,
    });
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Unblock someone everywhere (idempotent)',
    description:
      'Ends every block the caller made on them, the ones in their own chapters’ chat too.',
  })
  @ApiNoContentResponse()
  @FeatureEvent('shared-person-unblocked')
  unblock(
    @Param('userId', ParseUUIDPipe) blockedUserId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    return this.blocks.unblock(userId, blockedUserId);
  }
}
