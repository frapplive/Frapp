import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AffiliationService } from '../../application/services/affiliation/affiliation.service';
import { CouncilChapterInviteService } from '../../application/services/affiliation/council-chapter-invite.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  ThrottleCouncilInvite,
  ThrottleCouncilRequest,
} from '../decorators/throttle-profiles.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import {
  CurrentChapterId,
  CurrentUser,
  CurrentVerifiedEmail,
} from '../decorators/current-user.decorator';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  AffiliationSchoolDto,
  ChapterAffiliationsDto,
  CouncilChapterDto,
  CouncilChapterInviteDto,
  CouncilLinkDto,
  DecideCouncilLinkDto,
  DecideSchoolLinkDto,
  DirectoryChapterDto,
  InviteCandidateDto,
  InviteChapterDto,
  InviteDirectoryChapterDto,
  LinkSchoolDto,
  RequestCouncilDto,
  SchoolLinkDecisionDto,
  WaitingCouncilInviteDto,
} from '../dtos/affiliation.dto';
import { SystemPermissions } from '#domain/constants/permissions';

const LINK_REFUSALS =
  "404 `affiliation.not_found` for a link or tenant that isn't there for this side; 409 `affiliation.exists`, `affiliation.invalid_transition` (the link moved, or the step is the other side's) or `affiliation.no_shared_school` (the chapter hasn't confirmed the council's school).";

/**
 * A chapter's school and council links (#5974, `school-layer.md` § 2.4).
 * Chapters only, not councils (`ChapterGuard`'s default). An officer with
 * `chapter-config:manage` confirms the school and answers or asks the
 * council; `chapter-config:view` reads where things stand.
 */
@ApiTags('Affiliations')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@Controller('chapter/affiliations')
export class ChapterAffiliationController {
  constructor(private readonly affiliations: AffiliationService) {}

  @Get()
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_VIEW)
  @ApiOperation({
    summary: "The chapter's school and councils",
    description:
      "Its live school links, and the councils at its confirmed schools with the chapter's link to each, if any.",
  })
  @ApiOkResponse({ type: ChapterAffiliationsDto })
  get(@CurrentChapterId() chapterId: string): Promise<ChapterAffiliationsDto> {
    return this.affiliations.getForChapter(chapterId);
  }

  @Post('school')
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_MANAGE)
  @ApiOperation({
    summary: "Name and confirm the chapter's school",
    description: `Proposes the link and, since the caller is the chapter's officer, confirms it. A second school becomes a secondary link. ${LINK_REFUSALS}`,
  })
  @ApiCreatedResponse({ type: AffiliationSchoolDto })
  linkSchool(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: LinkSchoolDto,
  ): Promise<AffiliationSchoolDto> {
    return this.affiliations.linkSchool(chapterId, userId, dto.school_id);
  }

  @Patch('school/:linkId')
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_MANAGE)
  @ApiOperation({
    summary: 'Confirm, decline or end a school link',
    description: `Ending a confirmed link ends the chapter's council links at that school. ${LINK_REFUSALS}`,
  })
  @ApiOkResponse({ type: SchoolLinkDecisionDto })
  decideSchool(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() dto: DecideSchoolLinkDto,
  ): Promise<SchoolLinkDecisionDto> {
    return this.affiliations.decideSchoolLink(
      chapterId,
      userId,
      linkId,
      dto.status,
    );
  }

  @Post('councils')
  @ThrottleCouncilRequest()
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_MANAGE)
  @ApiOperation({
    summary: 'Ask to join a council',
    description: `The council at the chapter's confirmed school accepts or declines. The caller has confirmed their own email at that school, else 409 \`affiliation.school_unverified\`. ${LINK_REFUSALS}`,
  })
  @ApiCreatedResponse({ type: CouncilLinkDto })
  requestCouncil(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RequestCouncilDto,
  ): Promise<CouncilLinkDto> {
    return this.affiliations.requestCouncil(chapterId, userId, dto.council_id);
  }

  @Patch('councils/:linkId')
  @FreeTier()
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_MANAGE)
  @ApiOperation({
    summary: "Answer a council's invitation, or leave",
    description: `\`accepted\` or \`declined\` answers an invitation; \`ended\` withdraws the chapter's request or leaves. ${LINK_REFUSALS}`,
  })
  @ApiOkResponse({ type: CouncilLinkDto })
  decideCouncil(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() dto: DecideCouncilLinkDto,
  ): Promise<CouncilLinkDto> {
    return this.affiliations.decideForChapter(
      chapterId,
      userId,
      linkId,
      dto.status,
    );
  }
}

