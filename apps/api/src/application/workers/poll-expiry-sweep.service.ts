import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { toDateKey } from './sweep-clock';
import { PollService } from '../services/poll.service';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
  type SweepPollRow,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * How far back the poll-expiry sweep reaches. Comfortably longer than the
 * sweep interval (`EVERY_5_MINUTES`): a restart or missed tick still announces
 * the polls it skipped instead of leaving them silently unannounced forever.
 */
const POLL_EXPIRY_LOOKBACK_HOURS = 24;

/** Says in the channel that a poll's time is up, once. */
@Injectable()
export class PollExpirySweepService {
  private readonly logger = new Logger(PollExpirySweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly pollService: PollService,
  ) {}

  @ReportedCron(CronExpression.EVERY_5_MINUTES)
  async handlePollExpirySweep(): Promise<void> {
    await this.sweepExpiredPolls(new Date());
  }

  /**
   * Announce, in-channel, every poll whose deadline passed since the last
   * sweep and that wasn't manually closed (`spec/behavior/polls.md`).
   *
   * Unlike the reminder sweeps this has exactly one "recipient" — the
   * channel itself, via a `system_audit` post — so it claims and notifies
   * directly rather than through `ReminderDispatchService`, which is shaped for
   * fanning a delivery out across multiple users.
   */
  async sweepExpiredPolls(now: Date): Promise<{ announced: number }> {
    const expiredAfter = new Date(
      now.getTime() - POLL_EXPIRY_LOOKBACK_HOURS * 60 * 60 * 1000,
    );

    const polls = await this.repository.findExpiredPollsPendingNotice(
      expiredAfter,
      now,
    );

    let announced = 0;
    for (const poll of polls) {
      try {
        if (await this.notifyPollExpired(poll)) announced += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'poll-expiry-sweep-poll',
          message: `poll-expiry sweep: poll ${poll.id} failed`,
          error,
        });
      }
    }

    if (announced > 0) {
      this.logger.log(`poll-expiry sweep: announced ${announced} polls`);
    }
    return { announced };
  }

  private async notifyPollExpired(poll: SweepPollRow): Promise<boolean> {
    // `expires_at` is a fixed instant per poll, so its date key is a stable
    // claim key across ticks — unlike `due_date`, which the task
    // sweeps read straight off the row, this is derived, but the same
    // stability requirement applies: every tick that sees this poll before
    // it's claimed must compute the same key.
    //
    // `expires_at` is caller-supplied, and a row stored before #3498 was
    // validated only as a string, so a malformed value reaching this far is
    // possible. Guard explicitly
    // rather than letting `toDateKey`'s `.toISOString()` throw a generic
    // `RangeError` the sweep's outer catch would log without naming the
    // cause — an unparseable date can never become parseable on a later
    // tick, so this poll would otherwise retry silently for the whole
    // lookback window and then drop with no diagnostic pointing at why.
    const expiresAt = new Date(poll.expires_at);
    if (Number.isNaN(expiresAt.getTime())) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'poll-expiry-sweep-unparseable-expires-at',
        message: `poll-expiry sweep: poll ${poll.id} has an unparseable expires_at ("${poll.expires_at}"); skipping`,
      });
      return false;
    }
    const dueDate = toDateKey(expiresAt);
    const claimed = await this.repository.claimDispatch(
      poll.chapter_id,
      'POLL',
      poll.id,
      'EXPIRED',
      dueDate,
    );
    if (!claimed) return false;

    try {
      await this.pollService.announceExpiry(poll.id, poll.channel_id);
      return true;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'poll-expiry-sweep-announce',
        message: `poll-expiry sweep: announcement for poll ${poll.id} failed`,
        error,
      });
      await this.repository.releaseDispatch(
        poll.chapter_id,
        'POLL',
        poll.id,
        'EXPIRED',
        dueDate,
      );
      return false;
    }
  }
}
