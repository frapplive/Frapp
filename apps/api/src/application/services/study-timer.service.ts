import { Inject, Injectable } from '@nestjs/common';
import { STUDY_TIMER_MAX_MINUTES } from '@repo/validation';
import { isUniqueViolation } from '#domain/constants/postgres-error-codes';
import { SystemPermissions } from '#domain/constants/permissions';
import type { StudySession } from '#domain/entities/study.entity';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import {
  STUDY_SESSION_REPOSITORY,
  type IStudySessionRepository,
} from '#domain/repositories/study.repository.interface';
import { RbacService } from './rbac.service';

const MS_PER_MINUTE = 60_000;
const CAP_MS = STUDY_TIMER_MAX_MINUTES * MS_PER_MINUTE;

/** Whether a running session has reached the most one can run. */
export function isLapsed(
  session: Pick<StudySession, 'start_time'>,
  now: Date,
): boolean {
  return now.getTime() - Date.parse(session.start_time) >= CAP_MS;
}

/**
 * The timer a member runs when they study alone (#8758;
 * `spec/behavior/study-hours.md` § On your own). The server keeps the time, so
 * it runs with the app closed and stops the same from the phone or the web.
 * It stops itself at `STUDY_TIMER_MAX_MINUTES`: nothing sweeps for that, the
 * reads count a lapsed session at the cap (`study_hours_counted`), and the row
 * is settled the next time its member touches the timer. It earns hours and
 * no points, because nobody saw it.
 */
@Injectable()
export class StudyTimerService {
  constructor(
    @Inject(STUDY_SESSION_REPOSITORY)
    private readonly sessions: IStudySessionRepository,
    private readonly rbac: RbacService,
  ) {}

  /** Starts the timer, or answers the one already running. */
  async start(
    userId: string,
    chapterId: string,
    now = new Date(),
  ): Promise<StudySession> {
    // Who logs hours is the roles' Study hours switch (#8816).
    if (!(await this.rbac.isIncluded(chapterId, userId, 'study_hours'))) {
      throw new NotAllowedError("You're not included in study hours.");
    }
    const running = await this.running(userId, chapterId, now);
    if (running) return running;
    const startedAt = now.toISOString();
    try {
      return await this.sessions.create({
        chapter_id: chapterId,
        user_id: userId,
        status: 'ACTIVE',
        start_time: startedAt,
        last_heartbeat_at: startedAt,
        total_foreground_minutes: 0,
      });
    } catch (error) {
      // Started on two devices at once: one timer, and both show it.
      if (!isUniqueViolation(error)) throw error;
      const other = await this.sessions.findActiveByUserAndChapter(
        userId,
        chapterId,
      );
      if (!other) throw error;
      return other;
    }
  }

  /** Stops the timer. It counts whole minutes. */
  async stop(
    userId: string,
    chapterId: string,
    now = new Date(),
  ): Promise<StudySession> {
    const active = await this.sessions.findActiveByUserAndChapter(
      userId,
      chapterId,
    );
    if (!active) throw new NotFoundError('Your timer is not running.');
    return this.finish(active, now);
  }

  /** The member's running session, or null. One past the cap is settled. */
  async running(
    userId: string,
    chapterId: string,
    now = new Date(),
  ): Promise<StudySession | null> {
    const active = await this.sessions.findActiveByUserAndChapter(
      userId,
      chapterId,
    );
    if (!active) return null;
    if (!isLapsed(active, now)) return active;
    await this.finish(active, now);
    return null;
  }

  /**
   * Takes a session off its member's hours: their own, or anyone's for whoever
   * manages study hours. To everyone else it is the 404 an unknown id is. One
   * the old timer paid points for stays, because taking it off would leave
   * points nothing explains.
   */
  async remove(
    id: string,
    chapterId: string,
    callerId: string,
    now = new Date(),
  ): Promise<void> {
    const session = await this.sessions.findById(id, chapterId);
    const may =
      session !== null &&
      (session.user_id === callerId ||
        (await this.rbac.memberHasAnyPermission(chapterId, callerId, [
          SystemPermissions.STUDY_HOURS_MANAGE,
        ])));
    if (!session || !may) throw new NotFoundError('Study session not found');
    if (session.points_awarded) {
      throw new ConflictError(
        'These hours earned points, so they can’t be taken off.',
      );
    }
    if (session.status === 'ACTIVE') {
      if (!isLapsed(session, now)) {
        throw new ConflictError('This timer is still running.');
      }
      await this.finish(session, now);
    }
    const removed = await this.sessions.remove(id, chapterId, {
      removed_by: callerId,
      removed_at: now.toISOString(),
    });
    if (!removed) throw new NotFoundError('Study session not found');
  }

  /** Every session the member has, for the phone builds that list them. */
  list(userId: string, chapterId: string): Promise<StudySession[]> {
    return this.sessions.findByUserAndChapter(userId, chapterId);
  }

  private async finish(
    session: StudySession,
    now: Date,
  ): Promise<StudySession> {
    const started = Date.parse(session.start_time);
    const ran = Math.min(Math.max(now.getTime() - started, 0), CAP_MS);
    const finished = await this.sessions.finish(
      session.id,
      session.chapter_id,
      {
        end_time: new Date(started + ran).toISOString(),
        minutes: Math.floor(ran / MS_PER_MINUTE),
      },
    );
    if (finished) return finished;
    // Stopped somewhere else a moment ago: that stop's minutes stand.
    const settled = await this.sessions.findById(
      session.id,
      session.chapter_id,
    );
    if (!settled) throw new NotFoundError('Your timer is not running.');
    return settled;
  }
}
