import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiBadRequestResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ActivityService } from '../../application/services/activity.service';
import { ActivityGivenService } from '../../application/services/activity-given.service';
import type { ActivityGiven } from '../../application/services/activity-given.service';
import { ActivityNeedsYouService } from '../../application/services/activity-needs-you.service';
import type { NeedsYou } from '../../application/services/activity-needs-you.service';
import { ActivityLinkService } from '../../application/services/activity-link.service';
import type { ChannelLink } from '../../application/services/activity-link.service';
import type {
  ActivityNow,
  ActivityView,
} from '../../application/services/activity.service';
import {
  ActivityStandingService,
  acceptableWeekStart,
  defaultWeekStart,
} from '../../application/services/activity-standing.service';
import type { ActivityStanding } from '../../application/services/activity-standing.service';
import type { RequiredEventOfMember } from '../../application/services/required-events';
import { ActivityRecapService } from '../../application/services/activity-recap.service';
import type { ActivityRecap } from '../../application/services/activity-recap.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ActivityArchiveDto,
  ActivityDto,
  ActivityGivenDto,
  ActivityItemRefDto,
  ActivityNowDto,
  ActivityRecapDto,
  ActivityRecapQueryDto,
  ActivityStandingDto,
  RequiredEventDto,
  ActivityTaskItemGroupDto,
  ActivityTaskItemTaskDto,
  ActivityQueryDto,
  ActivityWeekQueryDto,
  ChannelLinkDto,
  ChannelLinksQueryDto,
  MarkActivityReadDto,
  NeedsYouDto,
  SetActivityLinkStateDto,
  SnoozeActivityItemDto,
} from '../dtos/activity.dto';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import { FreeTier } from '../decorators/subscription.decorator';

/**
 * The week a client named for the standing, refused when it names anything
 * but this week. The page's own read does not refuse it (`getActivity`).
 */
function weekStartOf(query: ActivityWeekQueryDto, now: Date): Date | undefined {
  const weekStart = query.week_start ? new Date(query.week_start) : undefined;
  if (weekStart && !acceptableWeekStart(weekStart, now)) {
    throw new BadRequestException(
      'week_start must be between eight days ago and a day from now',
    );
  }
  return weekStart;
}

