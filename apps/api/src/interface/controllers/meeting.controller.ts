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
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  MeetingService,
  type MeetingView,
} from '../../application/services/meeting.service';
import { ChatCardService } from '../../application/services/chat-card.service';
import type { MeetingWithoutTranscript } from '#domain/entities/meeting.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { RequireModule } from '../decorators/module.decorator';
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
  ListMeetingsQueryDto,
  MeetingDto,
  MinutesReadersDto,
  MeetingListItemDto,
  MeetingLiveRecordingDto,
  LiveRecordingBeatDto,
  MeetingSummaryDto,
  MeetingTemplateDto,
  PostMeetingDto,
  StartMeetingDto,
  UpdateMeetingDto,
  LinkMeetingEventDto,
} from '../dtos/meeting.dto';
import { SendMinutesDto, SendMinutesResultDto } from '../dtos/chat.dto';
import { VerifySessionLocally } from '../decorators/session-check.decorator';
import { ThrottleFanOutWrite } from '../decorators/throttle-profiles.decorator';

function summaryOf(meeting: MeetingWithoutTranscript): MeetingSummaryDto {
  return {
    id: meeting.id,
    event_id: meeting.event_id,
    event_name: meeting.event_name,
    event_start_time: meeting.event_start_time,
    meeting_type: meeting.meeting_type,
    other_label: meeting.other_label,
    status: meeting.status,
    created_by: meeting.created_by,
    posted_at: meeting.posted_at,
    updated_at: meeting.updated_at,
  };
}

const NO_FACTS = {
  series_key: null,
  series_rule: null,
  decision_count: 0,
  action_item_count: 0,
  recorded: false,
  gist: null,
  in_short: [],
  decided: [],
  event_type_id: null,
  event_timing: null,
  event_start_date: null,
  event_end_date: null,
  started: false,
  recording_by: null,
};

function dtoOf(view: MeetingView): MeetingDto {
  return {
    ...summaryOf(view.meeting),
    event_end_time: view.event_end_time,
    content: view.content,
    sections: view.sections,
    attendees: view.attendees,
    updated_by: view.meeting.updated_by,
    posted_by: view.meeting.posted_by,
    created_at: view.meeting.created_at,
    transcript:
      (view.reads_whole_transcript
        ? view.meeting.whole_transcript
        : view.meeting.transcript) ?? null,
    readers_added: view.meeting.readers_added ?? null,
    can_edit: view.can_edit,
    can_delete: view.can_delete,
  };
}

/**
 * Meeting minutes written by hand (`spec/behavior/meetings.md`, #4312). No
 * route here calls a model. Who may read and change which minutes is the
 * service's rule; the guards only say who may reach the routes at all.
 */
@ApiTags('Meetings')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@RequireModule('meetings')
@Controller('meetings')
export class MeetingController {
  constructor(
    private readonly meetings: MeetingService,
    // Send to a channel (#7285): the minutes are read here, under their own
    // rule, and the card is sent through the channel's.
    private readonly chatCards: ChatCardService,
  ) {}

