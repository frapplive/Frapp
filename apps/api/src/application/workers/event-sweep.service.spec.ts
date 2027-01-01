import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { NotificationService } from '../services/notification.service';
import { AttendanceService } from '../services/attendance.service';
import { EventExcuseService } from '../services/event-excuse.service';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { EventSweepService } from './event-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);
const captureMessage = jest.mocked(Sentry.captureMessage);

/** The sweeps take `now`, so no test reads the wall clock. */
const NOW = new Date('2026-08-05T12:00:00Z');
const TODAY = '2026-08-05';

describe('EventSweepService', () => {
  let service: EventSweepService;
  let markAutoAbsent: jest.Mock;
  let remindPending: jest.Mock;
  let excusedUserIds: jest.Mock;
  let notifyUser: jest.Mock;
  let notifyMembers: jest.Mock;
  let delivered: jest.Mock;
  let claimDispatch: jest.Mock;
  let releaseDispatch: jest.Mock;
  let findEventsPendingAutoAbsent: jest.Mock;
  let findEventsStartingBetween: jest.Mock;
  let findEventStartTime: jest.Mock;
  let resolveRequiredMembers: jest.Mock;

  beforeEach(async () => {
    captureException.mockClear();
    captureMessage.mockClear();
    markAutoAbsent = jest.fn().mockResolvedValue({ marked: 0 });
    remindPending = jest.fn().mockResolvedValue(undefined);
    excusedUserIds = jest.fn().mockResolvedValue(new Set());
    notifyUser = jest.fn().mockResolvedValue(undefined);
    delivered = jest.fn();
    notifyMembers = jest.fn(
      async (
        chapterId: string,
        userIds: readonly string[],
        payload: Record<string, unknown>,
      ) => {
        for (const userId of userIds) {
          delivered(userId, chapterId, payload);
        }
        return {
          insertedUserIds: [...userIds],
          preferenceSkippedUserIds: [],
          failedUserIds: [],
        };
      },
    );
    // Default: the claim succeeds, i.e. this is the first sweep to see it.
    claimDispatch = jest.fn().mockResolvedValue(true);
    releaseDispatch = jest.fn().mockResolvedValue(undefined);
    findEventsPendingAutoAbsent = jest.fn().mockResolvedValue([]);
    findEventsStartingBetween = jest.fn().mockResolvedValue([]);
    // Default: the event hasn't moved since the sweep read it.
    findEventStartTime = jest
      .fn()
      .mockImplementation(
        async (_chapterId: string, eventId: string) =>
          (
            findEventsStartingBetween.mock.results.at(-1)?.value as
              Promise<Array<{ id: string; start_time: string }>> | undefined
          )?.then(
            (rows) =>
              rows.find((row) => row.id === eventId)?.start_time ?? null,
          ) ?? null,
      );
    // Default: one member is required at the event.
    resolveRequiredMembers = jest
      .fn()
      .mockResolvedValue([{ user_id: 'user-1', role_ids: [] }]);

    const mod = await Test.createTestingModule({
      providers: [
        EventSweepService,
        ReminderDispatchService,
        {
          provide: SCHEDULED_JOBS_REPOSITORY,
          useValue: {
            findEventsPendingAutoAbsent,
            findEventsStartingBetween,
            findEventStartTime,
            claimDispatch,
            releaseDispatch,
          },
        },
        {
          provide: AttendanceService,
          useValue: { markAutoAbsent, resolveRequiredMembers, excusedUserIds },
        },
        {
          provide: NotificationService,
          useValue: { notifyUser, notifyMembers },
        },
        { provide: EventExcuseService, useValue: { remindPending } },
      ],
    }).compile();

    service = mod.get(EventSweepService);
  });

  describe('sweepAutoAbsent', () => {
    it('marks auto-absent for every event whose grace period has closed', async () => {
      findEventsPendingAutoAbsent.mockResolvedValue([
        { id: 'evt-1', chapter_id: 'chap-1', end_time: '2026-08-05T10:00:00Z' },
        { id: 'evt-2', chapter_id: 'chap-2', end_time: '2026-08-05T11:00:00Z' },
      ]);

      const result = await service.sweepAutoAbsent(NOW);

      expect(result).toEqual({ events: 2 });
      expect(markAutoAbsent).toHaveBeenCalledWith('evt-1', 'chap-1');
      expect(markAutoAbsent).toHaveBeenCalledWith('evt-2', 'chap-2');
    });

    it('reminds receivers of pending excuses once per marked event (#3735)', async () => {
      findEventsPendingAutoAbsent.mockResolvedValue([
        { id: 'evt-1', chapter_id: 'chap-1', end_time: '2026-08-05T10:00:00Z' },
      ]);

      await service.sweepAutoAbsent(NOW);

      expect(remindPending).toHaveBeenCalledTimes(1);
      expect(remindPending).toHaveBeenCalledWith('evt-1', 'chap-1');
    });

    it('queries only events whose 15-minute grace has already elapsed', async () => {
      await service.sweepAutoAbsent(NOW);

      const [endedAfter, endedBefore] =
        findEventsPendingAutoAbsent.mock.calls[0];
      // Upper bound is now minus the grace period: anything later would be
      // rejected by markAutoAbsent's own guard.
      expect(endedBefore).toEqual(new Date('2026-08-05T11:45:00Z'));
      expect(endedAfter).toEqual(new Date('2026-08-04T12:00:00Z'));
    });

    it('skips an event another tick or replica already claimed', async () => {
      findEventsPendingAutoAbsent.mockResolvedValue([
        { id: 'evt-1', chapter_id: 'chap-1', end_time: '2026-08-05T10:00:00Z' },
      ]);
      claimDispatch.mockResolvedValue(false);

      const result = await service.sweepAutoAbsent(NOW);

      expect(result).toEqual({ events: 0 });
      expect(markAutoAbsent).not.toHaveBeenCalled();
      // The reminder rides the claim, so it is sent once per event.
      expect(remindPending).not.toHaveBeenCalled();
    });

    it('closes an event for good when Events was off, and marks nobody', async () => {
      findEventsPendingAutoAbsent.mockResolvedValue([
        {
          id: 'evt-1',
          chapter_id: 'chap-1',
          end_time: '2026-08-05T10:00:00Z',
          events_off: true,
        },
      ]);

      expect(await service.sweepAutoAbsent(NOW)).toEqual({ events: 0 });

      // Claimed and kept, so switching Events on again doesn't mark it.
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-1',
        'AUTO_ABSENT',
        '2026-08-05',
      );
      expect(releaseDispatch).not.toHaveBeenCalled();
      expect(markAutoAbsent).not.toHaveBeenCalled();
      expect(remindPending).not.toHaveBeenCalled();
    });

    it('releases the claim when marking fails, so the next tick retries', async () => {
      findEventsPendingAutoAbsent.mockResolvedValue([
        {
          id: 'evt-bad',
          chapter_id: 'chap-1',
          end_time: '2026-08-05T10:00:00Z',
        },
        {
          id: 'evt-ok',
          chapter_id: 'chap-1',
          end_time: '2026-08-05T10:00:00Z',
        },
      ]);
      markAutoAbsent.mockRejectedValueOnce(new Error('event vanished'));

      const result = await service.sweepAutoAbsent(NOW);

      expect(result).toEqual({ events: 1 });
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-bad',
        'AUTO_ABSENT',
        TODAY,
      );
      // The sweep keeps going after the failure.
      expect(markAutoAbsent).toHaveBeenCalledWith('evt-ok', 'chap-1');
      // No reminder for the event that will be retried.
      expect(remindPending).toHaveBeenCalledTimes(1);
      expect(remindPending).toHaveBeenCalledWith('evt-ok', 'chap-1');
    });

    it('skips an event with no valid end_time and sweeps the rest (#3498)', async () => {
      findEventsPendingAutoAbsent.mockResolvedValue([
        { id: 'evt-null', chapter_id: 'chap-1', end_time: null },
        { id: 'evt-junk', chapter_id: 'chap-1', end_time: 'not a date' },
        {
          id: 'evt-ok',
          chapter_id: 'chap-1',
          end_time: '2026-08-05T10:00:00Z',
        },
      ]);

      const result = await service.sweepAutoAbsent(NOW);

      expect(result).toEqual({ events: 1 });
      expect(markAutoAbsent).toHaveBeenCalledTimes(1);
      expect(markAutoAbsent).toHaveBeenCalledWith('evt-ok', 'chap-1');
      // One report for the site, however many rows share the fault.
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: auto-absent-sweep-invalid-end-time',
        expect.objectContaining({
          level: 'warning',
          fingerprint: ['caught-failure', 'auto-absent-sweep-invalid-end-time'],
        }),
      );
    });

    it('does not log PostgREST details when marking throws a plain object', async () => {
      const details =
        'Key (email)=(alice@example.com) is not present in table "users".';
      findEventsPendingAutoAbsent.mockResolvedValue([
        {
          id: 'evt-bad',
          chapter_id: 'chap-1',
          end_time: '2026-08-05T10:00:00Z',
        },
      ]);
      markAutoAbsent.mockRejectedValue({
        code: '23505',
        message: 'duplicate key value violates unique constraint',
        details,
        hint: 'Use a different email.',
      });
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      try {
        const result = await service.sweepAutoAbsent(NOW);
        expect(result).toEqual({ events: 0 });
        expect(releaseDispatch).toHaveBeenCalled();
        const printed = warnSpy.mock.calls
          .map((args) =>
            args.map((arg) =>
              typeof arg === 'string' ? arg : JSON.stringify(arg),
            ),
          )
          .flat()
          .join('\n');
        expect(printed).toContain('auto-absent sweep: event evt-bad failed');
        expect(printed).toContain('23505');
        expect(printed).not.toContain('alice@example.com');
        expect(
          warnSpy.mock.calls
            .filter((args) =>
              String(args[0]).includes(
                'auto-absent sweep: event evt-bad failed',
              ),
            )
            .every((args) => args.length === 1),
        ).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe('sweepEventReminders', () => {
    const UPCOMING = {
      id: 'evt-1',
      chapter_id: 'chap-1',
      name: 'Chapter Meeting',
      start_time: '2026-08-05T12:20:00Z',
      is_mandatory: true,
      required_role_ids: null,
    };

    it('skips an event with no valid start_time and reminds the rest (#3498)', async () => {
      findEventsStartingBetween.mockResolvedValue([
        { ...UPCOMING, id: 'evt-bad', start_time: 'not a date' },
        UPCOMING,
      ]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
      ]);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });
      expect(delivered).toHaveBeenCalledTimes(1);
      // The guard's own error, not `toISOString`'s RangeError, so the event
      // that failed is the one named.
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'event evt-bad has no valid start_time',
        }),
        expect.objectContaining({
          level: 'warning',
          fingerprint: expect.arrayContaining(['event-reminder-sweep-event']),
        }),
      );
    });

    it('notifies every required member that the event is starting soon', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
        { user_id: 'user-2', role_ids: [] },
      ]);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });

      expect(delivered).toHaveBeenCalledTimes(2);
      expect(delivered).toHaveBeenCalledWith('user-1', 'chap-1', {
        title: 'Chapter Meeting',
        // 12:00 → 12:20 is 20 minutes, not the 30-minute window width.
        body: 'Starts in 20 minutes · Required',
        category: 'events',
        data: { target: { screen: 'events', eventId: 'evt-1' } },
      });
      expect(delivered).toHaveBeenCalledWith(
        'user-2',
        'chap-1',
        expect.anything(),
      );
    });

    it('leaves out a member whose excuse was approved (#3735)', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
        { user_id: 'user-2', role_ids: [] },
      ]);
      excusedUserIds.mockResolvedValue(new Set(['user-2']));

      await service.sweepEventReminders(NOW);

      expect(excusedUserIds).toHaveBeenCalledWith('chap-1', 'evt-1', [
        'APPROVED',
      ]);
      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.anything(),
      );
    });

    // The copy must report the real remaining time. A member told "30 minutes"
    // who actually has 4 misses a mandatory event's check-in and is auto-marked
    // ABSENT, so this is the case worth pinning hardest.
    it.each([
      ['2026-08-05T12:29:30Z', 'Starts in 30 minutes'],
      ['2026-08-05T12:15:00Z', 'Starts in 15 minutes'],
      ['2026-08-05T12:04:00Z', 'Starts in 4 minutes'],
      ['2026-08-05T12:01:00Z', 'Starts in 1 minute'],
      ['2026-08-05T12:00:20Z', 'Starting now'],
    ])('reports the real lead time for %s', async (startTime, phrase) => {
      findEventsStartingBetween.mockResolvedValue([
        { ...UPCOMING, start_time: startTime },
      ]);

      await service.sweepEventReminders(NOW);

      expect(delivered.mock.calls[0][2].body).toBe(`${phrase} · Required`);
    });

    it('queries the window (now, now + lead] so a started event is never notified about', async () => {
      await service.sweepEventReminders(NOW);

      expect(findEventsStartingBetween).toHaveBeenCalledWith(
        NOW,
        new Date('2026-08-05T12:30:00Z'),
      );
    });

    it('claims on the event start date, so every tick in the window computes the same key', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);

      await service.sweepEventReminders(NOW);

      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-1',
        'EVENT_REMINDER',
        TODAY,
      );
    });

    // The claim is what makes the other five ticks in the window cheap, so
    // "lost the claim" must cost nothing beyond the failed insert — in
    // particular it must not read the chapter roster.
    it('sends nothing, and does not read the roster, when another replica already claimed it', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      claimDispatch.mockResolvedValue(false);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 0,
      });
      expect(delivered).not.toHaveBeenCalled();
      expect(resolveRequiredMembers).not.toHaveBeenCalled();
    });

    it('releases the claim when the event requires nobody, so a later member still gets reminded', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([]);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 0,
      });
      expect(delivered).not.toHaveBeenCalled();
      // Claimed, then released — not stranded. An event that gains its first
      // required member later in the window must still be claimable.
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-1',
        'EVENT_REMINDER',
        TODAY,
      );
    });

    it('releases the claim when the roster read fails, rather than stranding it', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockRejectedValue(new Error('roster read failed'));

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 0,
      });
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-1',
        'EVENT_REMINDER',
        TODAY,
      );
    });

    // #1550: a tick that read the event before a same-day move, but claims
    // after it, must not keep a claim for the old time; that claim would
    // suppress the reminder for the real one.
    it('releases a won claim when the event moved after the sweep read it', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      findEventStartTime.mockResolvedValue('2026-08-05T21:00:00Z');

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 0,
      });
      expect(delivered).not.toHaveBeenCalled();
      expect(resolveRequiredMembers).not.toHaveBeenCalled();
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-1',
        'EVENT_REMINDER',
        TODAY,
      );
    });

    it('releases a won claim when the event was deleted after the read', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      findEventStartTime.mockResolvedValue(null);

      await service.sweepEventReminders(NOW);

      expect(delivered).not.toHaveBeenCalled();
      expect(releaseDispatch).toHaveBeenCalled();
    });

    it('sends when the stored time is the same instant in another spelling', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      // PostgREST returns `+00:00`; the sweep row may carry `Z`.
      findEventStartTime.mockResolvedValue('2026-08-05T12:20:00+00:00');

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });
      expect(releaseDispatch).not.toHaveBeenCalled();
    });

    it('reads the time again only on a won claim', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      claimDispatch.mockResolvedValue(false);

      await service.sweepEventReminders(NOW);

      expect(findEventStartTime).not.toHaveBeenCalled();
    });

    it('resolves the audience through AttendanceService, not from the event row', async () => {
      const targeted = {
        ...UPCOMING,
        is_mandatory: false,
        required_role_ids: ['role-exec'],
      };
      findEventsStartingBetween.mockResolvedValue([targeted]);

      await service.sweepEventReminders(NOW);

      // The whole point of sharing the predicate: a role-targeted event's
      // audience is never re-derived here, so it cannot drift from the
      // visibility rule GET /v1/events enforces.
      expect(resolveRequiredMembers).toHaveBeenCalledWith('chap-1', targeted);
    });

    it('releases the claim when every delivery failed, so the next tick retries', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      notifyMembers.mockRejectedValue(new Error('push provider down'));

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 0,
      });
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'EVENT',
        'evt-1',
        'EVENT_REMINDER',
        TODAY,
      );
    });

    it('keeps the claim on partial delivery rather than re-notifying the members who got it', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
        { user_id: 'user-2', role_ids: [] },
      ]);
      notifyMembers.mockResolvedValueOnce({
        insertedUserIds: ['user-1'],
        preferenceSkippedUserIds: [],
        failedUserIds: ['user-2'],
      });

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });
      expect(releaseDispatch).not.toHaveBeenCalled();
    });

    it('reports a partial delivery under its sweep, as the drop it is', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
        { user_id: 'user-2', role_ids: [] },
        { user_id: 'user-3', role_ids: [] },
      ]);
      const chunkCause = new Error('settings chunk timeout');
      notifyMembers.mockResolvedValueOnce({
        insertedUserIds: ['user-1'],
        preferenceSkippedUserIds: [],
        failedUserIds: ['user-2', 'user-3'],
        failedChunks: [{ count: 2, cause: chunkCause }],
      });
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      try {
        await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
          sent: 1,
        });

        expect(captureMessage).toHaveBeenCalledTimes(1);
        expect(captureMessage).toHaveBeenCalledWith(
          'caught failure: scheduled-reminder-partial-delivery:event.event-reminder',
          expect.objectContaining({
            level: 'error',
            fingerprint: [
              'caught-failure',
              'scheduled-reminder-partial-delivery:event.event-reminder',
            ],
          }),
        );
        // One failed chunk is reported once with its count and cause, not once
        // per recipient.
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy.mock.calls[0]?.[0]).toContain(
          'delivery to 2 recipient(s) failed',
        );
        expect(captureException).toHaveBeenCalledTimes(1);
        expect(captureException).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'settings chunk timeout' }),
          expect.objectContaining({ level: 'warning' }),
        );
        expect(JSON.stringify(captureMessage.mock.calls)).not.toContain(
          'user-2',
        );
        expect(errorSpy).toHaveBeenCalledWith(
          'EVENT evt-1 (EVENT_REMINDER): delivered to 1/3 recipients; not retrying',
        );
      } finally {
        errorSpy.mockRestore();
        warnSpy.mockRestore();
      }
    });

    it('sends at the default NORMAL priority so quiet hours and the events preference still apply', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);

      await service.sweepEventReminders(NOW);

      // Passing no `priority` is load-bearing: NotificationService exempts
      // URGENT from both the category preference and quiet hours, so naming a
      // priority here would silently opt reminders out of both.
      expect(delivered.mock.calls[0][2]).not.toHaveProperty('priority');
    });

    it('batches all event reminder recipients into one notifyMembers call and never calls notifyUser', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
        { user_id: 'user-2', role_ids: [] },
        { user_id: 'user-3', role_ids: [] },
      ]);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });

      expect(notifyUser).not.toHaveBeenCalled();
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      expect(notifyMembers).toHaveBeenCalledWith(
        'chap-1',
        ['user-1', 'user-2', 'user-3'],
        expect.objectContaining({ category: 'events' }),
      );
    });

    it('keeps the claim when all recipients are preference-skipped rather than retrying forever', async () => {
      findEventsStartingBetween.mockResolvedValue([UPCOMING]);
      resolveRequiredMembers.mockResolvedValue([
        { user_id: 'user-1', role_ids: [] },
        { user_id: 'user-2', role_ids: [] },
      ]);
      notifyMembers.mockResolvedValueOnce({
        insertedUserIds: [],
        preferenceSkippedUserIds: ['user-1', 'user-2'],
        failedUserIds: [],
      });

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });
      expect(releaseDispatch).not.toHaveBeenCalled();
    });

    it('keeps sweeping when one event cannot resolve its audience', async () => {
      findEventsStartingBetween.mockResolvedValue([
        UPCOMING,
        { ...UPCOMING, id: 'evt-2', name: 'Rush Night' },
      ]);
      resolveRequiredMembers
        .mockRejectedValueOnce(new Error('roster read failed'))
        .mockResolvedValueOnce([{ user_id: 'user-1', role_ids: [] }]);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });
      expect(delivered).toHaveBeenCalledTimes(1);
    });

    // The per-event catch is the reason handleEventReminderSweep needs no
    // try/catch of its own: a rejection out of a @Cron would reach only
    // Nest's raw logger.error, which no alert sees, and drop the rest. Pinned
    // against the one call the lazy-recipients path does NOT absorb.
    it('isolates a per-event failure rather than rejecting out of the sweep', async () => {
      findEventsStartingBetween.mockResolvedValue([
        UPCOMING,
        { ...UPCOMING, id: 'evt-2', name: 'Rush Night' },
      ]);
      claimDispatch
        .mockRejectedValueOnce(new Error('claim exploded'))
        .mockResolvedValueOnce(true);

      await expect(service.sweepEventReminders(NOW)).resolves.toEqual({
        sent: 1,
      });
    });
  });
});
