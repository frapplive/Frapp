import { TenantKinds } from '../decorators/tenant-kinds.decorator';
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
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { InviteService } from '../../application/services/invite.service';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier, GraceBlocked } from '../decorators/subscription.decorator';
import {
  ThrottleExpensiveWrite,
  ThrottleFanOutWrite,
  ThrottlePersonalNudge,
} from '../decorators/throttle-profiles.decorator';
import {
  CurrentUser,
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentMember,
  CurrentVerifiedEmail,
} from '../decorators/current-user.decorator';
import {
  CreateInviteDto,
  InvitedListDto,
  BulkEmailInviteDto,
  RedeemInviteDto,
  PreviewInviteDto,
  InvitePreviewResponseDto,
  InviteListItemDto,
  BulkEmailInviteResponseDto,
  PendingInviteDto,
  InvitableRolesDto,
  ChapterLinkResponseDto,
  CreateChapterLinkDto,
  MyChapterLinkShareResponseDto,
} from '../dtos/invite.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import type {
  BulkEmailInviteResult,
  InviteProspect,
  RedeemedInvite,
} from '../../application/services/invite.service';

@ApiTags('Invites')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@FreeTier()
@Controller('invites')
export class InviteController {
  constructor(private readonly inviteService: InviteService) {}

  @Post()
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @GraceBlocked()
  @ApiOperation({ summary: 'Generate an invite token' })
  @ApiCreatedResponse({ type: InviteListItemDto })
  @FeatureEvent('invite-created', () => ({ invite_method: 'link', count: 1 }))
  async create(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Body() dto: CreateInviteDto,
  ): Promise<InviteListItemDto> {
    return this.inviteService.create(
      chapterId,
      userId,
      dto.role,
      dto.extra_roles,
      prospectOf(dto, enabledModules),
    );
  }

