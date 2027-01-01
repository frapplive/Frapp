import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { CHECK_IN_GRACE_MINUTES } from '@repo/validation';
import { ReportedCron } from './reported-cron.decorator';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { dateKeyOf } from './sweep-clock';
import { AttendanceService } from '../services/attendance.service';
import { EventExcuseService } from '../services/event-excuse.service';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
  type SweepUpcomingEventRow,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { joinFacts } from '../services/push-copy';

/**
 * How far back the hourly auto-absent sweep reaches. Comfortably longer than
 * the sweep interval so a restart or a missed tick still closes out the
 * events it skipped, without re-walking history every hour.
 */
const AUTO_ABSENT_LOOKBACK_HOURS = 24;

/**
 * How far ahead of `start_time` a pre-event reminder goes out
 * (`spec/behavior/notifications.md`).
 *
 * The spec names 1hr / 30min / 15min as a per-member choice. No preference
 * column exists for that yet, so one fixed offset ships first and the toggle
 * is tracked separately — the sweep is written against this constant, not
 * against a literal, so adding the preference is a change of *source*, not a
 * rewrite.
 *
 * Unlike the lookback above, this is **not** slack. It is the width of
 * the sweep's whole window, and the window has no lookback at all: the lower
 * bound is `now`, so an event that has started is never notified about.
 *
 * Read that as the trade it is. A missed tick makes the reminder *later* but
 * still early — the copy reports the real remaining time, not this constant,
 * which is why `startsInPhrase` exists. But there are only six ticks per
 * event, and anything costing all six drops the reminder permanently: no
 * claim is written, so nothing retries. Lengthening this window buys
 * resilience and costs reminder precision; the two move together.
 *
 * The two ways to lose all six are not equally visible. A failing candidate
 * query logs `event-reminder sweep: event lookup failed` per tick from
 * `fetchAllPages` and reports it to Sentry — that is the alertable signal. A
 * worker that never ran logs nothing, and neither does a healthy tick with no
 * upcoming events, so `{sent: 0}` on its own distinguishes nothing.
 */
const EVENT_REMINDER_LEAD_MINUTES = 30;

/**
 * What an event does on the clock: reminds the members it requires shortly
 * before it starts, and marks the ones who never came absent once check-in
 * closes. A chapter with Events off gets neither, and an event that closes
 * while it is off marks nobody absent later either.
 *
 * Each sweep takes `now`, so its tests hold the clock. One event's bad data
 * never stops the rest: every step for one event is caught and reported.
 */
@Injectable()
export class EventSweepService {
  private readonly logger = new Logger(EventSweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly reminders: ReminderDispatchService,
    private readonly attendanceService: AttendanceService,
    private readonly eventExcuses: EventExcuseService,
  ) {}

  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleAutoAbsentSweep(): Promise<void> {
    await this.sweepAutoAbsent(new Date());
  }

