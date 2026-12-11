import {
  ActivityRecapPushService,
  RECAP_BATCH_SIZE,
  RECAP_NOTIFICATION_CATEGORY,
  recapPushBody,
  recapPushSeason,
  recapPushWeek,
} from './activity-recap-push.service';
import type { ActivityRecap } from '../services/activity-recap.service';
import { RECAP_PUSH_AUDIENCE } from '@repo/validation';

/** 2026-11-15 and 2026-11-08 are Sundays; 2026-11-01 is the US clock change. */
describe('recapPushWeek (#4985)', () => {
  it("is due on Sunday from 9 AM to noon in the member's zone", () => {
    // 14:30 UTC is 09:30 in New York (EST).
    expect(
      recapPushWeek(new Date('2026-11-15T14:30:00Z'), 'America/New_York'),
    ).toEqual({
      weekStart: new Date('2026-11-15T05:00:00Z'),
      lastWeekStart: new Date('2026-11-08T05:00:00Z'),
      firstDay: '2026-11-08',
    });
    // 08:30 and 12:00 there: outside the window.
    expect(
      recapPushWeek(new Date('2026-11-15T13:30:00Z'), 'America/New_York'),
    ).toBeNull();
    expect(
      recapPushWeek(new Date('2026-11-15T17:00:00Z'), 'America/New_York'),
    ).toBeNull();
    // Monday morning: not the first day of the week.
    expect(
      recapPushWeek(new Date('2026-11-16T14:30:00Z'), 'America/New_York'),
    ).toBeNull();
  });

  it("reads Sunday in the member's zone, not UTC's", () => {
    // Saturday 22:30 UTC is Sunday 09:30 in Sydney (UTC+11 in November).
    const now = new Date('2026-11-14T22:30:00Z');
    expect(recapPushWeek(now, 'Australia/Sydney')).toEqual({
      weekStart: new Date('2026-11-14T13:00:00Z'),
      lastWeekStart: new Date('2026-11-07T13:00:00Z'),
      firstDay: '2026-11-08',
    });
    expect(recapPushWeek(now, 'UTC')).toBeNull();
  });

  it('starts a week that crossed a clock change at its own midnight', () => {
    // Sunday Nov 8, 09:30 EST. The week began Sunday Nov 1 at midnight EDT
    // (04:00 UTC), an hour longer than seven days back.
    expect(
      recapPushWeek(new Date('2026-11-08T14:30:00Z'), 'America/New_York'),
    ).toEqual({
      weekStart: new Date('2026-11-08T05:00:00Z'),
      lastWeekStart: new Date('2026-11-01T04:00:00Z'),
      firstDay: '2026-11-01',
    });
  });

  it("starts a week at a skipped midnight's first instant, as the card does", () => {
    // Santiago skips midnight on Sunday, September 6, 2026: the day begins
    // at 1:00 (-03), 04:00 UTC, the start the phone's own week reads.
    expect(
      recapPushWeek(new Date('2026-09-06T12:30:00Z'), 'America/Santiago')
        ?.weekStart,
    ).toEqual(new Date('2026-09-06T04:00:00Z'));
  });

  it('starts a week east of UTC at its own midnight on a clock-change day', () => {
    // Sydney moves forward at 2 AM on Sunday, October 4, 2026; midnight is
    // still +10. Sunday 09:30 there (+11) is Saturday 22:30 UTC.
    expect(
      recapPushWeek(new Date('2026-10-03T22:30:00Z'), 'Australia/Sydney'),
    ).toEqual({
      weekStart: new Date('2026-10-03T14:00:00Z'),
      lastWeekStart: new Date('2026-09-26T14:00:00Z'),
      firstDay: '2026-09-27',
    });
  });

  it('falls back to New York for no zone or one that does not resolve', () => {
    const now = new Date('2026-11-15T14:30:00Z');
    expect(recapPushWeek(now, null)?.firstDay).toBe('2026-11-08');
    expect(recapPushWeek(now, 'Not/AZone')?.firstDay).toBe('2026-11-08');
  });
});

describe('recapPushSeason', () => {
  it('is open while it is Sunday morning somewhere, and closed otherwise', () => {
    expect(recapPushSeason(new Date('2026-11-14T18:59:00Z'))).toBe(false);
    expect(recapPushSeason(new Date('2026-11-14T19:00:00Z'))).toBe(true);
    expect(recapPushSeason(new Date('2026-11-15T23:59:00Z'))).toBe(true);
    expect(recapPushSeason(new Date('2026-11-16T00:00:00Z'))).toBe(false);
    expect(recapPushSeason(new Date('2026-11-18T12:00:00Z'))).toBe(false);
  });
});

