import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { addIsoDays } from '@repo/formatting';
import { ReportedCron } from './reported-cron.decorator';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { addDays, reminderDayKey, toDateKey } from './sweep-clock';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { NotificationService } from '../services/notification.service';
import { TaskNoticeService } from '../services/task-notice.service';
import { planNextCopy } from '../services/task-series-schedule';
import type { TaskSeries } from '#domain/entities';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
  type SweepTaskRow,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { formatDueDate } from '../services/push-copy';

/**
 * Repeating-task series one sweep run advances at most (#5119). Each costs a
 * membership read, an RPC and a push, so a run stays well inside its five
 * minutes; a larger backlog is taken up by the next run.
 */
const TASK_SERIES_PER_RUN = 200;

/** Reminder lead time. `spec/behavior/tasks.md` fixes this at 1 day for tasks. */
const DUE_SOON_LEAD_DAYS = 1;

/**
 * How long before a timed task's `due_at` its assignee is reminded: an hour
 * (Paul, 2026-11-17, #5279: reminding people "with like an hour left on
 * them"; two hours from #4003 until then). Close enough that the push reads
 * as "now's the time", still long enough to do a chore ("Take out the trash"
 * due at 9 PM nudges at 8). The day-based lead above doesn't fit a task due at
 * 9 AM, which a 9 AM daily sweep would remind about as it falls due.
 *
 * It is the window's width, not the delivery offset: a five-minute tick
 * first sees a task 55 to 60 minutes out, and one made inside its own window
 * is closer still, so the body says the time actually left (`dueInPhrase`).
 */
const TIMED_TASK_DUE_SOON_LEAD_MINUTES = 60;

/**
 * How recently an entity must have *become* overdue to still earn a
 * notification.
 *
 * Without this bound the first sweep after deploy would notify every member
 * holding any historically overdue task — the dispatch log makes
 * that a one-time blast rather than a loop, but a one-time blast is still the
 * wrong first impression of the feature.
 */
const OVERDUE_LOOKBACK_DAYS = 7;

/**
 * What a task does on the clock: reminds its assignee before it is due, tells
 * them and whoever assigned it once it is late, and makes the next copy of a
 * repeating one. None of it runs for a chapter with Tasks off; a repeating
 * task picks up at its next day when Tasks comes back on.
 *
 * Each sweep takes `now`, so its tests hold the clock. One task's bad data
 * never stops the rest: every step for one task is caught and reported.
 */
@Injectable()
export class TaskReminderSweepService {
  private readonly logger = new Logger(TaskReminderSweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly reminders: ReminderDispatchService,
    private readonly notificationService: NotificationService,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    private readonly taskNotices: TaskNoticeService,
  ) {}

  /**
   * Hourly, not at a fixed hour of the server's clock (#4788): each reminder
   * goes out in its recipient's own morning ({@link reminderDayKey}),
   * and members span zones, so every hour is someone's 9 AM.
   */
  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleTaskReminderSweep(): Promise<void> {
    await this.sweepTaskReminders(new Date());
  }

  /**
   * Five-minutely: a task due at a time of day is
   * reminded a couple of hours ahead and flagged overdue at that minute, which
   * a daily tick can't do.
   */
  @ReportedCron(CronExpression.EVERY_5_MINUTES)
  async handleTimedTaskReminderSweep(): Promise<void> {
    const now = new Date();
    // Repeating tasks' next copies first (#5119), so a copy made this tick
    // is in the reminder read below.
    await this.materializeDueTaskSeries(now);
    await this.sweepTimedTaskReminders(now);
  }

