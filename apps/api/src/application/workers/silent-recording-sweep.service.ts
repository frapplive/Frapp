import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  NotificationService,
  type NotifyPayload,
} from '../services/notification.service';
import { LIVE_RECORDING_STALE_MS } from '#domain/entities';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
  type SilentLiveRecordingRow,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** The most silent recordings told in one minute's sweep. */
const SILENT_RECORDINGS_PER_SWEEP = 200;

/**
 * A silence older than this is no longer told: a row a phone left behind
 * (killed, or stopped with no connection) is not news a day later, and old
 * rows never crowd out a fresh lapse.
 */
const SILENT_RECORDING_TOLD_WITHIN_MS = 15 * 60_000;

/**
 * The push to a member whose recording phone stopped beating without ending
 * the recording (#8045): iOS suspended Frapp, a call took the microphone,
 * the phone died or lost signal. "May have": the server can't tell a
 * stopped recorder from a phone with no signal. It opens the meeting's page,
 * which holds the recorder. `admin`, like "Minutes drafted": it answers
 * something the member started, so it has no switch. NORMAL, so quiet hours
 * hold.
 */
export function recordingSilentNotification(
  row: Pick<SilentLiveRecordingRow, 'meeting_id' | 'event_id' | 'event_name'>,
): NotifyPayload {
  const name = row.event_name.trim() || 'your meeting';
  return {
    priority: 'NORMAL',
    category: 'admin',
    data: {
      target: row.event_id
        ? { screen: 'events', eventId: row.event_id }
        : { screen: 'events', meetingId: row.meeting_id },
    },
    title: 'Recording may have stopped',
    body: `Frapp stopped hearing from your recording of ${name}. Open it to check.`,
  };
}

/** Tells a member that the phone recording their meeting went silent (#8045). */
@Injectable()
export class SilentRecordingSweepService {
  private readonly logger = new Logger(SilentRecordingSweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly notificationService: NotificationService,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
  ) {}

  /**
   * Every minute: a phone beats once a minute while it records, so a lapse
   * past `LIVE_RECORDING_STALE_MS` is told within a minute of it (#8045).
   */
  @ReportedCron(CronExpression.EVERY_MINUTE)
  async handleSilentRecordingSweep(): Promise<void> {
    await this.sweepSilentRecordings(new Date());
  }

  /**
   * Tells each member whose recording phone has gone silent (#8045): its row
   * in `meeting_live_recordings` is watched (an iPhone beating while it
   * records, whose beats only stop when Frapp does), has had no beat for
   * `LIVE_RECORDING_STALE_MS`, at most `SILENT_RECORDING_TOLD_WITHIN_MS`
   * ago, and nothing took it away, which a stop does. A member no longer in
   * the chapter is not told. One push per lapse: the row
   * is claimed (`told_paused_at`) before the push, so a second replica or
   * the next minute's sweep sends nothing, and a fresh beat makes the next
   * lapse tellable again. A push that fails is not sent again: this is a
   * nudge, and the phone's own notice may already have said it.
   */
  async sweepSilentRecordings(now: Date): Promise<{ told: number }> {
    const rows = await this.repository.findSilentLiveRecordings(
      new Date(now.getTime() - LIVE_RECORDING_STALE_MS).toISOString(),
      new Date(now.getTime() - SILENT_RECORDING_TOLD_WITHIN_MS).toISOString(),
      SILENT_RECORDINGS_PER_SWEEP,
    );
    let told = 0;
    for (const row of rows) {
      try {
        // Removed from the chapter mid-meeting: their beats and their stop
        // are refused from then on, so the silence is not news to them.
        const member = await this.memberRepo.findByUserAndChapter(
          row.user_id,
          row.chapter_id,
        );
        if (!member) continue;
        const claimed = await this.repository.claimSilentLiveRecording(
          row,
          now.toISOString(),
        );
        if (!claimed) continue;
        await this.notificationService.notifyUser(
          row.user_id,
          row.chapter_id,
          recordingSilentNotification(row),
        );
        told += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'silent-recording-sweep',
          message: `silent-recording sweep: meeting ${row.meeting_id} failed`,
          error,
        });
      }
    }
    if (told > 0) {
      this.logger.log(`silent-recording sweep: told ${told} recorders`);
    }
    return { told };
  }
}
