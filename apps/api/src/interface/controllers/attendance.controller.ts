import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import { AttendanceService } from '../../application/services/attendance.service';
import { AttendanceMarkService } from '../../application/services/attendance-mark.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import {
  RequireAnyOfPermissions,
  RequirePermissions,
} from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { ThrottleListTap } from '../decorators/throttle-profiles.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
  hasText,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  AttendanceRosterDto,
  AttendanceRosterRowDto,
  AutoAbsentResultDto,
  CheckInDto,
  CheckInScreenDto,
  CheckInScreenResultDto,
  EventAttendanceDto,
  MarkAttendanceByHandDto,
  MarkAttendanceByHandResultDto,
  MarkAttendanceHereDto,
  MarkAttendanceHereResultDto,
  MintedCheckInTokenDto,
  MyAttendanceDto,
  SetAttendanceMarkDto,
  UpdateAttendanceDto,
} from '../dtos/attendance.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import { ATTENDANCE_READ_PERMISSIONS } from '@repo/validation';

/**
 * How a check-in was made, from the credential the request carried. The
 * service admits a request on either credential when it carries both, so that
 * case is its own value rather than a guess. A credential counts when it could
 * have admitted the request, which is what `hasText` reads from the raw body:
 * implicit conversion turns a number into the string the DTO wants (an
 * all-digit manual code verifies), while a blank or `null` one never verifies.
 */
function checkInMethod(
  body: CheckInDto | undefined,
): 'qr' | 'manual_code' | 'plain' | 'qr_or_manual_code' {
  const token = hasText(body?.token);
  const manualCode = hasText(body?.manualCode);
  if (token && manualCode) return 'qr_or_manual_code';
  if (token) return 'qr';
  return manualCode ? 'manual_code' : 'plain';
}