  /**
   * Notify assignees about tasks coming due, and assignee plus assigner about
   * tasks that have just gone overdue (`spec/behavior/tasks.md`).
   *
   * Timed by the assignee's zone (#4788): "today" is their date, and the push goes out in their morning.
   * The assigner of an overdue task hears at the same moment; one task is one
   * claim, so it cannot wait for a second zone's morning.
   */
  async sweepTaskReminders(now: Date): Promise<{ sent: number }> {
    const tasks = await this.repository.findIncompleteTasksDueBetween(
      toDateKey(addDays(now, -(OVERDUE_LOOKBACK_DAYS + 1))),
      toDateKey(addDays(now, DUE_SOON_LEAD_DAYS + 1)),
    );
    if (tasks.length === 0) return { sent: 0 };
    const zones = await this.notificationService.timeZonesFor(
      tasks.map((task) => task.assignee_id),
    );

    let sent = 0;
    for (const task of tasks) {
      try {
        const todayKey = reminderDayKey(
          now,
          zones.get(task.assignee_id) ?? null,
        );
        if (todayKey === null) continue;
        if (
          task.due_date > addIsoDays(todayKey, DUE_SOON_LEAD_DAYS) ||
          task.due_date < addIsoDays(todayKey, -OVERDUE_LOOKBACK_DAYS)
        ) {
          continue;
        }
        if (task.due_date >= todayKey) {
          if (await this.notifyTaskDueSoon(task, todayKey)) sent += 1;
        } else if (await this.notifyTaskOverdue(task)) {
          sent += 1;
        }
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-sweep-task',
          message: `task sweep: task ${task.id} failed`,
          error,
        });
      }
    }

    if (sent > 0) this.logger.log(`task sweep: sent ${sent} reminders`);
    return { sent };
  }

  /**
   * The same two reminders for tasks due at a time of day (#4003): due soon
   * inside {@link TIMED_TASK_DUE_SOON_LEAD_MINUTES} of `due_at`, overdue once
   * it has passed, within the same lookback. Claimed under the same keys as
   * the daily sweep's (`DUE_SOON` / `OVERDUE` on `due_date`), so each still
   * goes out at most once per task.
   */
  async sweepTimedTaskReminders(now: Date): Promise<{ sent: number }> {
    const tasks = await this.repository.findIncompleteTimedTasksDueBetween(
      addDays(now, -OVERDUE_LOOKBACK_DAYS),
      new Date(now.getTime() + TIMED_TASK_DUE_SOON_LEAD_MINUTES * 60_000),
    );

    let sent = 0;
    for (const task of tasks) {
      try {
        const dueAt = task.due_at ? new Date(task.due_at) : null;
        if (!dueAt || Number.isNaN(dueAt.getTime())) continue;
        if (dueAt.getTime() > now.getTime()) {
          if (await this.notifyTimedTaskDueSoon(task, dueAt, now)) sent += 1;
        } else if (await this.notifyTaskOverdue(task)) {
          sent += 1;
        }
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-sweep-task',
          message: `timed task sweep: task ${task.id} failed`,
          error,
        });
      }
    }

    if (sent > 0) this.logger.log(`timed task sweep: sent ${sent} reminders`);
    return { sent };
  }

  /**
   * Repeating tasks (#5119): for each live series whose latest copy is due,
   * make the next copy and push it to its assignee. One copy at a time: the
   * missed copy stays as it is (overdue, reminded as any task is), and days a
   * stopped sweep missed are skipped rather than made at once
   * (`planNextCopy`).
   *
   * - **Idempotent across instances.** The write is compare-and-set on the
   *   series' `next_due_date` under a row lock, backed by the unique
   *   `(series_id, occurrence_date)` key, so two instances racing make one
   *   copy and only the winner pushes.
   * - **Bounded.** At most {@link TASK_SERIES_PER_RUN} series a run; the
   *   rest wait five minutes.
   * - **An assignee who left** ends the series, and its creator hears why,
   *   when they are still in the chapter.
   */
  async materializeDueTaskSeries(now: Date): Promise<{ made: number }> {
    const due = await this.repository.findDueTaskSeries(
      now,
      TASK_SERIES_PER_RUN,
    );
    let made = 0;
    for (const series of due) {
      try {
        if (await this.advanceTaskSeries(series, now)) made += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-series-sweep',
          message: `task series sweep: series ${series.id} failed`,
          error,
        });
      }
    }
    if (made > 0) this.logger.log(`task series sweep: made ${made} copies`);
    return { made };
  }

  private async advanceTaskSeries(
    series: TaskSeries,
    now: Date,
  ): Promise<boolean> {
    const assignee = await this.memberRepo.findByUserAndChapter(
      series.assignee_id,
      series.chapter_id,
    );
    if (!assignee) {
      if (
        await this.repository.endTaskSeries(series.id, series.next_due_date)
      ) {
        await this.notifySeriesEnded(series);
      }
      return false;
    }

    const plan = planNextCopy(series, now);
    if (!plan) {
      // The rule ran out between copies (an UNTIL among skipped days).
      await this.repository.endTaskSeries(series.id, series.next_due_date);
      return false;
    }
    const copy = await this.repository.materializeTaskSeriesCopy({
      seriesId: series.id,
      expectedNext: series.next_due_date,
      expectedLatestDueAt: series.latest_due_at,
      occurrenceDate: plan.occurrenceDate,
      dueAt: plan.dueAt,
      latestDueAt: plan.latestDueAt,
      nextDueDate: plan.nextDueDate,
      end: plan.nextDueDate === null,
    });
    if (!copy) return false;
    await this.taskNotices.notifyAssigned(copy, series.created_by);
    return true;
  }

  /** Tell a series' creator it stopped because its assignee left. */
  private async notifySeriesEnded(series: TaskSeries): Promise<void> {
    if (series.created_by === series.assignee_id) return;
    const creator = await this.memberRepo.findByUserAndChapter(
      series.created_by,
      series.chapter_id,
    );
    if (!creator) return;
    try {
      await this.notificationService.notifyUser(
        series.created_by,
        series.chapter_id,
        {
          title: series.title,
          body: 'Stopped repeating: the person it was assigned to left the chapter.',
          priority: 'NORMAL',
          category: 'tasks',
          data: { target: { screen: 'tasks' } },
        },
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-series-sweep',
        message: `task series sweep: ended notice failed for series ${series.id}`,
        error,
      });
    }
  }

  private notifyTaskDueSoon(task: SweepTaskRow, todayKey: string) {
    const when = this.dueSoonPhrase(task.due_date, todayKey);
    return this.reminders.claimAndNotify({
      chapterId: task.chapter_id,
      entityType: 'TASK',
      entityId: task.id,
      threshold: 'DUE_SOON',
      dueDate: task.due_date,
      recipients: [task.assignee_id],
      title: task.title,
      body: `Task due ${when}`,
      category: 'tasks',
      target: { screen: 'tasks', taskId: task.id },
    });
  }

  /**
   * "tomorrow" for the normal lead time, "today" when a missed tick pushed the
   * reminder to the due date itself. The due-soon window spans both days so a
   * skipped sweep degrades to a late nudge instead of silence — but the copy
   * must not claim "tomorrow" for something due today.
   */
  private dueSoonPhrase(dueDate: string, todayKey: string): string {
    return dueDate === todayKey ? 'today' : 'tomorrow';
  }

  private notifyTimedTaskDueSoon(task: SweepTaskRow, dueAt: Date, now: Date) {
    return this.reminders.claimAndNotify({
      chapterId: task.chapter_id,
      entityType: 'TASK',
      entityId: task.id,
      threshold: 'DUE_SOON',
      dueDate: task.due_date,
      recipients: [task.assignee_id],
      title: task.title,
      body: this.dueInPhrase(dueAt, now),
      category: 'tasks',
      target: { screen: 'tasks', taskId: task.id },
    });
  }

  /**
   * How far out the task actually is, not the planned lead: a task
   * created inside its own window is closer than the lead.
   */
  private dueInPhrase(dueAt: Date, now: Date): string {
    const minutes = Math.round((dueAt.getTime() - now.getTime()) / 60_000);
    if (minutes < 1) return 'Task due now';
    if (minutes < 60) {
      return `Task due in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    }
    const hours = Math.round(minutes / 60);
    return `Task due in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }

  /**
   * Spec requires assignee *and* admin. The admin notified is the task's
   * `created_by` — the person who assigned it, and the one accountable for
   * chasing it — rather than a fan-out to every `tasks:manage` holder, which
   * would turn one overdue task into an unbounded notification burst.
   *
   * A self-assigned task collapses to a single notification.
   *
   * The assigner's membership is re-checked before they are notified. Removing
   * a member deletes their `chapter_members` row but leaves `tasks.created_by`
   * pointing at them, so an officer who graduated or was removed would
   * otherwise keep receiving that chapter's task titles — and accumulate
   * `notifications` rows scoped to a chapter they no longer belong to. The
   * assignee needs no such check: an unfinished task is their own record, and
   * `markAutoAbsent`-style membership churn does not reassign it.
   *
   * That check is resolved lazily, behind the claim (#5307): an overdue task
   * stays in the sweep's lookback for days, and only the first tick can send,
   * so reading the assigner's membership before claiming paid one
   * `chapter_members` read per tick per replica for nothing. A failed read is
   * a `warning`, as it was before: the claim is released and the task stays
   * in the lookback for days, so the next tick retries and nothing is lost.
   */
  private async notifyTaskOverdue(task: SweepTaskRow): Promise<boolean> {
    // A copy of a group task tells its following group once for the whole
    // group (#5473), under a claim keyed by the group, not once per copy.
    const groupFollowed = !!(task.followed_by && task.group_id);
    const sent = await this.reminders.claimAndNotify({
      chapterId: task.chapter_id,
      entityType: 'TASK',
      entityId: task.id,
      threshold: 'OVERDUE',
      dueDate: task.due_date,
      recipients: async () => {
        // The tier, role or group following a one-person task (#5473), read
        // now; its members get the same line. Never fails the claim: a
        // failed read reaches nobody and is reported.
        const followers = groupFollowed
          ? []
          : await this.taskNotices.followerRecipients(task, task.chapter_id);
        if (task.created_by === task.assignee_id) {
          return [task.assignee_id, ...followers];
        }
        const assigner = await this.memberRepo.findByUserAndChapter(
          task.created_by,
          task.chapter_id,
        );
        return assigner
          ? [task.assignee_id, task.created_by, ...followers]
          : [task.assignee_id, ...followers];
      },
      resolveFailureLevel: 'warning',
      title: task.title,
      body: `Task overdue · was due ${formatDueDate(task.due_date)}`,
      category: 'tasks',
      target: { screen: 'tasks', taskId: task.id },
    });
    if (groupFollowed && task.group_id) {
      await this.reminders.claimAndNotify({
        chapterId: task.chapter_id,
        entityType: 'TASK',
        entityId: task.group_id,
        threshold: 'OVERDUE',
        dueDate: task.due_date,
        recipients: () =>
          this.taskNotices.followerRecipients(task, task.chapter_id),
        resolveFailureLevel: 'warning',
        title: task.title,
        body: `Task overdue · was due ${formatDueDate(task.due_date)}`,
        category: 'tasks',
        target: { screen: 'tasks', taskId: task.id },
      });
    }
    return sent;
  }
}
