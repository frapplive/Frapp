import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { NotificationService } from '../services/notification.service';
import { RbacService } from '../services/rbac.service';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { RushFollowUpSweepService } from './rush-follow-up-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const TODAY = '2026-08-05';
const TOMORROW = '2026-08-06';
/**
 * 10:00 UTC on that day: inside the daily reminder window (9 AM to noon) for
 * a member whose zone is UTC, the default below. Noon is past it.
 */
const MORNING = new Date('2026-08-05T10:00:00Z');

describe('RushFollowUpSweepService', () => {
  let service: RushFollowUpSweepService;
  let notifyMembers: jest.Mock;
  let delivered: jest.Mock;
  let timeZonesFor: jest.Mock;
  let claimDispatch: jest.Mock;
  let releaseDispatch: jest.Mock;
  let findRushFollowUpsDueBetween: jest.Mock;
  let findOwnedOpenRushCandidates: jest.Mock;
  let findRushStaleDays: jest.Mock;
  let memberHasAnyPermission: jest.Mock;

  beforeEach(async () => {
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
    // Default: every member reads their clock in UTC.
    timeZonesFor = jest.fn((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, 'UTC']))),
    );
    // Default: the claim succeeds, i.e. this is the first sweep to see it.
    claimDispatch = jest.fn().mockResolvedValue(true);
    releaseDispatch = jest.fn().mockResolvedValue(undefined);
    findRushFollowUpsDueBetween = jest.fn().mockResolvedValue([]);
    findOwnedOpenRushCandidates = jest.fn().mockResolvedValue([]);
    // Default: no chapter has a settings row.
    findRushStaleDays = jest.fn().mockResolvedValue(new Map());
    // Default: the member can still work prospects.
    memberHasAnyPermission = jest.fn().mockResolvedValue(true);

    const mod = await Test.createTestingModule({
      providers: [
        RushFollowUpSweepService,
        ReminderDispatchService,
        {
          provide: SCHEDULED_JOBS_REPOSITORY,
          useValue: {
            claimDispatch,
            releaseDispatch,
            findRushFollowUpsDueBetween,
            findOwnedOpenRushCandidates,
            findRushStaleDays,
          },
        },
        {
          provide: NotificationService,
          useValue: { notifyMembers, timeZonesFor },
        },
        { provide: RbacService, useValue: { memberHasAnyPermission } },
      ],
    }).compile();

    service = mod.get(RushFollowUpSweepService);
  });

  describe('recruitment follow-ups and the stale alert (#5934)', () => {
    const FOLLOW_UP = {
      id: 'cand-1',
      chapter_id: 'chap-1',
      display_name: 'Alex Kim',
      follow_up_on: TODAY,
      follow_up_note: 'Invite to house dinner',
      follow_up_user_id: 'user-1',
    };
    const OWNED = {
      id: 'cand-2',
      chapter_id: 'chap-1',
      display_name: 'Sam Lee',
      owner_id: 'user-2',
      closed_reason: null,
      last_contact_on: '2026-07-29',
      created_at: '2026-07-01T00:00:00Z',
    };

    it('pushes a follow-up to its member on the morning it is due', async () => {
      findRushFollowUpsDueBetween.mockResolvedValue([FOLLOW_UP]);

      const result = await service.sweepRushFollowUps(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'RUSH_CANDIDATE',
        'cand-1',
        'FOLLOW_UP',
        TODAY,
      );
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.objectContaining({
          title: 'Follow up with Alex Kim today',
          // Never what to do: no push carries the chapter's words about a
          // prospect.
          body: 'Your follow-up is due today.',
          category: 'rush',
          data: { target: { screen: 'rush', candidateId: 'cand-1' } },
        }),
      );
    });

    it('waits for the member’s own morning, and skips another day', async () => {
      findRushFollowUpsDueBetween.mockResolvedValue([
        FOLLOW_UP,
        { ...FOLLOW_UP, id: 'cand-3', follow_up_on: TOMORROW },
      ]);
      // 10:00 UTC is 3 AM in Los Angeles.
      timeZonesFor.mockResolvedValue(
        new Map([['user-1', 'America/Los_Angeles']]),
      );

      expect(await service.sweepRushFollowUps(MORNING)).toEqual({ sent: 0 });

      timeZonesFor.mockResolvedValue(new Map([['user-1', 'UTC']]));
      expect(await service.sweepRushFollowUps(MORNING)).toEqual({ sent: 1 });
      expect(claimDispatch).toHaveBeenCalledTimes(1);
    });

    it('releases the claim for a member who lost the key', async () => {
      findRushFollowUpsDueBetween.mockResolvedValue([FOLLOW_UP]);
      memberHasAnyPermission.mockResolvedValue(false);

      expect(await service.sweepRushFollowUps(MORNING)).toEqual({ sent: 0 });
      expect(claimDispatch).toHaveBeenCalledTimes(1);
      expect(memberHasAnyPermission).toHaveBeenCalledWith('chap-1', 'user-1', [
        'rush:add',
      ]);
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'RUSH_CANDIDATE',
        'cand-1',
        'FOLLOW_UP',
        TODAY,
      );
      expect(delivered).not.toHaveBeenCalled();
    });

    it('tells an owner once that a prospect went stale, keyed on the day', async () => {
      findOwnedOpenRushCandidates.mockResolvedValue([OWNED]);

      expect(await service.sweepRushStale(MORNING)).toEqual({ sent: 1 });
      // Last contact Jul 29 + the default 7 days.
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'RUSH_CANDIDATE',
        'cand-2',
        'STALE',
        '2026-08-05',
      );
      expect(delivered).toHaveBeenCalledWith(
        'user-2',
        'chap-1',
        expect.objectContaining({
          title: 'Sam Lee needs a follow-up',
          body: 'No contact logged in 7 days.',
          category: 'rush',
        }),
      );

      claimDispatch.mockResolvedValue(false);
      expect(await service.sweepRushStale(MORNING)).toEqual({ sent: 0 });
    });

    it('uses the chapter’s stale days and the day a prospect was added', async () => {
      findOwnedOpenRushCandidates.mockResolvedValue([
        { ...OWNED, last_contact_on: '2026-08-03' },
        {
          ...OWNED,
          id: 'cand-4',
          last_contact_on: null,
          created_at: '2026-08-02T18:00:00Z',
        },
      ]);
      findRushStaleDays.mockResolvedValue(new Map([['chap-1', 3]]));

      expect(await service.sweepRushStale(MORNING)).toEqual({ sent: 1 });
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'RUSH_CANDIDATE',
        'cand-4',
        'STALE',
        '2026-08-05',
      );
      expect(delivered).toHaveBeenCalledWith(
        'user-2',
        'chap-1',
        expect.objectContaining({
          body: 'Nobody has logged a contact in the 3 days since they were added.',
        }),
      );
    });

    it('says the real gap, not the stale days, for a prospect stale long ago', async () => {
      findOwnedOpenRushCandidates.mockResolvedValue([
        { ...OWNED, last_contact_on: null, created_at: '2026-07-06T12:00:00Z' },
      ]);
      await service.sweepRushStale(MORNING);
      expect(delivered).toHaveBeenCalledWith(
        'user-2',
        'chap-1',
        expect.objectContaining({
          body: 'Nobody has logged a contact in the 30 days since they were added.',
        }),
      );
    });

    it('tells a stale owner only in their morning, while they can work prospects', async () => {
      findOwnedOpenRushCandidates.mockResolvedValue([OWNED]);
      timeZonesFor.mockResolvedValue(
        new Map([['user-2', 'America/Los_Angeles']]),
      );
      expect(await service.sweepRushStale(MORNING)).toEqual({ sent: 0 });
      expect(claimDispatch).not.toHaveBeenCalled();

      timeZonesFor.mockResolvedValue(new Map([['user-2', 'UTC']]));
      memberHasAnyPermission.mockResolvedValue(false);
      expect(await service.sweepRushStale(MORNING)).toEqual({ sent: 0 });
      expect(claimDispatch).toHaveBeenCalledTimes(1);
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'RUSH_CANDIDATE',
        'cand-2',
        'STALE',
        '2026-08-05',
      );
      expect(releaseDispatch).toHaveBeenCalled();
      expect(delivered).not.toHaveBeenCalled();
    });

    it('runs the stale sweep even when the follow-up sweep fails', async () => {
      jest.useFakeTimers({ now: MORNING });
      try {
        findRushFollowUpsDueBetween.mockResolvedValue([FOLLOW_UP]);
        timeZonesFor.mockRejectedValueOnce(new Error('down'));
        findOwnedOpenRushCandidates.mockResolvedValue([OWNED]);
        const error = jest
          .spyOn(Logger.prototype, 'error')
          .mockImplementation();

        await service.handleRushFollowUpSweep();

        expect(delivered).toHaveBeenCalledWith(
          'user-2',
          'chap-1',
          expect.objectContaining({ title: 'Sam Lee needs a follow-up' }),
        );
        error.mockRestore();
      } finally {
        jest.useRealTimers();
      }
    });

    it('sends nothing when the stale days cannot be read', async () => {
      findOwnedOpenRushCandidates.mockResolvedValue([OWNED]);
      findRushStaleDays.mockRejectedValue(new Error('down'));

      await expect(service.sweepRushStale(MORNING)).rejects.toThrow('down');
      expect(claimDispatch).not.toHaveBeenCalled();
    });
  });
});
