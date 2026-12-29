import { Module } from '@nestjs/common';
import { AiSuggestionChangeLogService } from '../../application/services/ai-suggestion-change-log.service';
import { AiSuggestionService } from '../../application/services/ai-suggestion.service';
import { AiSuggestionConsentListener } from '../../application/services/ai-suggestion-consent.listener';
import { AI_SUGGESTION_KIND_HANDLERS } from '../../application/services/ai-suggestion-kinds';
import { TaskSuggestionKind } from '../../application/services/ai-suggestion-task-kind';
import { NewEventSuggestionKind } from '../../application/services/ai-suggestion-new-event-kind';
import {
  AgendaItemsSuggestionKind,
  EventChangeSuggestionKind,
} from '../../application/services/ai-suggestion-event-edit-kinds';
import { PointsSuggestionKind } from '../../application/services/ai-suggestion-points-kind';
import { EventSuggestionKind } from '../../application/services/ai-suggestion-event-kind';
import {
  AI_SUGGESTION_SOURCE_ACCESS,
  ChannelSuggestionSource,
  EventSuggestionSource,
  MeetingSuggestionSource,
  RequestSuggestionSource,
  TaskSuggestionSource,
} from '../../application/services/ai-suggestion-sources';
import { AiSuggestionExpiryService } from '../../application/workers/ai-suggestion-expiry.service';
import { AiSuggestionController } from '../../interface/controllers/ai-suggestion.controller';
import { MeetingActionItemTasksController } from '../../interface/controllers/meeting-action-item-tasks.controller';
import { AiEnabledGuard } from '../../interface/guards/ai-enabled.guard';
import { SupabaseAiSuggestionRepository } from '../../infrastructure/supabase/repositories/supabase-ai-suggestion.repository';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { AI_SUGGESTION_REPOSITORY } from '#domain/repositories/ai-suggestion.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { RbacModule } from '../rbac/rbac.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { NotificationModule } from '../notification/notification.module';
import { TaskModule } from '../task/task.module';
import { PointsModule } from '../points/points.module';
import { EventModule } from '../event/event.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { AiConsentModule } from '../ai-consent/ai-consent.module';
import { MeetingModule } from '../meeting/meeting.module';
import { MeetingTaskSuggestionsService } from '../../application/services/meeting-task-suggestions.service';
import { MinutesMessagesService } from '../../application/services/minutes-messages.service';
import { MEETING_ACTION_ITEM_MESSAGE_REPOSITORY } from '#domain/repositories/meeting-action-item-message.repository.interface';
import { SupabaseMeetingActionItemMessageRepository } from '../../infrastructure/supabase/repositories/supabase-meeting-action-item-message.repository';
import { ChatModule } from '../chat/chat.module';
import { MinutesNextAgendaService } from '../../application/services/minutes-next-agenda.service';
import { LastYearSuggestionsService } from '../../application/services/last-year-suggestions.service';
import { LastYearSweepService } from '../../application/workers/last-year-sweep.service';
import { AiRunsModule } from '../ai-runs/ai-runs.module';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { EVENT_AGENDA_SUGGESTION_REPOSITORY } from '#domain/repositories/event-agenda-suggestion.repository.interface';
import { SupabaseEventAgendaSuggestionRepository } from '../../infrastructure/supabase/repositories/supabase-event-agenda-suggestion.repository';
import { MEETING_NEXT_AGENDA_ITEM_REPOSITORY } from '#domain/repositories/meeting-next-agenda-item.repository.interface';
import { SupabaseMeetingNextAgendaItemRepository } from '../../infrastructure/supabase/repositories/supabase-meeting-next-agenda-item.repository';
import { MEETING_ACTION_ITEM_TASK_REPOSITORY } from '#domain/repositories/meeting-action-item-task.repository.interface';
import { SupabaseMeetingActionItemTaskRepository } from '../../infrastructure/supabase/repositories/supabase-meeting-action-item-task.repository';

/**
 * AI suggestions (#4309). A new kind is a handler added to the kinds list; a
 * new source is an access checker added to the sources list (a source type
 * with none is shown to nobody).
 */
