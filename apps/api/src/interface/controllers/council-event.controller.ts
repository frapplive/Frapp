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
  Put,
  Query,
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
import { ChapterCouncilEventService } from '../../application/services/chapter-council-event.service';
import { CouncilCheckInService } from '../../application/services/council-check-in.service';
import { CouncilEventService } from '../../application/services/council-event.service';
import {
  CurrentChapterId,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { FreeTier } from '../decorators/subscription.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  ThrottleExpensiveRead,
  ThrottleListTap,
  ThrottleRoomScan,
} from '../decorators/throttle-profiles.decorator';
import {
  AddCouncilEventGoingDto,
  AnswerCouncilEventPickDto,
  ChapterCouncilEventDetailDto,
  ChapterCouncilEventDto,
  ChooseCouncilEventRoleDto,
  CouncilCheckInDoneDto,
  CouncilCheckInMineDto,
  CouncilCheckInPassDto,
  CouncilChapterEventDto,
  CouncilCheckInStartDto,
  CouncilEventChapterDetailDto,
  CouncilEventDetailDto,
  CouncilEventLinksDto,
  CouncilEventRowDto,
  CouncilEventSheetRowDto,
  CouncilScreenDto,
  ListChapterCouncilEventsQueryDto,
  SaveCouncilEventDto,
  SetCouncilCheckInDto,
  ReadCouncilScreenDto,
  StartCouncilCheckInDto,
  TypedCouncilCheckInDto,
} from '../dtos/council-event.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * A council's calendar and who came (#8909, `council-events.md`). Everyone in
 * the council reads the events and each chapter's count; only
 * `council:calendar_manage` changes one, shows the code, or reads names.
 */
@ApiTags('Council events')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@Controller('council/events')
export class CouncilEventController {
  constructor(private readonly events: CouncilEventService) {}

  @Get()
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({ summary: "The council's events, newest first" })
  @ApiOkResponse({ type: [CouncilEventRowDto] })
  list(@CurrentChapterId() councilId: string): Promise<CouncilEventRowDto[]> {
    return this.events.list(councilId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: 'Make an event',
    description:
      "400 `council_event.times` when it ends before it starts, `council_event.need` when what each chapter sends isn't whole, `council_event.chapters` for a chapter that isn't in the council.",
  })
  @ApiCreatedResponse({ type: CouncilEventDetailDto })
  create(
    @CurrentChapterId() councilId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SaveCouncilEventDto,
  ): Promise<CouncilEventDetailDto> {
    return this.events.create(councilId, userId, dto);
  }

  @Get(':id')
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary: "An event, with each chapter's count",
    description: '404 `council_event.not_found`.',
  })
  @ApiOkResponse({ type: CouncilEventDetailDto })
  get(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CouncilEventDetailDto> {
    return this.events.get(councilId, id);
  }

  @Put(':id')
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: 'Change an event',
    description:
      'The same refusals as making one. 404 `council_event.not_found`.',
  })
  @ApiOkResponse({ type: CouncilEventDetailDto })
  change(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveCouncilEventDto,
  ): Promise<CouncilEventDetailDto> {
    return this.events.change(councilId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: 'Delete an event, and who came to it',
    description: '404 `council_event.not_found`.',
  })
  @ApiNoContentResponse()
  delete(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.events.delete(councilId, id);
  }

  @Put(':id/check-in')
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({ summary: 'Open or close check-in' })
  @ApiOkResponse({ type: CouncilEventDetailDto })
  setCheckIn(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetCouncilCheckInDto,
  ): Promise<CouncilEventDetailDto> {
    return this.events.setCheckIn(councilId, id, dto.open);
  }

  @Get(':id/links')
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: "The slide's link, and what the picture's code holds",
  })
  @ApiOkResponse({ type: CouncilEventLinksDto })
  links(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CouncilEventLinksDto> {
    return this.events.links(councilId, id);
  }

  @Get(':id/people')
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ThrottleExpensiveRead()
  @ApiOperation({ summary: 'The whole sign-in sheet, for Download' })
  @ApiOkResponse({ type: [CouncilEventSheetRowDto] })
  sheet(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CouncilEventSheetRowDto[]> {
    return this.events.sheet(councilId, id);
  }

  @Delete(':id/people/:personId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: 'Take a typed name off the sheet',
    description:
      '400 `council_event.not_typed` for one already gone, or someone on Frapp who scanned.',
  })
  @ApiNoContentResponse()
  removeTyped(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('personId', ParseUUIDPipe) personId: string,
  ): Promise<void> {
    return this.events.removeTyped(councilId, id, personId);
  }

  @Get(':id/chapters/:chapterId')
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: "One chapter's people at an event, and its semester so far",
  })
  @ApiOkResponse({ type: CouncilEventChapterDetailDto })
  chapter(
    @CurrentChapterId() councilId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
  ): Promise<CouncilEventChapterDetailDto> {
    return this.events.chapter(councilId, id, chapterId);
  }
}