/**
 * A council's member chapters (#5974, `school-layer.md` § 2.4): its
 * **Chapters** module. Council kind only (§ 4.2 rule 1); `@FreeTier`, since
 * a council gathers its chapters before anyone pays (§ 1). It lists each
 * chapter's public listing and the link, never chapter data; its officers
 * are `council-officer.controller.ts`'s.
 */
@ApiTags('Councils')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@FreeTier()
@Controller('council/chapters')
export class CouncilChaptersController {
  constructor(
    private readonly affiliations: AffiliationService,
    private readonly invites: CouncilChapterInviteService,
  ) {}

  @Get()
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary: "The council's chapters",
    description:
      'Member chapters, suspended ones, invitations out and requests waiting on the council, newest first. Who asked is there only for a caller who can answer.',
  })
  @ApiOkResponse({ type: [CouncilChapterDto] })
  list(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CouncilChapterDto[]> {
    return this.affiliations.listForCouncil(councilId, userId);
  }

  @Get('candidates')
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: 'Chapters the council can invite',
    description:
      "Chapters that confirmed the council's school and have no live link to it, offered archetypes first.",
  })
  @ApiOkResponse({ type: [InviteCandidateDto] })
  candidates(
    @CurrentChapterId() councilId: string,
  ): Promise<InviteCandidateDto[]> {
    return this.affiliations.inviteCandidates(councilId);
  }

  @Post()
  @ThrottleCouncilInvite()
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: 'Invite a chapter',
    description: `The chapter's officers accept or decline. ${LINK_REFUSALS}`,
  })
  @ApiCreatedResponse({ type: CouncilLinkDto })
  invite(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: InviteChapterDto,
  ): Promise<CouncilLinkDto> {
    return this.affiliations.invite(councilId, userId, dto.chapter_id);
  }

  @Get('invites')
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: "The council's invites to chapters that aren't on Frapp",
    description:
      'Newest first. `chapter_id` is there once somebody else has set the chapter up, and the council can then invite it like any other.',
  })
  @ApiOkResponse({ type: [CouncilChapterInviteDto] })
  listInvites(
    @CurrentChapterId() councilId: string,
  ): Promise<CouncilChapterInviteDto[]> {
    return this.invites.list(councilId);
  }

  @Get('invites/candidates')
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: "Chapters at the council's school that aren't on Frapp",
    description:
      "From the chapter directory, of a kind the council's type takes and not invited yet, by name.",
  })
  @ApiOkResponse({ type: [DirectoryChapterDto] })
  listInviteCandidates(
    @CurrentChapterId() councilId: string,
  ): Promise<DirectoryChapterDto[]> {
    return this.invites.candidates(councilId);
  }

  @Post('invites')
  @ThrottleCouncilInvite()
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: "Invite a chapter that isn't on Frapp, by email",
    description:
      "Sends once the council is approved. Inviting the same chapter again sends to the new address instead. 404 `affiliation.not_found` for a chapter that isn't one the council can invite; 409 `chapter.already_on_frapp`.",
  })
  @ApiCreatedResponse({ type: CouncilChapterInviteDto })
  inviteByEmail(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: InviteDirectoryChapterDto,
  ): Promise<CouncilChapterInviteDto> {
    return this.invites.invite(councilId, userId, dto);
  }

  @Delete('invites/:inviteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: "Cancel an invite to a chapter that isn't on Frapp",
  })
  @ApiNoContentResponse()
  async cancelInvite(
    @CurrentChapterId() councilId: string,
    @Param('inviteId', ParseUUIDPipe) inviteId: string,
  ): Promise<void> {
    await this.invites.cancel(councilId, inviteId);
  }

  @Patch(':linkId')
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: "Answer a chapter's request, suspend, reinstate or remove",
    description: `${LINK_REFUSALS}`,
  })
  @ApiOkResponse({ type: CouncilLinkDto })
  decide(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() dto: DecideCouncilLinkDto,
  ): Promise<CouncilLinkDto> {
    return this.affiliations.decideForCouncil(
      councilId,
      userId,
      linkId,
      dto.status,
    );
  }
}

/**
 * What a council sent to the caller (#9071). No chapter guard: the caller may
 * belong to no chapter yet, and the read is scoped by their verified address,
 * as `GET /v1/invites/mine` is.
 */
@ApiTags('Councils')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@UseInterceptors(AuthSyncInterceptor)
@Controller('council-invites')
export class CouncilInviteController {
  constructor(private readonly invites: CouncilChapterInviteService) {}

  @Get('mine')
  @ApiOperation({
    summary:
      "Chapters a council invited by the caller's verified address, waiting to be set up",
  })
  @ApiOkResponse({ type: [WaitingCouncilInviteDto] })
  listMine(
    @CurrentVerifiedEmail() verifiedEmail: string | null,
  ): Promise<WaitingCouncilInviteDto[]> {
    return this.invites.waitingFor(verifiedEmail);
  }
}
