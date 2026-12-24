import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CouncilOfficerService } from '../../application/services/council-officer.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { ThrottleListTap } from '../decorators/throttle-profiles.decorator';
import {
  ChapterCouncilMatchesDto,
  CouncilChapterOfficersDto,
  MatchCouncilJobDto,
  MyCouncilEmailDto,
  ShareMyCouncilEmailDto,
} from '../dtos/council-officer.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { SystemPermissions } from '#domain/constants/permissions';

/** A council's Officers list (#8921): only its exec board reads it. */
@ApiTags('Councils')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@FreeTier()
@Controller('council/officers')
export class CouncilOfficersController {
  constructor(private readonly officers: CouncilOfficerService) {}

  @Get()
  @RequirePermissions(SystemPermissions.COUNCIL_CHAPTERS_MANAGE)
  @ApiOperation({
    summary: "Who does each job in the council's chapters",
    description:
      'Member chapters only, by name. Empty until the council is approved.',
  })
  @ApiOkResponse({ type: [CouncilChapterOfficersDto] })
  list(
    @CurrentChapterId() councilId: string,
  ): Promise<CouncilChapterOfficersDto[]> {
    return this.officers.listForCouncil(councilId);
  }
}

/**
 * Which of a chapter's roles do its council's jobs (#8921), and whether the
 * caller's own email goes with them. `@FreeTier`: a chat only chapter stays in
 * its council, so what the council sees stays its to change.
 */
@ApiTags('Affiliations')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@FreeTier()
@Controller('chapter/council-officers')
export class ChapterCouncilOfficersController {
  constructor(private readonly officers: CouncilOfficerService) {}

  @Get()
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_VIEW)
  @ApiOperation({ summary: "Which of the chapter's roles do each job" })
  @ApiOkResponse({ type: ChapterCouncilMatchesDto })
  get(
    @CurrentChapterId() chapterId: string,
  ): Promise<ChapterCouncilMatchesDto> {
    return this.officers.matches(chapterId);
  }

  @Put()
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_MANAGE)
  @ThrottleListTap()
  @ApiOperation({
    summary: "Match a job to the chapter's roles, or say it has none",
    description: '400 `council_officer.role` for a role it can’t be.',
  })
  @ApiOkResponse({ type: ChapterCouncilMatchesDto })
  match(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: MatchCouncilJobDto,
  ): Promise<ChapterCouncilMatchesDto> {
    return this.officers.match(chapterId, userId, dto);
  }

  // A council's own member asks too, from the same Settings page: nobody's.
  @Get('me')
  @TenantKinds('chapter', 'council')
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({ summary: 'Which councils see your email' })
  @ApiOkResponse({ type: MyCouncilEmailDto })
  myEmail(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<MyCouncilEmailDto> {
    return this.officers.myEmail(chapterId, userId);
  }

  @Put('me')
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ThrottleListTap()
  @ApiOperation({
    summary: "Share your email with the chapter's council, or not",
  })
  @ApiOkResponse({ type: MyCouncilEmailDto })
  shareMyEmail(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ShareMyCouncilEmailDto,
  ): Promise<MyCouncilEmailDto> {
    return this.officers.shareMyEmail(chapterId, userId, dto.shared);
  }
}