/**
 * One of the council's chapters on its own page (#9148): its semester, by the
 * key that reads the names at each event.
 */
@ApiTags('Council events')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@TenantKinds('council')
@Controller('council/chapters')
export class CouncilChapterSemesterController {
  constructor(private readonly events: CouncilEventService) {}

  @Get(':chapterId/semester')
  @RequirePermissions(SystemPermissions.COUNCIL_CALENDAR_MANAGE)
  @ApiOperation({
    summary: 'What one chapter was asked to send, and sent, this semester',
    description:
      "Newest first. 404 `affiliation.not_found` for a chapter that isn't the council's.",
  })
  @ApiOkResponse({ type: [CouncilChapterEventDto] })
  semester(
    @CurrentChapterId() councilId: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
  ): Promise<CouncilChapterEventDto[]> {
    return this.events.chapterSemester(councilId, chapterId);
  }
}

/**
 * A chapter's side: its council's events, and who it sends (#8909,
 * `council-events.md` § In a chapter). Everyone reads them; whoever changes
 * the chapter's own events picks who goes.
 */
@ApiTags('Council events')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@FreeTier()
@Controller('council-events')
export class ChapterCouncilEventController {
  constructor(private readonly events: ChapterCouncilEventService) {}

  @Get()
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({ summary: "The chapter's councils' events, soonest first" })
  @ApiOkResponse({ type: [ChapterCouncilEventDto] })
  list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: ListChapterCouncilEventsQueryDto,
  ): Promise<ChapterCouncilEventDto[]> {
    return this.events.list(chapterId, userId, query.since);
  }

  @Get(':id')
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({
    summary: "A council's event: who's going, and who is here",
    description: '404 `council_event.not_found`.',
  })
  @ApiOkResponse({ type: ChapterCouncilEventDetailDto })
  get(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ChapterCouncilEventDetailDto> {
    return this.events.get(chapterId, userId, id);
  }

  @Put(':id/my-answer')
  @RequirePermissions(SystemPermissions.MEMBERS_VIEW)
  @ApiOperation({ summary: 'Say whether you, picked to go, can make it' })
  @ApiOkResponse({ type: ChapterCouncilEventDetailDto })
  answer(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnswerCouncilEventPickDto,
  ): Promise<ChapterCouncilEventDetailDto> {
    return this.events.answer(chapterId, userId, id, dto.cant);
  }

  @Post(':id/going')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ThrottleListTap()
  @ApiOperation({
    summary: "Pick who goes. The council doesn't see it",
    description: '400 `council_event.person` for someone not in the chapter.',
  })
  @ApiOkResponse({ type: ChapterCouncilEventDetailDto })
  addGoing(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddCouncilEventGoingDto,
  ): Promise<ChapterCouncilEventDetailDto> {
    return this.events.addGoing(chapterId, userId, id, dto.user_ids);
  }

  @Delete(':id/going/:userId')
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ThrottleListTap()
  @ApiOperation({ summary: "Take someone off who's going" })
  @ApiOkResponse({ type: ChapterCouncilEventDetailDto })
  removeGoing(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) person: string,
  ): Promise<ChapterCouncilEventDetailDto> {
    return this.events.removeGoing(chapterId, userId, id, person);
  }

  @Put(':id/roles')
  @RequirePermissions(SystemPermissions.EVENTS_UPDATE)
  @ApiOperation({
    summary: 'Choose who fills a role the event asks for',
    description:
      "Kept for the council's next event asking for it. 400 `council_event.role` for a role it doesn't ask for, `council_event.person` for someone not in the chapter.",
  })
  @ApiOkResponse({ type: ChapterCouncilEventDetailDto })
  chooseRole(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChooseCouncilEventRoleDto,
  ): Promise<ChapterCouncilEventDetailDto> {
    return this.events.chooseRole(
      chapterId,
      userId,
      id,
      dto.label,
      dto.user_id,
    );
  }
}