const recap = (overrides: Partial<ActivityRecap> = {}): ActivityRecap => ({
  start: '2026-11-08T05:00:00.000Z',
  end: '2026-11-15T05:00:00.000Z',
  events_attended: 0,
  tasks_done: 0,
  points: 0,
  service_minutes: 0,
  study_minutes: 0,
  unavailable: [],
  ...overrides,
});

describe('recapPushBody', () => {
  it("says the card's figures in its words, leaving out what is off or zero", () => {
    expect(
      recapPushBody(
        recap({
          events_attended: 3,
          tasks_done: 1,
          points: 15,
          service_minutes: 240,
          study_minutes: 90,
        }),
      ),
    ).toBe(
      '3 events attended · 1 task done · 15 points earned · 4h of service · 1h 30m studied',
    );
    expect(
      recapPushBody(
        recap({ events_attended: 1, tasks_done: null, points: -1 }),
      ),
    ).toBe('1 event attended · 1 point lost');
  });

  it('is null for a week with nothing to recap', () => {
    expect(recapPushBody(recap())).toBeNull();
    expect(
      recapPushBody(
        recap({
          events_attended: null,
          tasks_done: null,
          points: null,
          service_minutes: null,
          study_minutes: null,
        }),
      ),
    ).toBeNull();
  });
});