// No `@RequireModule`: the page spans modules, so no one key gates it. Each
// section checks its own module and its own permission in the service, and a
// module that is off contributes nothing. `MEMBERS_VIEW` is the page's own
// gate; a section whose module asks for more (Backwork) checks that too.
@ApiTags('Activity')
@ApiBearerAuth()
// `made_by_you.task_items` refers to these by `$ref` (#5492).
@ApiExtraModels(ActivityTaskItemTaskDto, ActivityTaskItemGroupDto)
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@Controller('activity')
export class ActivityController {
  constructor(
    private readonly activityService: ActivityService,
    private readonly linkService: ActivityLinkService,
    private readonly standingService: ActivityStandingService,
    private readonly recapService: ActivityRecapService,
    private readonly givenService: ActivityGivenService,
    private readonly needsYouService: ActivityNeedsYouService,
  ) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Get what needs the caller and what they made',
    description:
      'The Activity page’s read (`spec/behavior/activity.md`). `week`: how much of the caller’s week is done, by kind, counted from `week_start`; a `week_start` more than eight days back or a day ahead is not refused but ignored, and `week.start` says which week was counted. `needs_you`: the caller’s open tasks, finished tasks they can confirm, service entries they can approve, open polls they can read and haven’t voted on, and open sign-up sheets, headcounts and forms from others that they haven’t answered (`cards`). `coming_up`: their upcoming events, with whether check-in is open. `made_by_you`: their poll cards, the events they made that invite them and have not closed, and the tasks they assigned (`task_items` counts a task for everyone once; `tasks` is each copy, for older builds). `links`: sign-up links (forms, sheets, booking pages) posted in the last 30 days in channels they can read that an officer has not left out of Activity, minus their own, blocked members’, removed ones and ones they marked Done or Hidden. A read-only aggregation: every row comes from its own module under that module’s rule for who may see it, a module the chapter has off contributes nothing, and a poll is listed only from a channel the caller can read in chat.',
  })
  @ApiOkResponse({ type: ActivityDto })
  @ApiBadRequestResponse({
    description: '`week_start` is not a date-time.',
  })
  async getActivity(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Query() query: ActivityQueryDto,
  ): Promise<ActivityView> {
    // A week the standing would refuse is not refused here: the service
    // counts the default week instead. This read is the whole page and the
    // tab's badge, and the client sends its own clock's week on every one, so
    // a phone with a wrong clock would otherwise lose everything it has to do
    // over a number at the top.
    return this.activityService.getActivity(chapterId, userId, enabledModules, {
      weekStart: query.week_start ? new Date(query.week_start) : undefined,
      now: new Date(),
      minutes: query.minutes === 'true',
      extensions: query.extensions === 'true',
    });
  }

  @Get('now')
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Get the events on right now for the caller',
    description:
      'The Now card on Chat, Activity and the event (`spec/behavior/activity.md` § Now). An event is on from when its check-in opens until its end, whether or not the caller checked in. Listed when it invites the caller and requires them, they checked in to it, or they made it, and every event on for a holder of `events:update`; never one the caller is excused from. The one they checked in to first, then the latest start, at most 5. Rows are the shape of `coming_up`. Its own small read, so a screen that shows only Now does not read the whole page. Empty while the chapter has Events off.',
  })
  @ApiOkResponse({ type: ActivityNowDto })
  async getNow(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
  ): Promise<ActivityNow> {
    return this.activityService.getNow(chapterId, userId, enabledModules, {
      now: new Date(),
    });
  }

  // Both kinds of tenant, and the free tier, as chat's own reminder routes: a
  // council's channels hold polls and reminders too.
  @Get('needs-you')
  @TenantKinds('chapter', 'council')
  @FreeTier()
  @VerifySessionLocally()
  @ApiOperation({
    summary: 'Get what waits on the caller in chat',
    description:
      'The chat half of Needs you on Channels (`spec/behavior/activity.md` § Needs you on Channels). `asks`: open polls, sign-up sheets, headcounts and forms from others, in channels the caller can read, that they haven’t answered; soonest to close first, those with no closing time last, at most 25. A card with no closing time is left out once it is 14 days old, and one the caller hid (`PUT /v1/activity/snoozes`) while that lasts. Polls are left out while the chapter has Polls off. `reminders`: the caller’s own message reminders, due ones newest first, then waiting ones soonest first. The caller’s tasks are not here; `GET /v1/tasks` serves them.',
  })
  @ApiOkResponse({ type: NeedsYouDto })
  async getNeedsYou(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
  ): Promise<NeedsYou> {
    return this.needsYouService.getNeedsYou(
      chapterId,
      userId,
      enabledModules,
      new Date(),
    );
  }

  /**
   * Kept only for the mobile builds already in the stores. The Archive
   * (#5127) was the legacy Activity page's, and was taken out with it (Paul,
   * 2026-12-18), so this always answers empty. The builds from 0.13.0 to
   * 0.19.0 open it from Activity (`useActivityArchive`); a 404 would fail
   * the shipped-contract check. Delete it once production's minimum mobile
   * version is above 0.19.0.
   */
  @Get('archive')
  @ApiOperation({
    summary: 'Deprecated: always empty (the Archive was taken out)',
    deprecated: true,
  })
  @ApiOkResponse({ type: ActivityArchiveDto })
  getArchive(): ActivityArchiveDto {
    return { events: [], tasks: [], polls: [], unavailable: [] };
  }

  @Get('given')
  @ApiOperation({
    summary: 'Get the tasks the caller gave out',
    description:
      'What the Calendar’s "Given by you" draws (`spec/behavior/activity.md` § Given by you): the tasks the caller gave to others that wait on a sign-off, the ones still open with how many are overdue, the caller’s own postings nobody has claimed, and how many were marked done since `week_start`. A task for everyone is one open row. Everything is empty unless the caller holds `tasks:manage`, and when the chapter has Tasks off.',
  })
  @ApiOkResponse({ type: ActivityGivenDto })
  @ApiBadRequestResponse({
    description: '`week_start` is more than eight days back or a day ahead.',
  })
  async getGiven(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Query() query: ActivityWeekQueryDto,
  ): Promise<ActivityGiven> {
    const now = new Date();
    return this.givenService.getGiven(chapterId, userId, enabledModules, {
      // The standing's week, and its default when the client names none.
      weekStart: weekStartOf(query, now) ?? defaultWeekStart(now),
    });
  }

  @Get('standing')
  @ApiOperation({
    summary: 'Get how the caller is doing this semester',
    description:
      'The standing at the top of the Activity page (`spec/behavior/activity.md` § Standing): the caller’s points this semester and their place on the board, the required events they attended, their approved and pending service hours this semester, and their study time this week. Each part is the caller’s own, read through the module that owns it; a module the chapter has off is served null, and a part that fails is served null and named in `unavailable`.',
  })
  @ApiOkResponse({ type: ActivityStandingDto })
  @ApiBadRequestResponse({
    description: '`week_start` is more than eight days back or a day ahead.',
  })
  async getStanding(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Query() query: ActivityWeekQueryDto,
  ): Promise<ActivityStanding> {
    const now = new Date();
    return this.standingService.getStanding(chapterId, userId, enabledModules, {
      weekStart: weekStartOf(query, now),
      now,
    });
  }

  @Get('required-events')
  @ApiOperation({
    summary: 'List the caller’s required events this semester',
    description:
      'The events that hold the caller to them since the semester began (or since they joined, if later), oldest first, each with their own mark (`spec/behavior/activity.md` § Required events). The list behind the standing’s `required_events` count, under the same rule, and what the Calendar’s Required filter shows: the ones still to come carry no mark, the ones that have closed say present, late, excused or absent. Empty when the chapter has Events off.',
  })
  @ApiOkResponse({ type: RequiredEventDto, isArray: true })
  async listRequiredEvents(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
  ): Promise<RequiredEventOfMember[]> {
    return this.standingService.listRequiredEvents(
      chapterId,
      userId,
      enabledModules,
      new Date(),
    );
  }

  @Get('recap')
  @ApiOperation({
    summary: 'Get what the caller did last week',
    description:
      'The weekly recap on the Activity page (`spec/behavior/activity.md` § Recap): the caller’s last finished week, the week before `week_start` (the start of their current week, as the standing reads it), from `last_week_start` and `first_day` when the client sends them. Events attended, their own tasks marked done, net points, service minutes logged and study minutes, each read through the module that owns it. A module the chapter has off is served null, and a part that fails is served null and named in `unavailable`. Its own read, apart from `GET /v1/activity`, so the page’s read carries none of it.',
  })
  @ApiOkResponse({ type: ActivityRecapDto })
  @ApiBadRequestResponse({
    description: '`week_start` is more than eight days back or a day ahead.',
  })
  async getRecap(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Query() query: ActivityRecapQueryDto,
  ): Promise<ActivityRecap> {
    const now = new Date();
    return this.recapService.getRecap(chapterId, userId, enabledModules, {
      weekStart: weekStartOf(query, now),
      lastWeekStart: query.last_week_start
        ? new Date(query.last_week_start)
        : undefined,
      firstDay: query.first_day,
      now,
    });
  }

  @Put('unread-since')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Begin the caller’s unread dots on Activity, if they haven’t begun',
    description:
      'A client that draws dots calls it when `GET /v1/activity` serves `unread_since: null`. From then, a row that appears is unread until the caller opens it; nothing older ever is, since no client could have recorded the caller’s opens of it. Idempotent: once set it never moves. `spec/behavior/activity.md` § Unread.',
  })
  @ApiNoContentResponse()
  async startUnread(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    await this.activityService.startUnread(chapterId, userId);
  }

  @Post('reads')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Record that the caller opened these items from Activity',
    description:
      'Clears their `unread` on `GET /v1/activity` until the item starts waiting on the caller again (a task they opened, then completed by its assignee, is unread again in their confirmations). Per member and idempotent; opening an item again moves its time. Opening an item anywhere else in Frapp doesn’t count. Nothing checks that the caller can see an item: a read is theirs alone and an item they can’t see is never served to them. `spec/behavior/activity.md` § Unread.',
  })
  @ApiNoContentResponse()
  async markRead(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: MarkActivityReadDto,
  ): Promise<void> {
    await this.activityService.markRead(chapterId, userId, dto.items);
  }

  // Hide in Needs you, so open to everyone `needs-you` is.
  @Put('snoozes')
  @TenantKinds('chapter', 'council')
  @FreeTier()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Snooze an item on the caller’s Activity until a time',
    description:
      'The row leaves the caller’s list and `needs_you_count` until `until`, then comes back, unread unless they open it again after that (`snoozed_until` on its row). Per member; snoozing again replaces the time. Like a read, nothing checks that the caller can see the item: a snooze is theirs alone and changes nothing anyone else sees. `spec/behavior/activity.md` § Snooze.',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    description: '`until` is not in the future, or is more than 90 days away.',
  })
  async snooze(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SnoozeActivityItemDto,
  ): Promise<void> {
    await this.activityService.snooze(
      chapterId,
      userId,
      { kind: dto.kind, item_id: dto.item_id },
      new Date(dto.until),
    );
  }

  @Delete('snoozes')
  @TenantKinds('chapter', 'council')
  @FreeTier()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Bring a snoozed item back on the caller’s Activity now',
    description: 'Idempotent. `spec/behavior/activity.md` § Snooze.',
  })
  @ApiNoContentResponse()
  async unsnooze(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() item: ActivityItemRefDto,
  ): Promise<void> {
    await this.activityService.unsnooze(chapterId, userId, {
      kind: item.kind,
      item_id: item.item_id,
    });
  }

  @Get('links')
  @ApiOperation({
    summary: 'List the sign-up links posted in one channel',
    description:
      'A channel’s own Links list (#5809, `spec/behavior/activity.md` § Links): every sign-up link still showing in the channel, newest first, at most 100, with no 30-day window (the index holds messages from about 2026-10-12 on). Unlike Activity’s `links`, it keeps the caller’s own links, the ones they marked Done or Hidden (with `state`), and links in a channel an officer left out of Activity. It leaves out links an officer removed and links from members the caller blocked. `unread` is always false and `snoozed_until` always null here: those are Activity’s, so a client takes a row’s dot from `GET /v1/activity`. 404 for a channel the caller can’t read, as for one that doesn’t exist.',
  })
  @ApiOkResponse({ type: ChannelLinkDto, isArray: true })
  @ApiNotFoundResponse({
    description: 'No such channel, or one the caller can’t read.',
  })
  async listChannelLinks(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: ChannelLinksQueryDto,
  ): Promise<ChannelLink[]> {
    return this.linkService.listForChannel(chapterId, userId, query.channel_id);
  }

  @Put('links/:id/state')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Mark a link on Activity Done or Hidden for the caller',
    description:
      'Per member, idempotent; either replaces the other. 404 for a link the caller can’t read (its channel isn’t in their chat list) as for one that doesn’t exist. `spec/behavior/activity.md` § Links.',
  })
  @ApiNoContentResponse()
  async setLinkState(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) linkId: string,
    @Body() dto: SetActivityLinkStateDto,
  ): Promise<void> {
    await this.linkService.setState(chapterId, userId, linkId, dto.state);
  }

  @Delete('links/:id/state')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Clear the caller’s Done or Hidden on a link, so it shows again',
    description:
      'Idempotent. 404 for a link the caller can’t read, as for one that doesn’t exist.',
  })
  @ApiNoContentResponse()
  async clearLinkState(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) linkId: string,
  ): Promise<void> {
    await this.linkService.clearState(chapterId, userId, linkId);
  }

  @Put('links/:id/removed')
  @HttpCode(204)
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary: 'Remove a link from everyone’s Activity (channels:manage)',
    description:
      'For a link that slipped through from a channel that should be left out of Activity. The message stays in chat. Idempotent.',
  })
  @ApiNoContentResponse()
  async removeLink(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) linkId: string,
  ): Promise<void> {
    await this.linkService.setRemoved(chapterId, linkId, userId);
  }

  @Delete('links/:id/removed')
  @HttpCode(204)
  @RequirePermissions(SystemPermissions.CHANNELS_MANAGE)
  @ApiOperation({
    summary:
      'Undo an officer’s remove, so a link shows on Activity again (channels:manage)',
  })
  @ApiNoContentResponse()
  async restoreLink(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) linkId: string,
  ): Promise<void> {
    await this.linkService.setRemoved(chapterId, linkId, null);
  }
}
