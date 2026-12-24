/* eslint-disable @typescript-eslint/no-unused-vars -- The retired stubs keep
   their parameters so the contract the phone builds in stores were made
   against is unchanged; they read none of them. */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SystemPermissions } from '#domain/constants/permissions';
import type { StudySession } from '#domain/entities/study.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import { StudyTimerService } from '../../application/services/study-timer.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { StartStudySessionDto, StudySessionDto } from '../dtos/study-hours.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

/**
 * The timer a member runs when they study alone (#8758;
 * `spec/behavior/study-hours.md` § On your own). What a session counted for is
 * read from `GET /v1/study-hours/mine`.
 *
 * `heartbeat`, `pause`, `resume` and the list are kept only for the mobile
 * builds already in the stores, whose timer had to be told the app was open:
 * they change nothing. Delete them with `StudyZoneController`.
 */
@ApiTags('Study Hours')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('hours')
@Controller('study-sessions')
export class StudySessionController {
  constructor(private readonly timer: StudyTimerService) {}

  @Post('start')
  @ApiOperation({
    summary: 'Start the caller’s study timer',
    description:
      'Answers the one already running when there is one. The server keeps the time, and it stops itself at three hours.',
  })
  @ApiCreatedResponse({ type: StudySessionDto })
  @ApiForbiddenResponse({
    description: "The caller's roles leave them out of study hours.",
  })
  @FeatureEvent('study-session-started')
  start(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    // Read by nothing: it takes what builds from before 2026-12-22 send.
    @Body() _zone: StartStudySessionDto,
  ): Promise<StudySession> {
    return this.timer.start(userId, chapterId);
  }

  @Post('stop')
  @ApiOperation({ summary: 'Stop the caller’s study timer' })
  @ApiCreatedResponse({ type: StudySessionDto })
  @ApiNotFoundResponse({ description: 'The timer is not running.' })
  @FeatureEvent(
    'study-session-stopped',
    ({ result }: FeatureEventInput<unknown, StudySession>) => ({
      outcome: result.status.toLowerCase(),
      duration_minutes: result.total_foreground_minutes,
    }),
  )
  stop(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<StudySession> {
    return this.timer.stop(userId, chapterId);
  }

  @Delete(':id')
  @FreeTier()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Take a session off its member’s study hours',
    description:
      'The caller’s own, or anyone’s for whoever manages study hours. The record stays and counts for nothing.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({
    description: 'No such session, or not one the caller may take off.',
  })
  @ApiConflictResponse({
    description:
      'The timer is still running, or the session earned points before 2026-12-22.',
  })
  @FeatureEvent('study-session-removed')
  async remove(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.timer.remove(id, chapterId, userId);
  }

  @Get()
  @ApiOperation({
    summary: 'Deprecated: list the caller’s timer sessions',
    description: 'Use `GET /v1/study-hours/mine`.',
    deprecated: true,
  })
  @ApiOkResponse({ type: StudySessionDto, isArray: true })
  list(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<StudySession[]> {
    return this.timer.list(userId, chapterId);
  }

  @Post('heartbeat')
  @ApiOperation({
    summary: 'Deprecated: answers the running session and changes nothing',
    deprecated: true,
  })
  @ApiCreatedResponse({ type: StudySessionDto })
  heartbeat(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<StudySession> {
    return this.runningOr404(userId, chapterId);
  }

  @Post('pause')
  @ApiOperation({
    summary: 'Deprecated: answers the running session and changes nothing',
    deprecated: true,
  })
  @ApiCreatedResponse({ type: StudySessionDto })
  pause(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<StudySession> {
    return this.runningOr404(userId, chapterId);
  }

  @Post('resume')
  @ApiOperation({
    summary: 'Deprecated: answers the running session and changes nothing',
    deprecated: true,
  })
  @ApiCreatedResponse({ type: StudySessionDto })
  resume(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<StudySession> {
    return this.runningOr404(userId, chapterId);
  }

  private async runningOr404(
    userId: string,
    chapterId: string,
  ): Promise<StudySession> {
    const running = await this.timer.running(userId, chapterId);
    if (!running) throw new NotFoundError('Your timer is not running.');
    return running;
  }
}
