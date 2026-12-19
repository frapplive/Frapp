import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ChatTimeoutService } from '../../application/services/chat-timeout.service';
import { ChatMuteService } from '../../application/services/chat-mute.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  MemberChatMuteDto,
  MemberChatTimeoutDto,
  MyChatModerationDto,
  SetChatMuteDto,
  SetChatTimeoutDto,
} from '../dtos/chat-timeout.dto';

/**
 * Chat timeouts (#6006, `spec/behavior/chat/README.md` § Timeouts) and mutes
 * (#6334, § Mutes). An officer holding `members:timeout` stops a member
 * ranked below them from posting or reacting in the chapter's channels for a
 * while; one holding `members:mute` stops them in one channel until
 * unmuted. Either can be lifted. `ChatTimeoutService` and `ChatMuteService`
 * apply the shared rank rule (`chat-moderation.ts`); `ChannelAccessService`
 * enforces both on every channel write.
 *
 * `@FreeTier()` because chat is a free module (`ChatController` carries the
 * same): moderating it can't wait on billing.
 */
@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@FreeTier()
// Councils too (#5933): a council's channels are moderated the same way, and
// its profile read serves `viewer_can_timeout` like a chapter's.
@TenantKinds('chapter', 'council')
@Controller()
export class ChatTimeoutController {
  constructor(
    private readonly timeouts: ChatTimeoutService,
    private readonly mutes: ChatMuteService,
  ) {}

  @Get('chat/timeout')
  @ApiOperation({
    summary:
      "The caller's own chat moderation in this chapter: until when they can't post or react in channels (or nulls), and the channels they're muted in",
  })
  @ApiOkResponse({ type: MyChatModerationDto })
  async mine(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<MyChatModerationDto> {
    const [timeout, mutes] = await Promise.all([
      this.timeouts.mine(chapterId, userId),
      this.mutes.mine(chapterId, userId),
    ]);
    return { ...timeout, mutes };
  }

  @Put('members/:id/chat-timeout')
  @ApiOperation({
    summary:
      "Time a member out of the chapter's channels for 5 minutes, 1 hour, 1 day or 1 week, replacing any timeout they have. Only a member ranked below you, never the President.",
  })
  @ApiOkResponse({ type: MemberChatTimeoutDto })
  @RequirePermissions(SystemPermissions.MEMBERS_TIMEOUT)
  async timeOut(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
    @Body() dto: SetChatTimeoutDto,
  ) {
    return this.timeouts.timeOut({
      chapterId,
      memberId,
      actorUserId: userId,
      duration: dto.duration,
    });
  }

  @Delete('members/:id/chat-timeout')
  @ApiOperation({
    summary:
      "Lift a member's chat timeout early. Under the same rank rule as setting one.",
  })
  @ApiOkResponse({ type: MemberChatTimeoutDto })
  @RequirePermissions(SystemPermissions.MEMBERS_TIMEOUT)
  async lift(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
  ) {
    return this.timeouts.lift({ chapterId, memberId, actorUserId: userId });
  }

  // Before the `:channelId` routes, so `everywhere` never reaches their
  // UUID check.
  @Put('members/:id/chat-mutes/everywhere')
  @ApiOperation({
    summary:
      "Mute a member in every channel of the chapter until unmuted (#6334): they can't post, reply or react in any channel; DMs are untouched. Only a member ranked below you, never the President.",
  })
  @ApiOkResponse({ type: MemberChatMuteDto })
  @RequirePermissions(SystemPermissions.MEMBERS_MUTE)
  async muteEverywhere(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
    // Still validated: phone builds in stores send a reason, which is dropped (#8299).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    @Body() _dto: SetChatMuteDto,
  ) {
    return this.mutes.mute({
      chapterId,
      memberId,
      channelId: null,
      actorUserId: userId,
    });
  }

  @Delete('members/:id/chat-mutes/everywhere')
  @ApiOperation({
    summary:
      "Lift a member's every-channel mute. Under the same rank rule as muting.",
  })
  @ApiOkResponse({ type: MemberChatMuteDto })
  @RequirePermissions(SystemPermissions.MEMBERS_MUTE)
  async unmuteEverywhere(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
  ) {
    return this.mutes.unmute({
      chapterId,
      memberId,
      channelId: null,
      actorUserId: userId,
    });
  }

  @Put('members/:id/chat-mutes/:channelId')
  @ApiOperation({
    summary:
      "Mute a member in one channel until unmuted (#6334): they can't post, reply or react there. Only a member ranked below you, never the President, in a channel you can read.",
  })
  @ApiOkResponse({ type: MemberChatMuteDto })
  @RequirePermissions(SystemPermissions.MEMBERS_MUTE)
  async mute(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    // Still validated: phone builds in stores send a reason, which is dropped (#8299).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    @Body() _dto: SetChatMuteDto,
  ) {
    return this.mutes.mute({
      chapterId,
      memberId,
      channelId,
      actorUserId: userId,
    });
  }

  @Delete('members/:id/chat-mutes/:channelId')
  @ApiOperation({
    summary:
      'Unmute a member in one channel. Under the same rank rule as muting.',
  })
  @ApiOkResponse({ type: MemberChatMuteDto })
  @RequirePermissions(SystemPermissions.MEMBERS_MUTE)
  async unmute(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) memberId: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
  ) {
    return this.mutes.unmute({
      chapterId,
      memberId,
      channelId,
      actorUserId: userId,
    });
  }
}