@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard)
@RequireModule('events')
@Controller('events/:eventId/attendance')
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly marks: AttendanceMarkService,
  ) {}

  @Post('check-in')
  @ApiOperation({
    summary: 'Self check-in to an event',
    description:
      "Accepts a bare body (plain self check-in, e.g. the chat event card), a rotating `token` scanned from the host QR, or a typed `manualCode`. Once an officer's screen has shown the code for the event, a code is required. `lat`/`lng` are required when the event defines a check-in geofence, or when a screen showing the code reported where it is; then the member must be within 100 yards of one such screen, plus both phones' reported accuracy (up to 50 m each).",
  })
  // The body is optional (a bare plain check-in), so it may be absent.
  @FeatureEvent(
    'attendance-checked-in',
    ({ body }: FeatureEventInput<CheckInDto | undefined>) => ({
      method: checkInMethod(body),
      has_location: body?.lat != null && body?.lng != null,
    }),
  )
  async checkIn(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @Body() dto: CheckInDto,
  ) {
    return this.attendanceService.checkIn(eventId, userId, chapterId, {
      token: dto.token,
      manualCode: dto.manualCode,
      lat: dto.lat,
      lng: dto.lng,
      accuracyMeters: dto.accuracy_meters,
    });
  }

  // PUT: it replaces this officer's screen record for the event, and
  // repeating it changes nothing more. About once a minute while the host screen is up, so it sits
  // well inside the write throttle an officer also needs for everything else.
  @Put('check-in-screen')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ApiOperation({
    summary: 'Report where the host check-in screen (s22) is',
    description:
      "Sent while an officer's screen shows the rotating code. Marks the code as in use, which makes it required for the rest of the check-in window, and replaces this officer's stored location (kept when precise to 100 m and the event has no drawn zone, cleared otherwise) so members must check in within 100 yards of a located screen, plus both phones' reported accuracy. Stored only inside the check-in window and deleted after it closes. Officer-only, like the mint.",
  })
  @ApiOkResponse({ type: CheckInScreenResultDto })
  async reportCheckInScreen(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @Body() dto: CheckInScreenDto,
  ): Promise<CheckInScreenResultDto> {
    return this.attendanceService.reportCheckInScreen(
      eventId,
      chapterId,
      userId,
      {
        lat: dto.lat,
        lng: dto.lng,
        accuracyMeters: dto.accuracy_meters,
      },
    );
  }

  // GET, not POST: minting writes nothing — the code is derived from the event
  // id, the clock, and the signing secret. Beyond being the honest verb, it
  // keeps the host screen's requests on the read throttle bucket (100/60s)
  // instead of the write bucket (30/60s), which an officer running check-in
  // also needs for everything else they are doing. The screen asks about once
  // per 30s rotation, again each time it regains focus, and every 10s only
  // while a request is failing in a way that may clear (`useMintCheckInToken`
  // in `@repo/hooks`).
  @Get('check-in-token')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ApiOperation({
    summary: 'Mint the rotating check-in code for the host display (s22)',
    description:
      'Returns the current 30-second token, its QR payload, and the short manual code. Officer-only: the code is what admits members to the attendance record. Returns 503 when the environment has no signing secret configured.',
  })
  @ApiOkResponse({ type: MintedCheckInTokenDto })
  async mintCheckInToken(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<MintedCheckInTokenDto> {
    return this.attendanceService.mintCheckInToken(eventId, chapterId);
  }

  // Declared before `@Get()`'s siblings take a path param, and a literal
  // segment, so it never reads as a user id. It is the caller's own row, so
  // it needs no `events:update` (unlike the roster below), but it does need
  // `members:view`, the gate `GET /v1/events/:id` carries on its whole
  // controller: answering here for an event that route refuses would tell a
  // member without it which event ids exist.
  @Get('me')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary: "The caller's own attendance for an event",
    description:
      "Lets a member's event page show that they are checked in (and when) instead of offering check-in again. `attendance` is null when they have no row.",
  })
  @ApiOkResponse({ type: MyAttendanceDto })
  async mine(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<MyAttendanceDto> {
    return {
      attendance: await this.attendanceService.getMyAttendance(
        eventId,
        userId,
        chapterId,
      ),
    };
  }

  // Take attendance (#6449; `spec/behavior/events.md` § Take attendance).
  // These three carry `members:view`, the gate `GET /v1/events/:id` has, and
  // not `events:update`: the event's organizer is whoever holds that
  // permission, or whoever made the event while it carries no points (Paul,
  // 2026-11-29), and a route-level permission can't say "or made this
  // event", so `AttendanceMarkService` decides it and answers 403
  // `attendance.organizer_only` to anyone else.
  @Get('roster')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary: "Take attendance: the organizer's list",
    description:
      'Everyone the event invites, each with the mark that stands (Here is PRESENT, Late, Excused), who set it and when, and their excuse. Once check-in has closed, anyone left unmarked reads ABSENT. For an `events:update` holder, or whoever made the event while it carries no points and gives no study hours (or while nobody in the chapter holds `events:update`); an event that gives study hours and carries no points is also for a `geofences:manage` holder, who reads every `excuse` as null unless they organize it too. 403 `attendance.organizer_only` otherwise.',
  })
  @ApiOkResponse({ type: AttendanceRosterDto })
  async roster(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() modules: Record<string, boolean> | null,
  ): Promise<AttendanceRosterDto> {
    return this.marks.getRoster(eventId, chapterId, userId, modules);
  }

  // PUT: it says what the member's mark is, and repeating it changes nothing
  // more (the points are paid once, however many times the same mark lands).
  @Put('marks/:userId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ThrottleListTap()
  @ApiOperation({
    summary: "Take attendance: set or clear one person's mark",
    description:
      "Marks the member Here (PRESENT), Late or Excused, or clears the mark that stands (`status: null`), and answers their row as the list now shows it. Here and Late earn the event's points once; Excused and a cleared mark take them back. Excused approves the member's waiting excuse. A mark waits for check-in to open (400 `attendance.mark.not_open`). The organizer may mark themselves. 403 `attendance.organizer_only` for anyone who neither holds `events:update` nor made the event, and for a creator without the permission once the event carries points or gives study hours, unless nobody in the chapter holds it; a `geofences:manage` holder marks an event that gives study hours and carries no points, but excuses nobody there unless they organize it (403 `attendance.mark.excused_not_yours`); 403 `attendance.mark.not_invited` for a member the event doesn't invite; 409 `attendance.mark.absent_by_officer` when a creator without the permission would change an ABSENT someone else set.",
  })
  @ApiOkResponse({ type: AttendanceRosterRowDto })
  @FeatureEvent(
    'attendance-mark-set',
    ({ body }: FeatureEventInput<SetAttendanceMarkDto>) => ({
      status: body.status ?? 'CLEARED',
      study_minutes_set: body.study_minutes != null,
    }),
  )
  async setMark(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') organizerId: string,
    @Body() dto: SetAttendanceMarkDto,
    @CurrentEnabledModules() modules: Record<string, boolean> | null,
  ): Promise<AttendanceRosterRowDto> {
    return this.marks.setMark(
      eventId,
      chapterId,
      userId,
      dto.status,
      organizerId,
      dto.study_minutes,
      modules,
    );
  }

  @Post('marks/here')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Take attendance: mark all here',
    description:
      "Marks each listed member Here who has no mark yet, in one transaction, each earning the event's points as a single Here does. It only fills in: a member marked since the list was read keeps that mark, and a member the event doesn't invite is left out. Same organizer rule as the single mark.",
  })
  @ApiOkResponse({ type: MarkAttendanceHereResultDto })
  @FeatureEvent(
    'attendance-marked-all-here',
    ({
      result,
    }: FeatureEventInput<
      MarkAttendanceHereDto,
      MarkAttendanceHereResultDto
    >) => ({ count: result.marked.length }),
  )
  async markAllHere(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') organizerId: string,
    @Body() dto: MarkAttendanceHereDto,
    @CurrentEnabledModules() modules: Record<string, boolean> | null,
  ): Promise<MarkAttendanceHereResultDto> {
    return this.marks.markAllHere(
      eventId,
      chapterId,
      dto.user_ids,
      organizerId,
      modules,
    );
  }

  // Who came (#6068): `events:view_attendance` reads it too, for any event
  // its holder can see, without the members' excuse reasons. Every write on
  // this controller stays on `events:update`.
  @Get()
  @UseGuards(PermissionsGuard)
  // The pair web and phone read too, so the screens ask only when it answers.
  @RequireAnyOfPermissions(...ATTENDANCE_READ_PERMISSIONS)
  @ApiOperation({
    summary: 'List attendance for an event',
    description:
      "Each member's row for the event. For an `events:update` holder, or a holder of `events:view_attendance`, which reads any event they can see (404 for one they can't) with every `excuse_reason` null.",
  })
  async list(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.attendanceService.getAttendanceFor(eventId, chapterId, userId);
  }

  @Patch(':userId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ApiOperation({ summary: 'Update attendance status for a member' })
  @FeatureEvent(
    'attendance-marked',
    ({ body }: FeatureEventInput<UpdateAttendanceDto>) => ({
      status: body.status,
      has_excuse: hasText(body.excuse_reason),
    }),
  )
  async updateStatus(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') adminId: string,
    @Body() dto: UpdateAttendanceDto,
  ) {
    return this.attendanceService.updateStatus(
      eventId,
      userId,
      chapterId,
      dto.status,
      dto.excuse_reason ?? null,
      adminId,
    );
  }

  @Post('by-hand')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark members who were there, after the fact',
    description:
      "Fills in attendance for members with no row yet, in one request (the minutes page, for a meeting nobody checked in to). A member who already has a row keeps it; members the event does not invite are left out. Moves no points, like every officer mark but the roll call's tick.",
  })
  @ApiOkResponse({ type: MarkAttendanceByHandResultDto })
  @FeatureEvent(
    'attendance-marked-by-hand',
    ({ body }: FeatureEventInput<MarkAttendanceByHandDto>) => ({
      status: body.status,
      count: body.user_ids.length,
    }),
  )
  async markByHand(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') adminId: string,
    @Body() dto: MarkAttendanceByHandDto,
  ): Promise<MarkAttendanceByHandResultDto> {
    return this.attendanceService.markByHand(
      eventId,
      chapterId,
      dto.user_ids,
      dto.status,
      adminId,
    );
  }

  @Post('roll-call/:userId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ApiOperation({
    summary: 'Tick a member off in the roll call',
    description:
      "Checks the member in on the officer's word (spec/behavior/events.md § Roll call): a PRESENT row and the event's points, once per member, as a check-in. From when check-in opens, and after it closes (then with no check-in time). 409 `attendance.already_checked_in` when the member is already in, `attendance.roll_call.has_row` when they have another status; never the caller's own.",
  })
  @ApiCreatedResponse({ type: EventAttendanceDto })
  @FeatureEvent('attendance-roll-call', () => ({ ticked: true }))
  async rollCallCheckIn(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') adminId: string,
  ) {
    return this.attendanceService.rollCallCheckIn(
      eventId,
      chapterId,
      userId,
      adminId,
    );
  }

  @Delete('roll-call/:userId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @HttpCode(204)
  @ApiOperation({
    summary: 'Untick a member in the roll call',
    description:
      "Undoes a roll-call tick while check-in is open: the row goes and its points are offset in the ledger. 409 for any row a tick didn't make, one an officer has changed since, or once check-in has closed.",
  })
  @ApiNoContentResponse()
  @FeatureEvent('attendance-roll-call', () => ({ ticked: false }))
  async undoRollCallCheckIn(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<void> {
    await this.attendanceService.undoRollCallCheckIn(
      eventId,
      chapterId,
      userId,
    );
  }

  @Post('auto-absent')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ApiOperation({ summary: 'Trigger auto-absent marking for an event' })
  @ApiCreatedResponse({ type: AutoAbsentResultDto })
  async markAutoAbsent(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentChapterId() chapterId: string,
  ): Promise<AutoAbsentResultDto> {
    return this.attendanceService.markAutoAbsent(eventId, chapterId);
  }
}
