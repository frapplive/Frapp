import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ChapterGoalService } from '../../application/services/chapter-goal.service';
import type { GoalSet } from '#domain/entities/chapter-goal.entity';
import { GoneError } from '#domain/errors/domain-error';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ChapterGoalsDto,
  GoalMetricParamDto,
  GoalSetDto,
  MyGoalsDto,
} from '../dtos/goals.dto';
import { VerifySessionLocally } from '../decorators/session-check.decorator';

const STUDY_GOALS_GONE =
  'Study hours are set for each member now, on the web in Settings.';

// Goals live beside the rules on each module's settings page, so they share
// that page's gates: reading them all is `chapter-config:view`, changing them
// is `chapter-config:manage`. A member reads only their own goal: in
// `GET /v1/activity/standing`, or alone at `GET /v1/goals/mine`.
@ApiTags('Goals')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@Controller('goals')
export class GoalsController {
  constructor(private readonly goalService: ChapterGoalService) {}

  @Get()
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_VIEW)
  @ApiOperation({ summary: "The chapter's goals for points and service hours" })
  @ApiOkResponse({ type: ChapterGoalsDto })
  async getGoals(
    @CurrentChapterId() chapterId: string,
  ): Promise<ChapterGoalsDto> {
    const goals = await this.goalService.getGoals(chapterId);
    return { ...goals, study: { everyone: null, roles: [] } };
  }

  @Get('mine')
  @VerifySessionLocally()
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary:
      "The caller's own goal on each measure (points and service minutes), null where none",
  })
  @ApiOkResponse({ type: MyGoalsDto })
  async getMyGoals(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<MyGoalsDto> {
    return {
      ...(await this.goalService.goalsForUser(chapterId, userId)),
      study: null,
    };
  }

  @Put(':metric')
  @RequirePermissions(
    SystemPermissions.CHAPTER_CONFIG_VIEW,
    SystemPermissions.CHAPTER_CONFIG_MANAGE,
  )
  @ApiOperation({ summary: "Replace one measure's goals" })
  @ApiOkResponse({ type: GoalSetDto })
  @ApiBadRequestResponse({
    description:
      'A target out of range, a role named twice, or a role not in this chapter.',
  })
  @ApiGoneResponse({ description: STUDY_GOALS_GONE })
  async setGoals(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param() params: GoalMetricParamDto,
    @Body() body: GoalSetDto,
  ): Promise<GoalSet> {
    if (params.metric === 'study') throw new GoneError(STUDY_GOALS_GONE);
    return this.goalService.setGoals(chapterId, params.metric, body, userId);
  }
}
