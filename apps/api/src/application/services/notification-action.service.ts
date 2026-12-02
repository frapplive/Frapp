import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Notification } from '#domain/entities/notification.entity';
import { SERVICE_ENTRY_REPOSITORY } from '#domain/repositories/service-entry.repository.interface';
import type { IServiceEntryRepository } from '#domain/repositories/service-entry.repository.interface';
import { EVENT_EXCUSE_REPOSITORY } from '#domain/repositories/event-excuse.repository.interface';
import type { IEventExcuseRepository } from '#domain/repositories/event-excuse.repository.interface';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import type { IAttendanceRepository } from '#domain/repositories/attendance.repository.interface';
import {
  notificationActionRef,
  type NotificationAction,
  type NotificationActionRef,
  type NotificationWithAction,
} from '#domain/utils/notification-action';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

type Answer = Pick<NotificationAction, 'state' | 'answered_by'>;
const GONE: Answer = { state: 'gone', answered_by: null };

const excuseKey = (eventId: string, userId: string) => `${eventId}:${userId}`;

/**
 * Says, for each row of a member's notification list, what it asks them to
 * answer and whether it still waits (R10Bell's Approve and Decline;
 * `spec/behavior/notifications.md` § A row that carries its action).
 *
 * The state is read from the entry or the excuse each time, never stored on
 * the row: an excuse is decided, withdrawn, re-sent or overtaken by a mark
 * from half a dozen places, and a row that had to be kept in step with all
 * of them would be wrong the first time one forgot. The cost is two or three
 * short reads, and only for a page that holds such a row.
 *
 * It states where the ask stands, not whether this reader may still answer
 * it: the two `PATCH` routes are the gate, and a reader who lost the
 * permission since the row was written is refused there.
 */
@Injectable()
export class NotificationActionService {
  private readonly logger = new Logger(NotificationActionService.name);

  constructor(
    @Inject(SERVICE_ENTRY_REPOSITORY)
    private readonly serviceEntryRepo: IServiceEntryRepository,
    @Inject(EVENT_EXCUSE_REPOSITORY)
    private readonly excuseRepo: IEventExcuseRepository,
    @Inject(ATTENDANCE_REPOSITORY)
    private readonly attendanceRepo: IAttendanceRepository,
  ) {}

  /**
   * `rows` with each one's `action`, null for a row that only opens
   * something. `rows` are the caller's own in `chapterId`, so every id read
   * here came from a row the server wrote for them, and every lookup is bound
   * to the chapter.
   *
   * A failed lookup serves the list without actions rather than failing it:
   * the list is the bell, and a row without its buttons still opens where
   * the ask is answered.
   */
  async attach(
    chapterId: string,
    rows: readonly Notification[],
  ): Promise<NotificationWithAction[]> {
    const refs = rows.map((row) => notificationActionRef(row));
    if (refs.every((ref) => ref === null)) {
      return rows.map((row) => ({ ...row, action: null }));
    }

    let hours = new Map<string, Answer>();
    let excuses = new Map<string, Answer>();
    try {
      [hours, excuses] = await Promise.all([
        this.serviceHoursAnswers(chapterId, refs),
        this.excuseAnswers(chapterId, refs),
      ]);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'notification-action-state',
        message: `Could not read where the asks in a notification list stand (chapter ${chapterId})`,
        error,
      });
      return rows.map((row) => ({ ...row, action: null }));
    }

    return rows.map((row, index) => {
      const ref = refs[index];
      if (!ref) return { ...row, action: null };
      const answer =
        ref.type === 'service_hours'
          ? hours.get(ref.entryId)
          : excuses.get(excuseKey(ref.eventId, ref.userId));
      return {
        ...row,
        action: {
          type: ref.type,
          user_id: ref.userId,
          entry_id: ref.type === 'service_hours' ? ref.entryId : null,
          event_id: ref.type === 'excuse' ? ref.eventId : null,
          ...(answer ?? GONE),
        },
      };
    });
  }

  private async serviceHoursAnswers(
    chapterId: string,
    refs: readonly (NotificationActionRef | null)[],
  ): Promise<Map<string, Answer>> {
    const ids = new Set<string>();
    for (const ref of refs) {
      if (ref?.type === 'service_hours') ids.add(ref.entryId);
    }
    const answers = new Map<string, Answer>();
    if (ids.size === 0) return answers;

    const entries = await this.serviceEntryRepo.findByIds(chapterId, [...ids]);
    for (const entry of entries) {
      answers.set(
        entry.id,
        entry.status === 'PENDING'
          ? { state: 'waiting', answered_by: null }
          : {
              state: entry.status === 'APPROVED' ? 'approved' : 'declined',
              answered_by: entry.reviewed_by,
            },
      );
    }
    return answers;
  }

  private async excuseAnswers(
    chapterId: string,
    refs: readonly (NotificationActionRef | null)[],
  ): Promise<Map<string, Answer>> {
    const eventIds = new Set<string>();
    for (const ref of refs) {
      if (ref?.type === 'excuse') eventIds.add(ref.eventId);
    }
    const answers = new Map<string, Answer>();

    await Promise.all(
      [...eventIds].map(async (eventId) => {
        const excuses = await this.excuseRepo.findByEvent(chapterId, eventId);
        // A waiting excuse asks nothing while its sender is marked Here or
        // Late (`EventExcuseService.cameAnyway`): Approve and Decline would
        // only answer 409. Read only when something still waits.
        const cameAnyway = excuses.some((excuse) => excuse.status === 'PENDING')
          ? new Set(
              (await this.attendanceRepo.findByEvent(eventId))
                .filter(
                  (row) => row.status === 'PRESENT' || row.status === 'LATE',
                )
                .map((row) => row.user_id),
            )
          : new Set<string>();

        for (const excuse of excuses) {
          const key = excuseKey(eventId, excuse.user_id);
          if (excuse.status === 'PENDING') {
            answers.set(
              key,
              cameAnyway.has(excuse.user_id)
                ? GONE
                : { state: 'waiting', answered_by: null },
            );
          } else {
            answers.set(key, {
              state: excuse.status === 'APPROVED' ? 'approved' : 'declined',
              answered_by: excuse.decided_by,
            });
          }
        }
      }),
    );
    return answers;
  }
}