/**
 * The slide link's page: no account. The key is the credential, and it is
 * read by nobody who only scanned (#8909).
 */
@ApiTags('Council check-in')
@Controller('council-screens')
export class CouncilScreenController {
  constructor(private readonly checkIn: CouncilCheckInService) {}

  @Get(':key')
  @ApiOperation({
    summary: 'The code on the big screen, and which chapters are here',
    description:
      'Read every few seconds while it is up. 404 `council_event.not_found`.',
  })
  @ApiOkResponse({ type: CouncilScreenDto })
  get(
    @Param('key', ParseUUIDPipe) key: string,
    @Query() query: ReadCouncilScreenDto,
  ): Promise<CouncilScreenDto> {
    return this.checkIn.screen(key, query.opening === 'true');
  }
}

/** What a scan does, with an account or without one (#8909). */
@ApiTags('Council check-in')
@Controller('council-check-ins')
export class CouncilCheckInController {
  constructor(private readonly checkIn: CouncilCheckInService) {}

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ThrottleRoomScan()
  @ApiOperation({
    summary: 'Turn the scanned code into a pass, with no account needed',
    description:
      '400 `council_check_in.code` once the code has changed; 409 `council_check_in.closed`; 404 `council_event.not_found`.',
  })
  @ApiOkResponse({ type: CouncilCheckInStartDto })
  start(@Body() dto: StartCouncilCheckInDto): Promise<CouncilCheckInStartDto> {
    return this.checkIn.start(dto.event_id, dto.token);
  }

  @Post('typed')
  @HttpCode(HttpStatus.OK)
  @ThrottleRoomScan()
  @ApiOperation({
    summary: 'Check in with a name and a chapter, with no account',
    description:
      '400 `council_check_in.code` once the pass has run out, `council_check_in.chapter`, `council_check_in.name`; 409 `council_check_in.closed`.',
  })
  @ApiOkResponse({ type: CouncilCheckInDoneDto })
  typed(@Body() dto: TypedCouncilCheckInDto): Promise<CouncilCheckInDoneDto> {
    return this.checkIn.typed({
      eventId: dto.event_id,
      pass: dto.pass,
      name: dto.name,
      chapterId: dto.chapter_id,
      role: dto.role ?? null,
    });
  }

  @Post('mine')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(SupabaseAuthGuard)
  @UseInterceptors(AuthSyncInterceptor)
  @ApiOperation({
    summary: "Check in as yourself, for the event's chapter you're in",
    description:
      '`here` is null for someone in none of its chapters. The same refusals as `typed`.',
  })
  @ApiOkResponse({ type: CouncilCheckInMineDto })
  async mine(
    @CurrentUser('id') userId: string,
    @Body() dto: CouncilCheckInPassDto,
  ): Promise<CouncilCheckInMineDto> {
    return {
      here: await this.checkIn.mine(dto.event_id, dto.pass, userId),
    };
  }
}
