import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { NotificationService } from '../services/notification.service';
import { PollService } from '../services/poll.service';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { PollExpirySweepService } from './poll-expiry-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureMessage = jest.mocked(Sentry.captureMessage);

/** The sweeps take `now`, so no test reads the wall clock. */
const NOW = new Date('2026-08-05T12:00:00Z');

describe('PollExpirySweepService', () => {
  let service: PollExpirySweepService;
  let notifyMembers: jest.Mock;
  let delivered: jest.Mock;
  let claimDispatch: jest.Mock;
  let releaseDispatch: jest.Mock;
  let findExpiredPollsPendingNotice: jest.Mock;
  let announceExpiry: jest.Mock;

  beforeEach(async () => {
    captureMessage.mockClear();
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
    findExpiredPollsPendingNotice = jest.fn().mockResolvedValue([]);
    announceExpiry = jest.fn().mockResolvedValue(undefined);

    const mod = await Test.createTestingModule({
      providers: [
        PollExpirySweepService,
        ReminderDispatchService,
        {
          provide: SCHEDULED_JOBS_REPOSITORY,
          useValue: {
            findExpiredPollsPendingNotice,
            claimDispatch,
            releaseDispatch,
          },
        },
        { provide: NotificationService, useValue: { notifyMembers } },
        { provide: PollService, useValue: { announceExpiry } },
      ],
    }).compile();

    service = mod.get(PollExpirySweepService);
  });

  describe('sweepExpiredPolls', () => {
    const POLL = {
      id: 'poll-1',
      chapter_id: 'chap-1',
      channel_id: 'chan-1',
      expires_at: '2026-08-05T10:00:00Z',
    };

    it('announces a poll whose deadline has passed', async () => {
      findExpiredPollsPendingNotice.mockResolvedValue([POLL]);

      const result = await service.sweepExpiredPolls(NOW);

      expect(result).toEqual({ announced: 1 });
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'POLL',
        'poll-1',
        'EXPIRED',
        '2026-08-05',
      );
      expect(announceExpiry).toHaveBeenCalledWith('poll-1', 'chan-1');
    });

    it('queries a bounded lookback window ending now', async () => {
      await service.sweepExpiredPolls(NOW);

      expect(findExpiredPollsPendingNotice).toHaveBeenCalledWith(
        new Date('2026-08-04T12:00:00Z'),
        NOW,
      );
    });

    // A poll stored before #3498 had only a string check, so a
    // malformed value can reach the sweep. `new Date(bad).toISOString()`
    // throws a generic RangeError; this must be caught with a specific,
    // named log line rather than silently retrying every tick until the
    // poll ages out of the lookback window.
    it('skips a poll with an unparseable expires_at, without claiming it', async () => {
      findExpiredPollsPendingNotice.mockResolvedValue([
        { ...POLL, expires_at: 'not-a-date' },
      ]);

      const result = await service.sweepExpiredPolls(NOW);

      expect(result).toEqual({ announced: 0 });
      expect(claimDispatch).not.toHaveBeenCalled();
      expect(announceExpiry).not.toHaveBeenCalled();
    });

    it('reports an unparseable expires_at without sending the member-supplied value', async () => {
      findExpiredPollsPendingNotice.mockResolvedValue([
        { ...POLL, expires_at: 'next tuesday-ish' },
      ]);
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      try {
        await expect(service.sweepExpiredPolls(NOW)).resolves.toEqual({
          announced: 0,
        });
        expect(captureMessage).toHaveBeenCalledTimes(1);
        expect(captureMessage).toHaveBeenCalledWith(
          'caught failure: poll-expiry-sweep-unparseable-expires-at',
          expect.objectContaining({
            level: 'error',
            fingerprint: [
              'caught-failure',
              'poll-expiry-sweep-unparseable-expires-at',
            ],
          }),
        );
        expect(JSON.stringify(captureMessage.mock.calls)).not.toContain(
          'next tuesday-ish',
        );
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('skips a poll another tick or replica already claimed', async () => {
      findExpiredPollsPendingNotice.mockResolvedValue([POLL]);
      claimDispatch.mockResolvedValue(false);

      const result = await service.sweepExpiredPolls(NOW);

      expect(result).toEqual({ announced: 0 });
      expect(announceExpiry).not.toHaveBeenCalled();
    });

    // The claim is taken before the post, so a failed post must give the
    // claim back or the announcement is lost forever.
    it('releases the claim when the announcement post fails', async () => {
      findExpiredPollsPendingNotice.mockResolvedValue([POLL]);
      announceExpiry.mockRejectedValue(new Error('insert failed'));

      const result = await service.sweepExpiredPolls(NOW);

      expect(result).toEqual({ announced: 0 });
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'POLL',
        'poll-1',
        'EXPIRED',
        '2026-08-05',
      );
    });

    it('keeps sweeping after one poll fails', async () => {
      findExpiredPollsPendingNotice.mockResolvedValue([
        { ...POLL, id: 'poll-bad' },
        { ...POLL, id: 'poll-ok' },
      ]);
      claimDispatch.mockRejectedValueOnce(new Error('db down'));

      const result = await service.sweepExpiredPolls(NOW);

      expect(result).toEqual({ announced: 1 });
      expect(announceExpiry).toHaveBeenCalledTimes(1);
    });
  });
});