describe('ActivityRecapPushService', () => {
  // Sunday 09:30 in New York.
  const NOW = new Date('2026-11-15T14:30:00Z');
  const CHAPTER = {
    id: 'chap-1',
    name: 'Alpha Beta',
    enabled_modules: { points: true },
  };

  function build() {
    const chapterRepo = {
      findForRecapPush: jest.fn().mockResolvedValue([CHAPTER]),
    };
    const claims = {
      claim: jest.fn().mockResolvedValue(true),
      release: jest.fn().mockResolvedValue(undefined),
    };
    // Who satisfies the recap's audience; `RbacService` decides that.
    const rbac = {
      findUserIdsWithAnyPermissions: jest
        .fn()
        .mockResolvedValue(['u-member', 'u-president']),
    };
    const recapService = {
      getRecap: jest.fn().mockResolvedValue(recap({ events_attended: 2 })),
    };
    const notificationService = {
      timeZonesFor: jest.fn((ids: string[]) =>
        Promise.resolve(new Map(ids.map((id) => [id, 'America/New_York']))),
      ),
      notifyUser: jest.fn().mockResolvedValue(undefined),
      notifyMembers: jest.fn(
        async (
          _chapterId: string,
          userIds: string[],
          _payload?: Record<string, unknown>,
          _options?: { overridesByUser?: Map<string, { body?: string }> },
        ): Promise<{
          insertedUserIds: string[];
          preferenceSkippedUserIds: string[];
          failedUserIds: string[];
        }> => ({
          insertedUserIds: [...userIds],
          preferenceSkippedUserIds: [],
          failedUserIds: [],
        }),
      ),
    };
    const service = new ActivityRecapPushService(
      chapterRepo as never,
      claims,
      rbac as never,
      recapService as never,
      notificationService as never,
    );
    return {
      service,
      chapterRepo,
      claims,
      rbac,
      recapService,
      notificationService,
    };
  }

  it('sends each member who can read the recap last week’s line, once, under its own switch', async () => {
    const deps = build();

    await expect(deps.service.sweep(NOW)).resolves.toBe(2);

    // The audience the Weekly recap switch is drawn for, not one of its own.
    expect(deps.rbac.findUserIdsWithAnyPermissions).toHaveBeenCalledWith(
      'chap-1',
      RECAP_PUSH_AUDIENCE,
    );
    expect(deps.claims.claim.mock.calls).toEqual([
      ['chap-1', 'u-member', '2026-11-08'],
      ['chap-1', 'u-president', '2026-11-08'],
    ]);
    expect(deps.recapService.getRecap).toHaveBeenCalledWith(
      'chap-1',
      'u-member',
      CHAPTER.enabled_modules,
      {
        weekStart: new Date('2026-11-15T05:00:00Z'),
        lastWeekStart: new Date('2026-11-08T05:00:00Z'),
        firstDay: '2026-11-08',
        now: NOW,
      },
    );
    expect(deps.notificationService.notifyUser).not.toHaveBeenCalled();
    expect(deps.notificationService.notifyMembers).toHaveBeenCalledTimes(1);
    const [chapterId, userIds, payload, options] = deps.notificationService
      .notifyMembers.mock.calls[0] as [
      string,
      string[],
      Record<string, unknown>,
      { overridesByUser?: Map<string, { body?: string }> },
    ];
    expect(chapterId).toBe('chap-1');
    expect(userIds).toEqual(['u-member', 'u-president']);
    expect(payload).toEqual({
      title: 'Last week in Alpha Beta',
      body: '2 events attended',
      category: RECAP_NOTIFICATION_CATEGORY,
      data: { target: { screen: 'activity' } },
    });
    expect(options?.overridesByUser?.get('u-member')).toEqual({
      body: '2 events attended',
    });
    expect(options?.overridesByUser?.get('u-president')).toEqual({
      body: '2 events attended',
    });
    expect(RECAP_NOTIFICATION_CATEGORY).toBe('recap');
  });

  it('reads nothing outside Sunday morning anywhere', async () => {
    const deps = build();
    await expect(
      deps.service.sweep(new Date('2026-11-18T14:30:00Z')),
    ).resolves.toBe(0);
    expect(deps.chapterRepo.findForRecapPush).not.toHaveBeenCalled();
  });

  it("waits for a member whose Sunday morning hasn't come", async () => {
    const deps = build();
    deps.notificationService.timeZonesFor.mockImplementation((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, 'America/Los_Angeles']))),
    );
    await expect(deps.service.sweep(NOW)).resolves.toBe(0);
    expect(deps.claims.claim).not.toHaveBeenCalled();
  });

  it('reads no recap when another replica holds the claim', async () => {
    const deps = build();
    deps.claims.claim.mockResolvedValue(false);
    await expect(deps.service.sweep(NOW)).resolves.toBe(0);
    expect(deps.recapService.getRecap).not.toHaveBeenCalled();
    expect(deps.notificationService.notifyMembers).not.toHaveBeenCalled();
    expect(deps.notificationService.notifyUser).not.toHaveBeenCalled();
  });

  it('sends nothing for an empty week, and keeps the claim so it is not read again', async () => {
    const deps = build();
    deps.recapService.getRecap.mockResolvedValue(recap());
    await expect(deps.service.sweep(NOW)).resolves.toBe(0);
    expect(deps.notificationService.notifyMembers).not.toHaveBeenCalled();
    expect(deps.notificationService.notifyUser).not.toHaveBeenCalled();
    expect(deps.claims.release).not.toHaveBeenCalled();
  });

  it('gives the claim back for a recap read in part, or a push that failed', async () => {
    const deps = build();
    deps.recapService.getRecap.mockResolvedValueOnce(
      recap({ events_attended: 2, unavailable: ['points'] }),
    );
    deps.notificationService.notifyMembers.mockRejectedValueOnce(
      new Error('push down'),
    );

    await expect(deps.service.sweep(NOW)).resolves.toBe(0);

    expect(deps.notificationService.notifyMembers).toHaveBeenCalledTimes(1);
    expect(deps.claims.release.mock.calls).toEqual([
      ['chap-1', 'u-member', '2026-11-08'],
      ['chap-1', 'u-president', '2026-11-08'],
    ]);
  });

  it('releases claims only for members whose insert failed and keeps claims for inserted or preference-skipped members', async () => {
    const deps = build();
    deps.rbac.findUserIdsWithAnyPermissions.mockResolvedValue([
      'u-inserted',
      'u-skipped',
      'u-failed',
    ]);
    deps.recapService.getRecap.mockImplementation(
      async (_chapId: string, userId: string) =>
        recap({
          events_attended:
            userId === 'u-inserted' ? 1 : userId === 'u-skipped' ? 2 : 3,
        }),
    );
    deps.notificationService.notifyMembers.mockResolvedValueOnce({
      insertedUserIds: ['u-inserted'],
      preferenceSkippedUserIds: ['u-skipped'],
      failedUserIds: ['u-failed'],
    });

    await expect(deps.service.sweep(NOW)).resolves.toBe(1);

    expect(deps.notificationService.notifyUser).not.toHaveBeenCalled();
    expect(deps.notificationService.notifyMembers).toHaveBeenCalledTimes(1);
    const [, userIds, , options] = deps.notificationService.notifyMembers.mock
      .calls[0] as [
      string,
      string[],
      Record<string, unknown>,
      { overridesByUser?: Map<string, { body?: string }> },
    ];
    expect(userIds).toEqual(
      expect.arrayContaining(['u-inserted', 'u-skipped', 'u-failed']),
    );
    expect(options?.overridesByUser?.get('u-inserted')).toEqual({
      body: '1 event attended',
    });
    expect(options?.overridesByUser?.get('u-failed')).toEqual({
      body: '3 events attended',
    });
    expect(deps.claims.release.mock.calls).toEqual([
      ['chap-1', 'u-failed', '2026-11-08'],
    ]);
  });

  it('loads due recaps with bounded concurrency and dispatches in one notifyMembers call', async () => {
    const deps = build();
    const readers = Array.from({ length: 25 }, (_, i) => `u-${i}`);
    deps.rbac.findUserIdsWithAnyPermissions.mockResolvedValue(readers);

    let inFlight = 0;
    let peakInFlight = 0;
    deps.recapService.getRecap.mockImplementation(async () => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight -= 1;
      return recap({ events_attended: 1 });
    });

    await expect(deps.service.sweep(NOW)).resolves.toBe(25);

    expect(peakInFlight).toBeGreaterThan(1);
    expect(peakInFlight).toBeLessThanOrEqual(10);
    expect(deps.notificationService.notifyMembers).toHaveBeenCalledTimes(1);
    expect(deps.notificationService.notifyUser).not.toHaveBeenCalled();
  });

  it('keeps going, and says the recap is skipped, when a claim cannot be given back', async () => {
    const deps = build();
    deps.recapService.getRecap.mockRejectedValue(new Error('read down'));
    deps.claims.release.mockRejectedValue(new Error('release down'));

    await expect(deps.service.sweep(NOW)).resolves.toBe(0);

    // Both members were tried; neither release failure stopped the sweep.
    expect(deps.claims.release).toHaveBeenCalledTimes(2);
  });

  it("goes on to the next chapter when one chapter's read fails", async () => {
    const deps = build();
    deps.chapterRepo.findForRecapPush.mockResolvedValue([
      { ...CHAPTER, id: 'chap-broken' },
      CHAPTER,
    ]);
    deps.rbac.findUserIdsWithAnyPermissions.mockRejectedValueOnce(
      new Error('down'),
    );
    await expect(deps.service.sweep(NOW)).resolves.toBe(2);
  });

  it('sends in batches of RECAP_BATCH_SIZE so earlier batches are dispatched before later ones are claimed', async () => {
    const deps = build();
    const total = RECAP_BATCH_SIZE + 5;
    const readers = Array.from({ length: total }, (_, i) => `u-${i}`);
    deps.rbac.findUserIdsWithAnyPermissions.mockResolvedValue(readers);

    const events: string[] = [];
    deps.claims.claim.mockImplementation(
      async (_chapId: string, userId: string) => {
        if (userId === `u-${RECAP_BATCH_SIZE}`) {
          events.push('claim-batch-2');
        }
        return true;
      },
    );
    deps.notificationService.notifyMembers.mockImplementation(
      async (_chapId: string, userIds: string[]) => {
        events.push(`send:${userIds.length}`);
        return {
          insertedUserIds: [...userIds],
          preferenceSkippedUserIds: [],
          failedUserIds: [],
        };
      },
    );

    await expect(deps.service.sweep(NOW)).resolves.toBe(total);

    expect(deps.notificationService.notifyMembers).toHaveBeenCalledTimes(2);
    expect(events).toEqual([
      `send:${RECAP_BATCH_SIZE}`,
      'claim-batch-2',
      'send:5',
    ]);
  });

  it('stops claiming and releases outstanding claims when shutdown arrives between load and send', async () => {
    const deps = build();
    // 12 members with RECAP_LOAD_CONCURRENCY = 10: u-10 and u-11 are not yet
    // claimed while u-1 is paused in getRecap.
    const readers = Array.from({ length: 12 }, (_, i) => `u-${i}`);
    deps.rbac.findUserIdsWithAnyPermissions.mockResolvedValue(readers);

    let releasePausedLoad!: () => void;
    let firstLoadedResolve!: () => void;
    const firstLoaded = new Promise<void>((resolve) => {
      firstLoadedResolve = resolve;
    });
    const pausedLoad = new Promise<void>((resolve) => {
      releasePausedLoad = resolve;
    });

    deps.recapService.getRecap.mockImplementation(
      async (_chapId: string, userId: string) => {
        if (userId === 'u-0') {
          firstLoadedResolve();
          return recap({ events_attended: 3 });
        }
        if (userId === 'u-1') {
          await pausedLoad;
          return recap({ events_attended: 2 });
        }
        return recap({ events_attended: 1 });
      },
    );

    const sweepPromise = deps.service.sweep(NOW);
    // Wait until u-0 has finished loading (and is sitting in `ready` with its
    // claim held) while u-1 is still paused in `getRecap`.
    await firstLoaded;
    await Promise.resolve();

    // Shutdown arrives between load and send.
    await deps.service.onApplicationShutdown();
    releasePausedLoad();

    await expect(sweepPromise).resolves.toBe(0);

    // Nothing was sent after shutdown began.
    expect(deps.notificationService.notifyMembers).not.toHaveBeenCalled();

    // Every member that was claimed had its claim released exactly once, so
    // the next replica/tick can deliver their recap.
    const claimedUsers = deps.claims.claim.mock.calls.map(
      (call) => call[1] as string,
    );
    const releasedUsers = deps.claims.release.mock.calls.map(
      (call) => call[1] as string,
    );
    expect(claimedUsers.length).toBeGreaterThanOrEqual(2);
    expect(releasedUsers.sort()).toEqual([...claimedUsers].sort());
  });
});