  @Get('chapter-link')
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @ApiOperation({
    summary:
      "The chapter's shareable invite links, one per role (#3353, #5633)",
    description:
      'Links many people join with, each at the role an officer picked, for 7 days. Turn one off with DELETE /v1/invites/:id.',
  })
  @ApiOkResponse({ type: ChapterLinkResponseDto })
  async getChapterLink(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChapterLinkResponseDto> {
    const { link, links, defaultRole } =
      await this.inviteService.findChapterLinkView(chapterId, userId);
    return { link, links, default_role: defaultRole };
  }

  /**
   * Any member's own copy of the chapter link (#6560): passing the link on
   * from the house, so whoever opens it sees who saved them a seat.
   * `members:view`, the floor every member holds, like the house itself.
   * Writes the caller's copy the first time, which is why it isn't
   * `@GraceBlocked()`: it mints no new way in, only a second name for a link
   * an officer already made.
   */
  @Get('chapter-link/mine')
  @UseGuards(ChapterGuard, PermissionsGuard)
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary:
      "The caller's own copy of the chapter link, made the first time it is asked for (#6560)",
    description:
      "A copy of the chapter's live link for its default invite role: it joins at that role and stops working with it. Whoever opens it sees the caller as who saved them a seat. `link` is null when there is no live link to copy.",
  })
  @ApiOkResponse({ type: MyChapterLinkShareResponseDto })
  async getMyChapterLinkShare(
    @CurrentChapterId() chapterId: string,
    @CurrentMember() member: { id: string },
  ): Promise<MyChapterLinkShareResponseDto> {
    return {
      link: await this.inviteService.findMyChapterLinkShare(
        chapterId,
        member.id,
      ),
    };
  }

  @Post('chapter-link')
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @GraceBlocked()
  @ApiOperation({
    summary:
      "Make a shareable invite link for a role, turning off that role's link before it (#3353, #5633)",
    description:
      'The role defaults to the chapter default invite role. 403 when the role is above the caller; 409 when another officer made a link for the same role at the same moment.',
  })
  // Optional: phone builds from before #5633 post no body and get the default role.
  @ApiBody({ type: CreateChapterLinkDto, required: false })
  @ApiCreatedResponse({ type: InviteListItemDto })
  @FeatureEvent('invite-created', () => ({
    invite_method: 'chapter-link',
    count: 1,
  }))
  async createChapterLink(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() body: CreateChapterLinkDto = {},
  ): Promise<InviteListItemDto> {
    return this.inviteService.createChapterLink(
      chapterId,
      userId,
      body?.role,
      body?.extra_roles,
    );
  }

  @Post('email')
  @ThrottleExpensiveWrite()
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @GraceBlocked()
  @ApiOperation({
    summary: 'Generate invite tokens and email each address a join link',
  })
  @ApiCreatedResponse({ type: BulkEmailInviteResponseDto })
  @FeatureEvent(
    'invite-created',
    ({
      result,
    }: FeatureEventInput<BulkEmailInviteDto, BulkEmailInviteResult>) => ({
      invite_method: 'email',
      count: result.invites.length,
    }),
  )
  async createWithEmails(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Body() dto: BulkEmailInviteDto,
  ): Promise<BulkEmailInviteResponseDto> {
    return this.inviteService.createWithEmails(
      chapterId,
      userId,
      dto.role,
      dto.emails,
      dto.extra_roles,
      prospectOf(dto, enabledModules),
    );
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary:
      "Read an invite's chapter, inviter and role without redeeming it (410 when the invite is dead)",
  })
  @ApiOkResponse({ type: InvitePreviewResponseDto })
  async preview(
    @Body() dto: PreviewInviteDto,
  ): Promise<InvitePreviewResponseDto> {
    return this.inviteService.preview(dto.token);
  }

  @Post('ask-for-new-link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ThrottlePersonalNudge()
  @ApiOperation({
    summary: "Ask a dead invite's sender for a new link",
    description:
      'Notifies whoever sent the invite, by name, that the caller wants a new link (#5625). 409 when the invite still works or the caller is already in the chapter; 404 for an unknown invite.',
  })
  @ApiNoContentResponse()
  async askForNewLink(
    @CurrentUser('id') userId: string,
    @Body() dto: PreviewInviteDto,
  ): Promise<void> {
    await this.inviteService.askForNewLink(dto.token, userId);
  }

  @Post('redeem')
  @ThrottleFanOutWrite()
  @ApiOperation({ summary: 'Redeem an invite token to join a chapter' })
  @FeatureEvent(
    'invite-redeemed',
    ({ signInMethod }: FeatureEventInput) => ({
      sign_in_method: signInMethod ?? null,
    }),
    {
      chapterId: ({
        result,
      }: FeatureEventInput<RedeemInviteDto, { chapterId: string }>) =>
        result.chapterId,
    },
  )
  @FeatureEvent(
    'rush-candidate-joined',
    ({ result }: FeatureEventInput<RedeemInviteDto, RedeemedInvite>) =>
      result.prospectJoined ? { by_hand: false } : null,
    { chapterId: ({ result }) => result.chapterId },
  )
  async redeem(
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() verifiedEmail: string | null,
    @Body() dto: RedeemInviteDto,
  ) {
    return this.inviteService.redeem(
      dto.token,
      userId,
      dto.accept_terms_privacy === true,
      dto.check_existing_member === true ? { verifiedEmail } : null,
    );
  }

  /**
   * No chapter guard: the caller may belong to no chapter yet, and the read is
   * scoped by their verified address, not by a chapter (#3776).
   */
  @Get('mine')
  @ApiOperation({
    summary:
      "Pending invites emailed to the caller's verified address, with their tokens",
  })
  @ApiOkResponse({ type: PendingInviteDto, isArray: true })
  async listMine(
    @CurrentUser('id') userId: string,
    @CurrentVerifiedEmail() verifiedEmail: string | null,
  ): Promise<PendingInviteDto[]> {
    return this.inviteService.findPendingForVerifiedEmail(
      verifiedEmail,
      userId,
    );
  }

  @Get('roles')
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @ApiOperation({
    summary: 'The roles the caller may invite someone into',
    description:
      'Roles ranked below the caller whose permissions they hold, never one carrying `*` (#4071, #4546, #1830). The Everyone role is always among them for a caller who may invite. The invite dialog offers only these; POST /v1/invites refuses the rest.',
  })
  @ApiOkResponse({ type: InvitableRolesDto })
  async listInvitableRoles(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<InvitableRolesDto> {
    return {
      role_ids: await this.inviteService.findInvitableRoleIds(
        chapterId,
        userId,
      ),
    };
  }

  @Get('invited')
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @ApiOperation({
    summary: 'Who was invited and has not joined, and who joined lately',
    description:
      'Directory’s Invited list (`spec/behavior/members.md` § Invited list): the invites still joinable, chapter links among them, and who joined or whose invite ran out in the last 14 days, each with who sent it. Only invites granting a role the caller could invite someone into now, as `GET /v1/invites` lists them (#4546).',
  })
  @ApiOkResponse({ type: InvitedListDto })
  async invited(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<InvitedListDto> {
    return this.inviteService.findInvited(chapterId, userId);
  }

  @Get()
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @ApiOperation({
    summary: 'List chapter invites, newest first',
    description:
      'Only invites granting a role the caller could invite someone into now (#4546): ranked below them, carrying only permissions they hold. The rest are left out. A `*` holder gets every invite.',
  })
  @ApiOkResponse({ type: InviteListItemDto, isArray: true })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<InviteListItemDto[]> {
    return this.inviteService.findByChapter(chapterId, userId);
  }

  @Delete(':id')
  @UseGuards(ChapterGuard, PermissionsGuard)
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_INVITE)
  @ApiOperation({
    summary: 'Revoke an invite',
    description:
      'Not found (404) for an invite the list leaves out for the caller (#4546).',
  })
  async revoke(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.inviteService.revoke(id, chapterId, userId);
    return { success: true };
  }
}

/** The prospect an invite is sent from, for the service's own gates. */
function prospectOf(
  dto: { rush_candidate_id?: string },
  enabledModules: Record<string, boolean> | null,
): InviteProspect | null {
  return dto.rush_candidate_id
    ? { candidateId: dto.rush_candidate_id, enabledModules }
    : null;
}
