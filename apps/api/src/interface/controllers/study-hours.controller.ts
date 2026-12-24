import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { FALLBACK_TIME_ZONE, isSupportedTimeZone } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { TIME_ZONE_HEADER } from '#domain/constants/time-zone-header';
import {
  StudyHoursService,
  type MyStudyHours,
  type StudyPerson,
  type StudyReader,
  type StudySemester,
  type StudyWeek,
} from '../../application/services/study-hours.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import {
  MyStudyHoursDto,
  SetStudyRequirementsDto,
  SetStudyRequirementsResultDto,
  StudyPersonDto,
  StudySemesterDto,
  StudySemesterQueryDto,
  StudyWeekDto,
  StudyWeekQueryDto,
} from '../dtos/study-hours.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';

const readerOf = (timeZone: string | undefined): StudyReader => ({
  now: new Date(),
  timeZone: isSupportedTimeZone(timeZone) ? timeZone : FALLBACK_TIME_ZONE,
});

/**
 * Study hours (#8758; `spec/behavior/study-hours.md`). `mine` answers any
 * member about themselves. Every other route here names someone else, so it
 * takes "Manage study hours": who owes hours is private to the member and
 * whoever holds that permission (Paul, 2026-12-22).
 */
@ApiTags('Study Hours')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('hours')
@Controller('study-hours')
export class StudyHoursController {
  constructor(private readonly studyHours: StudyHoursService) {}

  @Get('mine')
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Get the caller’s study hours',
    description:
      'What the caller owes, their minutes this week and this semester, their timer if it is running, and this semester’s sessions. A week is Sunday to Saturday where they are (`X-Time-Zone`).',
  })
  @ApiOkResponse({ type: MyStudyHoursDto })
  mine(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
  ): Promise<MyStudyHours> {
    return this.studyHours.mine(chapterId, userId, readerOf(timeZone));
  }

  @Get('week')
  @RequirePermissions(SystemPermissions.STUDY_HOURS_MANAGE)
  @ApiOperation({ summary: 'List who owes study hours in a week' })
  @ApiOkResponse({ type: StudyWeekDto })
  @ApiBadRequestResponse({ description: '`week` is not a Sunday.' })
  week(
    @CurrentChapterId() chapterId: string,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
    @Query() query: StudyWeekQueryDto,
  ): Promise<StudyWeek> {
    return this.studyHours.week(chapterId, query.week, readerOf(timeZone));
  }

  @Get('semester')
  @RequirePermissions(SystemPermissions.STUDY_HOURS_MANAGE)
  @ApiOperation({ summary: 'Get everyone’s study hours in a semester' })
  @ApiOkResponse({ type: StudySemesterDto })
  @ApiNotFoundResponse({ description: 'No such semester in this chapter.' })
  semester(
    @CurrentChapterId() chapterId: string,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
    @Query() query: StudySemesterQueryDto,
  ): Promise<StudySemester> {
    return this.studyHours.semester(
      chapterId,
      query.semester,
      readerOf(timeZone),
    );
  }

  @Get('members/:userId')
  @RequirePermissions(SystemPermissions.STUDY_HOURS_MANAGE)
  @ApiOperation({
    summary: 'Get one person’s study hours in a semester, week by week',
    description:
      'Anyone the semester’s own list names, so someone who has left the chapter is found while that semester holds study of theirs.',
  })
  @ApiOkResponse({ type: StudyPersonDto })
  @ApiNotFoundResponse({
    description:
      'No such semester in this chapter, or not a member and no study in it.',
  })
  person(
    @CurrentChapterId() chapterId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
    @Query() query: StudySemesterQueryDto,
  ): Promise<StudyPerson> {
    return this.studyHours.person(
      chapterId,
      userId,
      query.semester,
      readerOf(timeZone),
    );
  }

  @Put('requirements')
  @RequirePermissions(SystemPermissions.STUDY_HOURS_MANAGE)
  @ApiOperation({
    summary: 'Set the study hours members owe',
    description:
      'The same amount for each member named, every week from this one or once by a date. It replaces what each owed; earlier weeks keep what was owed then. Members whose hours change get a push.',
  })
  @ApiOkResponse({ type: SetStudyRequirementsResultDto })
  @ApiBadRequestResponse({
    description:
      'The amount is out of range, `once` has no day or one out of range, or someone named is not in the chapter or is left out of study hours by a role.',
  })
  @FeatureEvent(
    'study-hours-set',
    ({
      body,
      result,
    }: FeatureEventInput<
      SetStudyRequirementsDto,
      SetStudyRequirementsResultDto
    >) => ({
      kind: body.kind,
      minutes: body.minutes,
      count: result.changed,
    }),
  )
  setRequirements(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
    @Body() dto: SetStudyRequirementsDto,
  ): Promise<SetStudyRequirementsResultDto> {
    return this.studyHours.setRequirements(
      chapterId,
      {
        user_ids: dto.user_ids,
        minutes: dto.minutes,
        kind: dto.kind,
        due_on: dto.due_on,
      },
      userId,
      readerOf(timeZone),
    );
  }

  @Delete('requirements/:userId')
  @HttpCode(204)
  @RequirePermissions(SystemPermissions.STUDY_HOURS_MANAGE)
  @ApiOperation({
    summary: 'Take a member off the study hours list',
    description:
      'From this week on. What they owed in earlier weeks, and every hour they did, stays.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'They owe no study hours.' })
  @FeatureEvent('study-hours-cleared')
  async endRequirement(
    @CurrentChapterId() chapterId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
  ): Promise<void> {
    await this.studyHours.endRequirement(chapterId, userId, readerOf(timeZone));
  }
}
