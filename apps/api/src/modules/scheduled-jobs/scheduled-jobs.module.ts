import { Module } from '@nestjs/common';
import { ChatReportEvidenceSweepService } from '../../application/workers/chat-report-evidence-sweep.service';
import { EventSweepService } from '../../application/workers/event-sweep.service';
import { FindTimeSweepService } from '../../application/workers/find-time-sweep.service';
import { PollExpirySweepService } from '../../application/workers/poll-expiry-sweep.service';
import { PushReceiptSweepService } from '../../application/workers/push-receipt-sweep.service';
import { ReminderDispatchService } from '../../application/workers/reminder-dispatch.service';
import { ReportRetentionSweepService } from '../../application/workers/report-retention-sweep.service';
import { RushFollowUpSweepService } from '../../application/workers/rush-follow-up-sweep.service';
import { SilentRecordingSweepService } from '../../application/workers/silent-recording-sweep.service';
import { StalePaletteSweepService } from '../../application/workers/stale-palette-sweep.service';
import { TaskReminderSweepService } from '../../application/workers/task-reminder-sweep.service';
import { SupabaseScheduledJobsRepository } from '../../infrastructure/supabase/repositories/supabase-scheduled-jobs.repository';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { AttendanceModule } from '../attendance/attendance.module';
import { NotificationModule } from '../notification/notification.module';
import { ChapterModule } from '../chapter/chapter.module';
import { ReportRetentionModule } from '../report-retention/report-retention.module';
import { PollModule } from '../poll/poll.module';
import { ChatModule } from '../chat/chat.module';
import { TaskModule } from '../task/task.module';
import { RbacModule } from '../rbac/rbac.module';
import { EventModule } from '../event/event.module';

/**
 * Scheduled workers for spec-required, time-triggered behavior that no user
 * action initiates. Runs in-process on the API against the already-registered
 * `ScheduleModule.forRoot()`, matching the in-process posture the chat workers
 * use.
 *
 * Unlike those workers, a `@Cron` handler fires on **every** replica rather
 * than following a single Realtime subscription, so multi-instance safety here
 * comes from the database rather than from the deployment topology: the
 * `scheduled_notification_dispatches` claim for the reminder sweeps, and a
 * compare-and-set write for the stale-palette sweep — see
 * `frapp-internal/services/scheduled-jobs.mdx`.
 *
 * One worker per feature, each in its own file, over one repository of
 * cross-chapter reads. `ReminderDispatchService` is the claim-then-send step
 * the event, task and recruitment reminders share.
 *
 * Imports `AttendanceModule` to reuse `markAutoAbsent` rather than restate its
 * eligibility rules, `NotificationModule` for the preference- and
 * quiet-hours-aware fanout, `ChapterModule` for `MEMBER_REPOSITORY`, used
 * to confirm a task's assigner still belongs to the chapter, and
 * `ReportRetentionModule` for the generated-report reaper, `PollModule`
 * for the `system_audit` expiry announcement (#404), and `ChatModule` for
 * `ChatReportService`, whose evidence sweep releases what a resolved chat
 * report held when the release at resolve time did not finish (#2481).
 * `TaskModule` for `TaskNoticeService`, whose assignment push each new copy of a
 * repeating task sends (#5119). `RbacModule` for `RbacService`, which checks
 * that the member a recruitment follow-up or stale alert names can still work
 * prospects (#5934). `EventModule` for `FindTimeEndingService`, which ends a
 * Find a time card whose answers are in (#9181).
 */
@Module({
  imports: [
    AttendanceModule,
    NotificationModule,
    ChapterModule,
    ReportRetentionModule,
    PollModule,
    ChatModule,
    TaskModule,
    RbacModule,
    EventModule,
  ],
  providers: [
    ChatReportEvidenceSweepService,
    EventSweepService,
    FindTimeSweepService,
    PollExpirySweepService,
    PushReceiptSweepService,
    ReminderDispatchService,
    ReportRetentionSweepService,
    RushFollowUpSweepService,
    SilentRecordingSweepService,
    StalePaletteSweepService,
    TaskReminderSweepService,
    {
      provide: SCHEDULED_JOBS_REPOSITORY,
      useClass: SupabaseScheduledJobsRepository,
    },
  ],
})
export class ScheduledJobsModule {}
