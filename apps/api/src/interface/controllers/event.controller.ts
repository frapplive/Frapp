import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { EventService } from '../../application/services/event.service';
import { EventChannelService } from '../../application/services/event-channel.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';
import {
  FeatureEvent,
  type FeatureEventInput,
} from '../decorators/feature-event.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentUser,
} from '../decorators/current-user.decorator';
import {
  AddEventAgendaItemDto,
  ChannelMeetingDto,
  CreateEventDto,
  CreateEventResponseDto,
  DeleteEventQueryDto,
  EventChannelReachDto,
  EventChannelReachQueryDto,
  EventDetailResponseDto,
  EventResponseDto,
  InviteToEventDto,
  ShareEventToChatDto,
  ShareEventToChatResponseDto,
  UpdateEventDto,
} from '../dtos/event.dto';
import { SystemPermissions } from '#domain/constants/permissions';
import { TIME_ZONE_HEADER } from '#domain/constants/time-zone-header';
import { VerifySessionLocally } from '../decorators/session-check.decorator';

@ApiTags('Events')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('events')
@Controller('events')
export class EventController {
  constructor(
    private readonly eventService: EventService,
    private readonly eventChannels: EventChannelService,
  ) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({ summary: 'List chapter events' })
  @ApiOkResponse({ type: [EventResponseDto] })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<EventResponseDto[]> {
    return this.eventService.findByChapter(chapterId, userId);
  }

