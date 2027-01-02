import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import {
  CustomThrottlerGuard,
  UNVERIFIED_BEARER_LIMIT,
  UNVERIFIED_BEARER_THROTTLER,
  UNVERIFIED_BEARER_TTL_MS,
} from './interface/guards/custom-throttler.guard';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { SupabaseModule } from './modules/supabase/supabase.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UserModule } from './modules/user/user.module';
import { MemberDeviceModule } from './modules/member-device/member-device.module';
import { BootstrapModule } from './modules/bootstrap/bootstrap.module';
import { ChapterModule } from './modules/chapter/chapter.module';
import { MemberModule } from './modules/member/member.module';
import { RbacModule } from './modules/rbac/rbac.module';
import { RoleEmailModule } from './modules/role-email/role-email.module';
import { InviteModule } from './modules/invite/invite.module';
import { InviteCardModule } from './modules/invite-card/invite-card.module';
import { EventModule } from './modules/event/event.module';
import { MeetingModule } from './modules/meeting/meeting.module';
import { FrappLinkModule } from './modules/frapp-link/frapp-link.module';
import { DesktopUpdateModule } from './modules/desktop-update/desktop-update.module';
import { MeetingDraftModule } from './modules/meeting/meeting-draft.module';
import { MeetingRecordingModule } from './modules/meeting/meeting-recording.module';
import { MeetingMinutesFileModule } from './modules/meeting/meeting-minutes-file.module';
import { MeetingMinutesRequestModule } from './modules/meeting/meeting-minutes-request.module';
import { MeetingNoMinutesModule } from './modules/meeting/meeting-no-minutes.module';
import { MeetingDateReminderModule } from './modules/meeting/meeting-date-reminder.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { PointsModule } from './modules/points/points.module';
import { BillingModule } from './modules/billing/billing.module';
import { FinancialInvoiceModule } from './modules/financial-invoice/financial-invoice.module';
import { BackworkModule } from './modules/backwork/backwork.module';
import { ChatModule } from './modules/chat/chat.module';
import { SchoolModule } from './modules/school/school.module';
import { CouncilModule } from './modules/council/council.module';
import { AffiliationModule } from './modules/affiliation/affiliation.module';
import { ServiceEntryModule } from './modules/service-entry/service-entry.module';
import { TaskModule } from './modules/task/task.module';
import { TenantModule } from './modules/tenant/tenant.module';
import { AiSuggestionModule } from './modules/ai-suggestion/ai-suggestion.module';
import { PledgeClassModule } from './modules/pledge-class/pledge-class.module';
import { HouseModule } from './modules/house/house.module';
import { ChapterSetupModule } from './modules/chapter-setup/chapter-setup.module';
import { ChapterGroupModule } from './modules/chapter-group/chapter-group.module';
import { PhotoAlbumModule } from './modules/photo-album/photo-album.module';
import { InterestFormModule } from './modules/interest-form/interest-form.module';
import { WaitlistModule } from './modules/waitlist/waitlist.module';
import { ChatTimeoutModule } from './modules/chat-timeout/chat-timeout.module';
import { RushModule } from './modules/rush/rush.module';
import { NotificationModule } from './modules/notification/notification.module';
import { StudyModule } from './modules/study/study.module';
import { SharedConversationModule } from './modules/shared-conversation/shared-conversation.module';
import { SuggestionModule } from './modules/suggestion/suggestion.module';
import { TeamReportModule } from './modules/team-report/team-report.module';
import { ChapterDocumentModule } from './modules/chapter-document/chapter-document.module';
import { PollModule } from './modules/poll/poll.module';
import { PredictionModule } from './modules/prediction/prediction.module';
import { SemesterRolloverModule } from './modules/semester-rollover/semester-rollover.module';
import { ReportModule } from './modules/report/report.module';
import { SearchModule } from './modules/search/search.module';
import { ActivityModule } from './modules/activity/activity.module';
import { BirthdayModule } from './modules/birthday/birthday.module';
import { GoalsModule } from './modules/goals/goals.module';
import { AiRunsModule } from './modules/ai-runs/ai-runs.module';
import { CorpusModule } from './modules/corpus/corpus.module';
import { ChapterConfigModule } from './modules/chapter-config/chapter-config.module';
import { ChapterDirectoryModule } from './modules/chapter-directory/chapter-directory.module';
import { ChatPushWorkerModule } from './modules/chat-push-worker/chat-push-worker.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { ScheduledJobsModule } from './modules/scheduled-jobs/scheduled-jobs.module';
import { DiscordLinkModule } from './modules/discord-link/discord-link.module';
import { ClientPolicyModule } from './modules/client-policy/client-policy.module';
import { AiModule } from './modules/ai/ai.module';
import { AiConsentModule } from './modules/ai-consent/ai-consent.module';
import { NewFrappPreviewModule } from './modules/new-frapp-preview/new-frapp-preview.module';
import { ReleaseRingModule } from './modules/release-ring/release-ring.module';
import { AskModule } from './modules/ask/ask.module';
import { AskPostModule } from './modules/ask-post/ask-post.module';
import { AskObserveModule } from './modules/ask-observe/ask-observe.module';
import { ActModule } from './modules/act/act.module';
import { AwaySummaryModule } from './modules/away-summary/away-summary.module';
import { ChatCatchUpModule } from './modules/chat-catch-up/chat-catch-up.module';
import { BackworkFillModule } from './modules/backwork-fill/backwork-fill.module';
import { BackworkSortModule } from './modules/backwork-sort/backwork-sort.module';
import { AiReportModule } from './modules/ai-report/ai-report.module';
import { ConnectedAppModule } from './modules/connected-app/connected-app.module';
import { CalendarFeedModule } from './modules/calendar-feed/calendar-feed.module';
import { GoogleCalendarModule } from './modules/google-calendar/google-calendar.module';
import { GoogleDriveModule } from './modules/google-drive/google-drive.module';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    // Transaction names on HTTP spans. Does not replace AllExceptionsFilter —
    // 5xx still go through toReportableError, and 401/403/429 stay
    // security_event records. SentryGlobalFilter is deliberately not
    // registered (it would capture a non-Error throwable raw and
    // double-report every 5xx).
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      { name: 'read', ttl: 60_000, limit: 100 },
      { name: 'write', ttl: 60_000, limit: 30 },
      // One counter per address across every route, for requests whose
      // bearer token did not verify; the guard keeps it off all others.
      {
        name: UNVERIFIED_BEARER_THROTTLER,
        ttl: UNVERIFIED_BEARER_TTL_MS,
        limit: UNVERIFIED_BEARER_LIMIT,
      },
    ]),
    ScheduleModule.forRoot(),
    SupabaseModule,
    HealthModule,
    AuthModule,
    UserModule,
    MemberDeviceModule,
    ChapterModule,
    MemberModule,
    RbacModule,
    RoleEmailModule,
    InviteModule,
    InviteCardModule,
    EventModule,
    MeetingModule,
    AttendanceModule,
    PointsModule,
    BillingModule,
    FinancialInvoiceModule,
    BackworkModule,
    ChatModule,
    SchoolModule,
    ServiceEntryModule,
    TaskModule,
    TenantModule,
    AiSuggestionModule,
    PledgeClassModule,
    // The house of rooms' read (#6559).
    HouseModule,
    ChapterGroupModule,
    // Photos (#6263).
    PhotoAlbumModule,
    // Chat timeouts (#6006).
    ChatTimeoutModule,
    RushModule,
    InterestFormModule,
    // The marketing site's chapter waitlist (#7520).
    WaitlistModule,
    NotificationModule,
    StudyModule,
    SuggestionModule,
    ChapterDocumentModule,
    // Names the records tasks' and events' attachments point at.
    FrappLinkModule,
    // Where the desktop app looks for updates.
    DesktopUpdateModule,
    PollModule,
    PredictionModule,
    SemesterRolloverModule,
    ReportModule,
    SearchModule,
    ActivityModule,
    BirthdayModule,
    GoalsModule,
    AiRunsModule,
    CorpusModule,
    ChapterConfigModule,
    ChapterDirectoryModule,
    ChatPushWorkerModule,
    AnalyticsModule,
    ScheduledJobsModule,
    DiscordLinkModule,
    ClientPolicyModule,
    AiModule,
    AiConsentModule,
    NewFrappPreviewModule,
    ReleaseRingModule,
    AskModule,
    AskPostModule,
    AskObserveModule,
    ActModule,
    AwaySummaryModule,
    ChatCatchUpModule,
    BackworkFillModule,
    BackworkSortModule,
    AiReportModule,
    CalendarFeedModule,
    ConnectedAppModule,
    GoogleCalendarModule,
    GoogleDriveModule,
    // After the AI modules it imports, so their routes keep their place in
    // the exported contract.
    MeetingDraftModule,
    MeetingRecordingModule,
    MeetingMinutesFileModule,
    MeetingMinutesRequestModule,
    MeetingNoMinutesModule,
    MeetingDateReminderModule,
    // Last, so its routes append to the exported contract (#5974).
    AffiliationModule,
    CouncilModule,
    // The setup checklist's read (#6563).
    ChapterSetupModule,
    SharedConversationModule,
    TeamReportModule,
    // After every module whose routes it stands in for, so their routes keep
    // their place in the exported contract.
    BootstrapModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: CustomThrottlerGuard,
    },
  ],
})
export class AppModule {}