  @Get()
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'Minutes the caller may read, newest meeting first: posted ones whose event invites them, and their own drafts',
  })
  @ApiOkResponse({ type: MeetingListItemDto, isArray: true })
  async list(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Query() query: ListMeetingsQueryDto,
  ): Promise<MeetingListItemDto[]> {
    const { rows, facts } = await this.meetings.listWithFacts(
      chapterId,
      userId,
      query.event_id,
    );
    return rows.map((row) => ({
      ...summaryOf(row),
      ...(facts.get(row.id) ?? NO_FACTS),
    }));
  }

  @Get('live-recordings')
  @VerifySessionLocally()
  @ApiOperation({
    summary:
      'Meetings a phone is recording right now, whose events the caller can see: who is recording, since when, and the event',
  })
  @ApiOkResponse({ type: MeetingLiveRecordingDto, isArray: true })
  async liveRecordings(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<MeetingLiveRecordingDto[]> {
    return this.meetings.liveRecordingsVisibleTo(chapterId, userId);
  }

  @Get('template')
  @ApiOperation({ summary: 'The sections the chapter’s minutes show' })
  @ApiOkResponse({ type: MeetingTemplateDto })
  async getTemplate(
    @CurrentChapterId() chapterId: string,
  ): Promise<MeetingTemplateDto> {
    return { sections: await this.meetings.getTemplate(chapterId) };
  }

  @Put('template')
  @RequirePermissions(SystemPermissions.CHAPTER_CONFIG_MANAGE)
  @ApiOperation({ summary: 'Choose the sections the chapter’s minutes show' })
  @ApiOkResponse({ type: MeetingTemplateDto })
  async setTemplate(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: MeetingTemplateDto,
  ): Promise<MeetingTemplateDto> {
    return {
      sections: await this.meetings.setTemplate(
        chapterId,
        userId,
        dto.sections,
      ),
    };
  }

  @Get(':id')
  @VerifySessionLocally()
  @ApiOperation({ summary: 'One meeting’s minutes' })
  @ApiOkResponse({ type: MeetingDto })
  async getOne(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MeetingDto> {
    return dtoOf(await this.meetings.get(chapterId, id, userId));
  }

  @Get(':id/readers')
  @ApiOperation({
    summary:
      'Who can read these minutes (#7889): the members the meeting invites who pass the lists of the Documents folder they are filed in, or the readers they add, with each group the Readers picker shows. For whoever may read them (a draft: its author and `meetings:edit`)',
  })
  @ApiOkResponse({ type: MinutesReadersDto })
  readers(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MinutesReadersDto> {
    return this.meetings.readers(chapterId, id, userId);
  }

  @Post()
  @RequirePermissions(SystemPermissions.MEETINGS_RECORD)
  @ApiOperation({
    summary:
      'Start minutes for a meeting’s event, for a meeting not on the calendar (new_event), or with no meeting yet (neither). 409 `meeting.already_started` names the minutes that exist',
  })
  @ApiCreatedResponse({ type: MeetingDto })
  @FeatureEvent(
    'meeting-started',
    ({ body, result }: FeatureEventInput<StartMeetingDto, MeetingDto>) => ({
      meeting_type: result.meeting_type,
      from_new_event: !!body?.new_event,
    }),
  )
  async start(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: StartMeetingDto,
  ): Promise<MeetingDto> {
    return dtoOf(await this.meetings.start(chapterId, userId, dto));
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Save minutes: their author, or someone who can edit any minutes. 409 `meeting.stale` when someone saved since',
  })
  @ApiOkResponse({ type: MeetingDto })
  async update(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMeetingDto,
  ): Promise<MeetingDto> {
    return dtoOf(await this.meetings.update(chapterId, id, userId, dto));
  }

  @Post(':id/post')
  // Posting tells every invited member and can send messages in the
  // poster's name: a fan-out, throttled like one.
  @ThrottleFanOutWrite()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Post minutes to the members their event invites, who are each told once. With `create_tasks`, each action item that names someone becomes a task as they post, when the poster holds `tasks:manage` and Tasks is on (#6449); otherwise, and for an item nobody is named for, posting makes no task. With `send_messages`, each action item with a `tell` is first sent as a message from the poster (a direct message or a channel post) instead of becoming a task',
  })
  @ApiOkResponse({ type: MeetingDto })
  @FeatureEvent(
    'meeting-posted',
    ({ result }: FeatureEventInput<PostMeetingDto, MeetingDto>) => ({
      meeting_type: result.meeting_type,
      has_decisions: result.content.decisions.length > 0,
      has_action_items: result.content.action_items.length > 0,
    }),
  )
  async post(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PostMeetingDto,
  ): Promise<MeetingDto> {
    return dtoOf(
      await this.meetings.post(chapterId, id, userId, dto.expected_updated_at, {
        ...(dto.create_tasks === true ? { tasks: { enabledModules } } : {}),
        ...(dto.send_messages === true ? { messages: true as const } : {}),
      }),
    );
  }

  /**
   * Send posted minutes to a channel or DM as a card (#7285,
   * `spec/behavior/meetings.md` § Sending minutes to a channel): the
   * meeting's name and day and a link, never the minutes' words. A draft, a
   * missing id and minutes the sender can't read are all 404; the channel
   * must be one the sender may post in (404 / 403 as a send). A retry with
   * the same `client_message_id` answers the message already sent.
   */
  @Post(':id/send')
  @ApiOperation({
    summary:
      'Send posted minutes to a channel or DM as a card with the meeting’s name and day (idempotent on client_message_id)',
  })
  @ApiCreatedResponse({ type: SendMinutesResultDto })
  @FeatureEvent(
    'minutes-sent-to-channel',
    ({ result }: FeatureEventInput<SendMinutesDto, SendMinutesResultDto>) =>
      result.deduplicated
        ? null
        : {
            has_note:
              (result.payload as { content_is_label?: unknown } | null)
                ?.content_is_label !== true,
          },
  )
  async send(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMinutesDto,
  ) {
    const card = await this.meetings.channelCardFor(chapterId, id, userId);
    return this.chatCards.sendMinutesCard({
      card,
      chapter_id: chapterId,
      sender_id: userId,
      channel_id: dto.channel_id,
      content: dto.content,
      client_message_id: dto.client_message_id,
      mention_picks: dto.mention_picks,
    });
  }

  // No permission of its own: whoever may edit the minutes links them (the
  // author of minutes started with no meeting, or a `meetings:edit` holder),
  // and the service decides (`editable`). A new_event also needs
  // `meetings:record` or `events:create`, checked where it is made.
  @Post(':id/event')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Link minutes that have no event (started with no meeting, or whose event was deleted) to one, or make one after the fact (new_event). 409 `meeting.event_linked` when they have one, `meeting.already_started` when that event has minutes',
  })
  @ApiOkResponse({ type: MeetingDto })
  async linkEvent(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkMeetingEventDto,
  ): Promise<MeetingDto> {
    return dtoOf(await this.meetings.linkEvent(chapterId, id, userId, dto));
  }

  // Like linking it, the service decides: the author, or a `meetings:edit`
  // holder.
  @Delete(':id/event')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Undo linking these minutes to an event, just after linking them: they go back to no event, and an event the link made is deleted. 409 `meeting.link_settled` once it is too late',
  })
  @ApiOkResponse({ type: MeetingDto })
  async unlinkEvent(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MeetingDto> {
    return dtoOf(await this.meetings.unlinkEvent(chapterId, id, userId));
  }

  @Put(':id/live-recording')
  @HttpCode(HttpStatus.NO_CONTENT)
  // Whoever may record the minutes, as the recording routes ask.
  @RequirePermissions(SystemPermissions.MEETINGS_RECORD)
  @ApiOperation({
    summary:
      'The caller’s phone is recording these minutes: sent when it starts and every minute while it records, so lists can say who is recording',
  })
  // Optional: a phone built before it sends none (#8045 step 4).
  @ApiBody({ type: LiveRecordingBeatDto, required: false })
  @ApiNoContentResponse()
  async markLiveRecording(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LiveRecordingBeatDto = {},
  ): Promise<void> {
    await this.meetings.markLiveRecording(
      chapterId,
      id,
      userId,
      dto?.watched === true,
    );
  }

  @Delete(':id/live-recording')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'The caller’s phone stopped recording these minutes',
  })
  @ApiNoContentResponse()
  async clearLiveRecording(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.meetings.clearLiveRecording(chapterId, id, userId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete minutes: someone who can delete minutes, or the author of an unposted draft. Whoever deleted them can bring them back just after (`POST /meetings/{id}/restore`)',
  })
  @ApiNoContentResponse()
  @FeatureEvent('meeting-deleted')
  async delete(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.meetings.delete(chapterId, id, userId);
  }

  // Like deleting them, the service decides: whoever deleted these.
  @Post(':id/restore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Undo deleting minutes, just after deleting them: they come back as they were, with their recording, notes and file. 409 `meeting.delete_settled` once it is too late, `meeting.already_started` when their meeting has new minutes',
  })
  @ApiNoContentResponse()
  @FeatureEvent('meeting-restored')
  async restore(
    @CurrentChapterId() chapterId: string,
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.meetings.restore(chapterId, id, userId);
  }
}