  /**
   * Mark required non-attendees absent for every event whose grace period
   * closed since the last sweep.
   *
   * The cutoff is `now - grace`, the inverse of the window's close
   * (`checkInWindowBounds` in `@repo/validation`, which `markAutoAbsent`
   * enforces), so no candidate is ever rejected for being too early. A range
   * query needs the inverse, hence the shared constant rather than the helper.
   */
  async sweepAutoAbsent(now: Date): Promise<{ events: number }> {
    const graceMs = CHECK_IN_GRACE_MINUTES * 60 * 1000;
    const endedBefore = new Date(now.getTime() - graceMs);
    const endedAfter = new Date(
      now.getTime() - AUTO_ABSENT_LOOKBACK_HOURS * 60 * 60 * 1000,
    );

    const events = await this.repository.findEventsPendingAutoAbsent(
      endedAfter,
      endedBefore,
    );

    let processed = 0;
    for (const event of events) {
      // Claim first. markAutoAbsent is idempotent, so this is not needed for
      // correctness — it stops the same event being re-processed on all 24
      // ticks inside the lookback window, and stops replicas racing each
      // other on event_attendance's unique constraint.
      //
      // `endedOn` derives from the event row, never from `now`, so every tick
      // in the lookback window computes the same claim key.
      const endedOn = dateKeyOf(event.end_time);
      if (endedOn === null) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'auto-absent-sweep-invalid-end-time',
          message: `auto-absent sweep: event ${event.id} has no valid end_time; skipping it`,
        });
        continue;
      }

      try {
        const claimed = await this.repository.claimDispatch(
          event.chapter_id,
          'EVENT',
          event.id,
          'AUTO_ABSENT',
          endedOn,
        );
        if (!claimed) continue;
        // Nobody could check in. The claim stays, so the event is closed for
        // good: Events coming back on the next day marks nobody absent for it.
        if (event.events_off) continue;

        try {
          await this.attendanceService.markAutoAbsent(
            event.id,
            event.chapter_id,
          );
          processed += 1;
          // Once per event, under the same claim: excuses still pending at
          // the close of check-in get one reminder to their receiver (#3735).
          // Best-effort inside, so it never releases the claim.
          await this.eventExcuses.remindPending(event.id, event.chapter_id);
        } catch (error) {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'auto-absent-sweep-mark',
            message: `auto-absent sweep: event ${event.id} failed`,
            error,
          });
          // Release so the next tick retries rather than leaving the event
          // permanently unprocessed.
          await this.repository.releaseDispatch(
            event.chapter_id,
            'EVENT',
            event.id,
            'AUTO_ABSENT',
            endedOn,
          );
        }
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'auto-absent-sweep-claim',
          message: `auto-absent sweep: event ${event.id} could not be claimed`,
          error,
        });
      }
    }

    if (events.length > 0) {
      this.logger.log(
        `auto-absent sweep: processed ${processed}/${events.length} events`,
      );
    }
    return { events: processed };
  }

  /**
   * Five-minutely. The reminder's usefulness
   * is time-relative — a "starts in 30 minutes" nudge delivered on an hourly
   * tick would land anywhere from 30 down to 0 minutes out, which is the one
   * thing it must not do.
   */
  @ReportedCron(CronExpression.EVERY_5_MINUTES)
  async handleEventReminderSweep(): Promise<void> {
    await this.sweepEventReminders(new Date());
  }

  /**
   * Remind members about an event they are required at, shortly before it
   * starts (`spec/behavior/notifications.md`).
   *
   * The window is `(now, now + EVENT_REMINDER_LEAD_MINUTES]`. Its lower bound
   * is what makes this safe to run every five minutes: an event that has
   * already started falls out of the window, so a backed-up worker sends
   * nothing rather than a burst of "starting soon" pushes about events that
   * are already underway.
   *
   * Quiet hours and the member's `events` category preference are not handled
   * here — `NotificationService.notifyUser` applies both, and reminders send
   * at its default NORMAL priority precisely so they stay subject to them.
   */
  async sweepEventReminders(now: Date): Promise<{ sent: number }> {
    const startsBefore = new Date(
      now.getTime() + EVENT_REMINDER_LEAD_MINUTES * 60 * 1000,
    );

    const events = await this.repository.findEventsStartingBetween(
      now,
      startsBefore,
    );

    let sent = 0;
    for (const event of events) {
      try {
        if (await this.notifyEventStartingSoon(event, now)) sent += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'event-reminder-sweep-event',
          message: `event-reminder sweep: event ${event.id} failed`,
          error,
        });
      }
    }

    if (sent > 0) {
      // Events, not deliveries — one event fanned out to 200 members is 1
      // here. Named accordingly so the number is not read as a push count.
      this.logger.log(`event-reminder sweep: reminded ${sent} event(s)`);
    }
    return { sent };
  }

  /**
   * Audience comes from `AttendanceService.resolveRequiredMembers`, the same
   * call the auto-absent sweep makes, so a reminder can never reach someone a
   * role-targeted event is invisible to.
   *
   * **Resolved lazily, behind the claim.** Passing a thunk rather than an array
   * is what keeps the roster read off the five losing ticks: an event sits in
   * the window for six of them, only the first can send, and
   * `resolveRequiredMembers` is an unpaged read of every member in the chapter.
   * This is the ordering `sweepAutoAbsent` already argues for ("Claim first …
   * it stops the same event being re-processed on all 24 ticks"), and the
   * lazy-recipients seam is how a claim-first sweep keeps using
   * `claimAndNotify` instead of hand-rolling its own claim.
   *
   * An event with no required members therefore claims, resolves to nobody, and
   * releases — `claimAndNotify` already treats "delivered to zero" as a release,
   * so the claim does not outlive the tick and an event that gains its first
   * required member later in the window is still reminded about.
   *
   * **A reschedule re-arms it (#1550).** The claim key's date component is a
   * `date`, so a move within one UTC day would reuse the key. Two halves keep
   * that from suppressing the reminder for the new time:
   *
   * - The `events_release_reminder_claims` trigger deletes the claim when
   *   `start_time` changes, at the writer's commit, so the next tick claims
   *   for the new time.
   * - A tick that read the event before the move but claims after it would
   *   re-create the old-time claim the trigger had nothing to delete, so the
   *   time is read again once the claim is won. If it moved, the audience
   *   resolves to nobody, which releases the claim, and the next tick sends
   *   with the real time. It costs one single-row read per won claim, not
   *   per losing tick.
   */
  private async notifyEventStartingSoon(
    event: SweepUpcomingEventRow,
    now: Date,
  ): Promise<boolean> {
    // Derived from the event row, never from `now`, so every tick inside the
    // window computes the same claim key — the same discipline the
    // auto-absent sweep applies to `end_time`. A row without a valid one is
    // skipped, reported by the caller's per-event catch like any other
    // failure of this one event.
    const startsOn = dateKeyOf(event.start_time);
    if (startsOn === null) {
      throw new RangeError(`event ${event.id} has no valid start_time`);
    }

    return this.reminders.claimAndNotify({
      chapterId: event.chapter_id,
      entityType: 'EVENT',
      entityId: event.id,
      threshold: 'EVENT_REMINDER',
      dueDate: startsOn,
      recipients: async () => {
        const current = await this.repository.findEventStartTime(
          event.chapter_id,
          event.id,
        );
        if (
          current === null ||
          new Date(current).getTime() !== new Date(event.start_time).getTime()
        ) {
          return [];
        }
        const [required, excused] = await Promise.all([
          this.attendanceService.resolveRequiredMembers(
            event.chapter_id,
            event,
          ),
          // An approved excuse (#3735) means they aren't expected: a push
          // saying "Required" would contradict "You're excused". A pending
          // one may still be declined, so it keeps the reminder.
          this.attendanceService.excusedUserIds(event.chapter_id, event.id, [
            'APPROVED',
          ]),
        ]);
        return required
          .map((member) => member.user_id)
          .filter((userId) => !excused.has(userId));
      },
      // Named for the event, like every event push (notifications.md § What a
      // push says). Only required members get a reminder, so it says so.
      title: event.name,
      body: joinFacts(
        this.startsInPhrase(event.start_time, now),
        event.location?.trim(),
        'Required',
      ),
      category: 'events',
      target: { screen: 'events', eventId: event.id },
    });
  }

  /**
   * How far out the event actually is, not how far out the sweep aims to be.
   *
   * `EVENT_REMINDER_LEAD_MINUTES` is the width of the window, not the delivery
   * offset: a restarted worker, or an event created inside its own window,
   * enters the window already closer than the lead. Asserting the constant
   * would tell a member they have 30 minutes when they have five, and for a
   * mandatory event the cost of believing it is an auto-marked ABSENT.
   *
   * Rounds rather than truncates, so 29m40s reads "30 minutes" instead of "29".
   * The sub-minute case gets its own phrasing because "in 0 minutes" is worse
   * than useless.
   */
  private startsInPhrase(startTime: string, now: Date): string {
    const minutes = Math.round(
      (new Date(startTime).getTime() - now.getTime()) / 60_000,
    );
    if (minutes < 1) return 'Starting now';
    if (minutes === 1) return 'Starts in 1 minute';
    return `Starts in ${minutes} minutes`;
  }
}
