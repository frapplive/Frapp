import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SCHEDULED_WORK_REPOSITORY,
  type IScheduledWorkRepository,
  type ScheduledWorkKey,
} from '#domain/repositories/scheduled-work.repository.interface';
import { ACTIVITY_LINK_WINDOW_DAYS } from '../services/activity-link.service';
import { currentCorpusFingerprint } from '#domain/utils/corpus-ranking';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A link whose title read failed is read again after this long. */
const LINK_TITLE_RETRY_AFTER_MS = 60 * 60 * 1000;

/**
 * Which links the link title sweep reads at `now`: posted inside Activity's
 * window, and not read in the last hour. The sweep and the probe both take it
 * from here, so the probe never asks about a narrower set than the sweep reads.
 */
export function linkTitleWindow(now: number): {
  since: Date;
  retryBefore: Date;
} {
  return {
    since: new Date(now - ACTIVITY_LINK_WINDOW_DAYS * DAY_MS),
    retryBefore: new Date(now - LINK_TITLE_RETRY_AFTER_MS),
  };
}

/** An expired Google sign-in is kept this long past its expiry. */
export const GOOGLE_CALENDAR_STATE_KEEP_MS = DAY_MS;

/**
 * How long one answer serves. Every-minute crons fire in the same second, so
 * they all share one read; the next minute's tick reads again.
 */
const ANSWER_KEEP_MS = 20 * 1000;

type Answer = Set<ScheduledWorkKey> | 'all';

/**
 * Tells each every-minute job whether it has anything due, from one read a
 * tick (#6061 step 5). Before this, each job read its own table every minute
 * on every replica, about eleven calls an idle minute; now those jobs cost one.
 * (The AI run worker's 30-second tick, with its own wake, is not one of them.)
 *
 * A job asks in its cron handler, before its sweep, and returns when nothing
 * is due. When the read fails the answer is "everything is due", so a failed
 * probe costs the reads it was saving, never a skipped job.
 */
@Injectable()
export class ScheduledWorkProbe {
  private readonly logger = new Logger(ScheduledWorkProbe.name);
  private answer: { at: number; due: Promise<Answer> } | null = null;

  constructor(
    @Inject(SCHEDULED_WORK_REPOSITORY)
    private readonly repo: IScheduledWorkRepository,
  ) {}

  /** Takes `now` so a spec drives the clock. */
  async isDue(key: ScheduledWorkKey, now = Date.now()): Promise<boolean> {
    const due = await this.held(now);
    return due === 'all' || due.has(key);
  }

  /**
   * Whether the read itself found this work due: false when it failed, where
   * `isDue` says yes. For a job that says something of what is waiting.
   */
  async foundDue(key: ScheduledWorkKey, now = Date.now()): Promise<boolean> {
    const due = await this.held(now);
    return due !== 'all' && due.has(key);
  }

  private held(now: number): Promise<Answer> {
    const held = this.answer;
    if (!held || now < held.at || now - held.at >= ANSWER_KEEP_MS) {
      this.answer = { at: now, due: this.read(now) };
    }
    return this.answer!.due;
  }

  private async read(now: number): Promise<Answer> {
    try {
      const links = linkTitleWindow(now);
      return await this.repo.findDue({
        now: new Date(now),
        linkTitleSince: links.since,
        linkTitleRetryBefore: links.retryBefore,
        googleCalendarStatesBefore: new Date(
          now - GOOGLE_CALENDAR_STATE_KEEP_MS,
        ),
        corpusFingerprint: currentCorpusFingerprint(),
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'scheduled-work-probe',
        message:
          'Could not read which scheduled jobs have work due; every job reads its own table this tick',
        error,
      });
      return 'all';
    }
  }
}