@Module({
  imports: [
    RbacModule,
    AnalyticsModule,
    NotificationModule,
    TaskModule,
    // A confirmed points change goes through the points service (#718).
    PointsModule,
    EventModule,
    ChannelAccessModule,
    // The read rule for minutes, and the moment minutes post (#4313).
    MeetingModule,
    // A No on the AI sheet takes the member's words out of suggestions.
    AiConsentModule,
    // The weekly "this time last year" check is a run of the queue (#3930).
    AiRunsModule,
    // Minutes' messages are sent as the officer who posts (2026-12-03).
    ChatModule,
  ],
  controllers: [AiSuggestionController, MeetingActionItemTasksController],
  providers: [
    AiSuggestionService,
    AiSuggestionChangeLogService,
    AiSuggestionConsentListener,
    AiSuggestionExpiryService,
    AiEnabledGuard,
    TaskSuggestionKind,
    NewEventSuggestionKind,
    AgendaItemsSuggestionKind,
    EventChangeSuggestionKind,
    PointsSuggestionKind,
    EventSuggestionKind,
    EventSuggestionSource,
    ChannelSuggestionSource,
    MeetingSuggestionSource,
    RequestSuggestionSource,
    TaskSuggestionSource,
    MeetingTaskSuggestionsService,
    MinutesMessagesService,
    MinutesNextAgendaService,
    LastYearSuggestionsService,
    LastYearSweepService,
    {
      provide: AI_SUGGESTION_KIND_HANDLERS,
      useFactory: (
        task: TaskSuggestionKind,
        event: EventSuggestionKind,
        points: PointsSuggestionKind,
        newEvent: NewEventSuggestionKind,
        agendaItems: AgendaItemsSuggestionKind,
        eventChange: EventChangeSuggestionKind,
      ) => [task, event, points, newEvent, agendaItems, eventChange],
      inject: [
        TaskSuggestionKind,
        EventSuggestionKind,
        PointsSuggestionKind,
        NewEventSuggestionKind,
        AgendaItemsSuggestionKind,
        EventChangeSuggestionKind,
      ],
    },
    {
      provide: AI_SUGGESTION_SOURCE_ACCESS,
      useFactory: (
        event: EventSuggestionSource,
        channel: ChannelSuggestionSource,
        meeting: MeetingSuggestionSource,
        task: TaskSuggestionSource,
        request: RequestSuggestionSource,
      ) => [event, channel, meeting, task, request],
      inject: [
        EventSuggestionSource,
        ChannelSuggestionSource,
        MeetingSuggestionSource,
        TaskSuggestionSource,
        RequestSuggestionSource,
      ],
    },
    {
      provide: AI_SUGGESTION_REPOSITORY,
      useClass: SupabaseAiSuggestionRepository,
    },
    // What earlier minutes sent to the next meeting's agenda (#5790), and
    // whether an officer already added an offered one (Undo).
    {
      provide: EVENT_AGENDA_SUGGESTION_REPOSITORY,
      useClass: SupabaseEventAgendaSuggestionRepository,
    },
    {
      provide: MEETING_NEXT_AGENDA_ITEM_REPOSITORY,
      useClass: SupabaseMeetingNextAgendaItemRepository,
    },
    // Action items made tasks from the minutes (#6062).
    {
      provide: MEETING_ACTION_ITEM_TASK_REPOSITORY,
      useClass: SupabaseMeetingActionItemTaskRepository,
    },
    // Action items sent as messages when their minutes posted (2026-12-03).
    {
      provide: MEETING_ACTION_ITEM_MESSAGE_REPOSITORY,
      useClass: SupabaseMeetingActionItemMessageRepository,
    },
    // The batch push reads the chapter's modules (a kind's module off means
    // nobody is told).
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    // The last-year check acts for the chapter's president.
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: ROLE_REPOSITORY, useClass: SupabaseRoleRepository },
  ],
  // The acting agent saves its proposals here (#718).
  // Report this reads one suggestion the reporter can see (#4315).
  // Ask reads the change log of its own cards (2026-12-01).
  exports: [
    AiSuggestionService,
    AiSuggestionChangeLogService,
    MeetingTaskSuggestionsService,
  ],
})
export class AiSuggestionModule {}