  // Declared before `:id`, so the word is never read as an event's id.
  @Get('channel-meetings')
  @VerifySessionLocally()
  @ApiOperation({
    summary: "Each chat channel's next meeting, for the caller",
    description:
      "For every channel the caller can read that has one: the earliest event that hasn't ended, among the events that show in the channel and that the caller can read (#7689). An event shows in the channel it names (`shows_in_channel_id`), else in the one channel whose readers are exactly the people it invites. A channel with no such event is left out. One read for the whole chat.",
  })
  @ApiOkResponse({ type: [ChannelMeetingDto] })
  async channelMeetings(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<ChannelMeetingDto[]> {
    return this.eventChannels.nextMeetings(chapterId, userId);
  }

  @Get(':id')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'Get event by id' })
  @ApiOkResponse({ type: EventDetailResponseDto })
  async getOne(
    @CurrentChapterId() chapterId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() modules: Record<string, boolean> | null,
  ): Promise<EventDetailResponseDto> {
    const event = await this.eventService.findById(id, chapterId, userId);
    // Additive (#4808): whether check-in now needs the officer's code, so web
    // says to scan rather than offering a Check in the server refuses. Never
    // fails the read (`checkInNeedsCode`).
    const [checkInNeedsCode, powers] = await Promise.all([
      this.eventService.checkInNeedsCode(event, userId),
      // Who may take attendance and decide excuses (#7000), from the
      // server's one rule, so the client never copies it. Never fails the
      // read either (`organizerPowers`).
      this.eventService.organizerPowers(event, chapterId, userId, modules),
    ]);
    return { ...event, check_in_needs_code: checkInNeedsCode, ...powers };
  }

  @Post()
  @ThrottleFanOutWrite()
  @RequirePermissions(SystemPermissions.EVENTS_CREATE)
  @ApiOperation({ summary: 'Create an event' })
  @ApiCreatedResponse({ type: CreateEventResponseDto })
  // From the created parent row, where the server has applied its defaults
  // (`point_value` 10, `is_mandatory` false). A recurring create is one event.
  @FeatureEvent(
    'event-created',
    ({
      result,
    }: FeatureEventInput<CreateEventDto, CreateEventResponseDto>) => ({
      is_mandatory: result.is_mandatory,
      is_recurring: result.recurrence_rule != null,
      has_check_in_zone: result.check_in_zone != null,
      has_point_value: result.point_value > 0,
      posted_to_chat: result.card_posted === true,
    }),
  )
  async create(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') createdBy: string,
    @Body() dto: CreateEventDto,
    // A legacy repeat token keeps the wall clock of the device's zone (#4746).
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
  ) {
    await this.eventChannels.assertShowsIn(
      chapterId,
      createdBy,
      dto.shows_in_channel_id,
    );
    return this.eventService.create(
      {
        // Server-decided keys go last so they win the spread. With the DTO
        // spread last instead, adding a `chapter_id` property to CreateEventDto
        // would silently let a caller write into another chapter — the whitelist
        // pipe is what stops that today, and this ordering is what stops it if
        // the DTO ever changes.
        ...dto,
        chapter_id: chapterId,
        created_by: createdBy,
      },
      timeZone,
    );
  }

  @Post(':id/share')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: "Post an existing event's card into a chat channel",
    description:
      "The chat composer's event card (#8187). Any member who can read the event may share it; the card is sent as them, and channel access is checked as for any message. An all-day, time-TBD or calendar-only event is a 400, as on a create. An event that invites everyone posts the `kind:\"event\"` card: with `content`, the member's note is the message's text and the card says `content_is_label: false`; without, the text is the card's own line and it says `content_is_label: true`. An event that leaves anyone out posts its record mention instead (#8279): a text message whose first line is the event's address and whose next lines are the note, which each reader's client names only to someone the event shows itself to. A retry with the same `client_message_id` posts nothing new.",
  })
  @ApiCreatedResponse({ type: ShareEventToChatResponseDto })
  async share(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ShareEventToChatDto,
  ): Promise<ShareEventToChatResponseDto> {
    await this.eventService.shareToChat(id, chapterId, userId, {
      channel_id: dto.channel_id,
      client_message_id: dto.client_message_id,
      content: dto.content,
      mention_picks: dto.mention_picks,
    });
    return { card_posted: true };
  }

  @Get(':id/channel-reach')
  @ApiOperation({
    summary:
      'Who in a channel or DM an event leaves out, before it is shared there, and whether the caller may invite them. 404 when the caller can’t see the event or read the channel',
  })
  @ApiOkResponse({ type: EventChannelReachDto })
  async channelReach(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: EventChannelReachQueryDto,
  ): Promise<EventChannelReachDto> {
    return this.eventChannels.reach(chapterId, userId, id, query.channel_id);
  }

  // No `events:update` on the route, as on an edit: `invite` holds the
  // caller to `assertMayUpdate` with the lists it would write.
  @Post(':id/invite')
  @HttpCode(HttpStatus.OK)
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Invite members to an event one by one',
    description:
      "Invite from the chat composer (#8279): names `user_ids` on the event as optional or required, taking them off its other people lists. Held to the same rule as an edit that sends those lists (403 `event.requirements_officers_only` for a creator without `events:update` asking for required, and the rest as `PATCH /v1/events/{id}` answers); 404 when the caller can't see the event. The members newly named get the event's invite push.",
  })
  @ApiOkResponse({ type: EventResponseDto })
  async invite(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') actorId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InviteToEventDto,
  ) {
    return this.eventService.invite(
      id,
      chapterId,
      actorId,
      dto.user_ids,
      dto.as,
    );
  }

  // No `events:update` on the route: whoever made the event edits it too
  // (Paul, 2026-12-16), which a route permission can't say, so
  // `assertMayUpdate` decides.
  @Patch(':id')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: 'Update an event',
    description:
      "An `events:update` holder edits any event. Whoever made the event edits it too while they are still a member who can see it, but without `events:update` they can't change its points, whether everyone must come, the roles or people it requires, or turn on On the calendar only for an event with points or required for everyone (403 `event.requirements_officers_only`), or change or clear the channel it shows in (403 `event.shows_in_officers_only`). Once an officer has given the event (or, for `scope` series, the head or any meeting not yet begun) points or made people required, they also can't change who else is invited, On the calendar only, or a series' times (403 `event.officer_settings_locked`). Once attendance there has given study hours, a creator who doesn't hold `geofences:manage` can't change when it starts, its type, or turn on On the calendar only (403 `event.study_hours_locked`). Anyone else gets 403 `event.edit_not_yours`, the same for an event that isn't there or that they can't see.",
  })
  async update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') actorId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventDto,
    @Headers(TIME_ZONE_HEADER) timeZone: string | undefined,
  ) {
    // `scope` is a control flag, not a column. Split it off here so it can never
    // reach the repository's update payload as a stray field.
    const { scope, ...patch } = dto;
    await this.eventService.assertMayUpdate(
      id,
      chapterId,
      actorId,
      patch,
      scope,
    );
    await this.eventChannels.assertShowsIn(
      chapterId,
      actorId,
      patch.shows_in_channel_id,
    );
    return this.eventService.update(
      id,
      chapterId,
      patch,
      scope,
      actorId,
      timeZone,
    );
  }

  @Post(':id/agenda-items')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: "Add an item to a meeting's agenda",
    description:
      "Anyone who can read the event adds an item (#7689): the people it invites, and whoever can edit events. The item is stamped `added_by`, and `from_message` when it names a chat message the caller can read. Until the meeting starts it joins the agenda's own items; from the start, an editor's item goes to New business and anyone else gets `409 event.agenda_locked`; once it is over, `409 event.agenda_over`. An id the agenda already holds adds nothing. A full agenda is a 409. Answers the event as saved.",
  })
  @ApiCreatedResponse({ type: EventResponseDto })
  @FeatureEvent(
    'event-agenda-item-added',
    ({ body }: FeatureEventInput<AddEventAgendaItemDto, EventResponseDto>) => ({
      from_chat: body.from_message != null,
    }),
  )
  async addAgendaItem(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddEventAgendaItemDto,
  ): Promise<EventResponseDto> {
    return this.eventChannels.addAgendaItem(id, chapterId, userId, dto);
  }

  @Delete(':id/agenda-items/:itemId')
  @ThrottleFanOutWrite()
  @ApiOperation({
    summary: "Take an item off a meeting's agenda",
    description:
      "The member who added the item, or whoever can edit events (#7689). The agenda's own items lock at the meeting's start (`409 event.agenda_locked`). An item already gone changes nothing. Answers the event as saved.",
  })
  @ApiOkResponse({ type: EventResponseDto })
  async removeAgendaItem(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId') itemId: string,
  ): Promise<EventResponseDto> {
    return this.eventChannels.removeAgendaItem(id, chapterId, userId, itemId);
  }

  // No `events:delete` on the route, for the same reason as `update`.
  @Delete(':id')
  @ApiOperation({
    summary: 'Delete an event, or cancel a recurring series from now forward',
    description:
      "An `events:delete` holder deletes any event, and whoever made the event deletes it while they are still a member who can see it, unless an officer gave it (or, for `scope` series, any meeting the delete removes) points or made people required (403 `event.delete_officers_only`), or attendance there gave study hours and they don't hold `geofences:manage` (403 `event.delete_study_hours_locked`). Anyone else gets 403 `event.delete_not_yours`, the same for an event that isn't there or that they can't see.",
  })
  async delete(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') actorId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DeleteEventQueryDto,
  ) {
    await this.eventService.assertMayDelete(
      id,
      chapterId,
      actorId,
      query.scope,
    );
    await this.eventService.delete(id, chapterId, query.scope);
    return { success: true };
  }
}
