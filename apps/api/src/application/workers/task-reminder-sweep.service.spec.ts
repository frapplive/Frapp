import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { NotificationService } from '../services/notification.service';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { TaskNoticeService } from '../services/task-notice.service';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { TaskReminderSweepService } from './task-reminder-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);

/** The sweeps take `now`, so no test reads the wall clock. */
const NOW = new Date('2026-08-05T12:00:00Z');
const TODAY = '2026-08-05';
const TOMORROW = '2026-08-06';
/**
 * 10:00 UTC on that day: inside the daily reminder window (9 AM to noon) for
 * a member whose zone is UTC, the default below. Noon is past it.
 */
const MORNING = new Date('2026-08-05T10:00:00Z');

describe('TaskReminderSweepService', () => {
  let service: TaskReminderSweepService;
  let notifyUser: jest.Mock;
  let notifyMembers: jest.Mock;
  let delivered: jest.Mock;
  let timeZonesFor: jest.Mock;
  let claimDispatch: jest.Mock;
  let releaseDispatch: jest.Mock;
  let findByUserAndChapter: jest.Mock;
  let findIncompleteTasksDueBetween: jest.Mock;
  let findIncompleteTimedTasksDueBetween: jest.Mock;
  let findDueTaskSeries: jest.Mock;
  let materializeTaskSeriesCopy: jest.Mock;
  let endTaskSeries: jest.Mock;
  let notifyAssigned: jest.Mock;
  let followerRecipients: jest.Mock;

  const TASK = {
    id: 'task-1',
    chapter_id: 'chap-1',
    assignee_id: 'user-1',
    created_by: 'admin-1',
    title: 'Book the venue',
    due_date: TOMORROW,
  };

  beforeEach(async () => {
    captureException.mockClear();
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
    // Default: every member reads their clock in UTC.
    timeZonesFor = jest.fn((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, 'UTC']))),
    );
    // Default: the claim succeeds, i.e. this is the first sweep to see it.
    claimDispatch = jest.fn().mockResolvedValue(true);
    releaseDispatch = jest.fn().mockResolvedValue(undefined);
    // Default: the assigner is still a member of the chapter.
    findByUserAndChapter = jest.fn().mockResolvedValue({ id: 'mem-1' });
    findIncompleteTasksDueBetween = jest.fn().mockResolvedValue([]);
    findIncompleteTimedTasksDueBetween = jest.fn().mockResolvedValue([]);
    findDueTaskSeries = jest.fn().mockResolvedValue([]);
    materializeTaskSeriesCopy = jest.fn().mockResolvedValue(null);
    endTaskSeries = jest.fn().mockResolvedValue(true);
    notifyAssigned = jest.fn().mockResolvedValue(undefined);
    followerRecipients = jest.fn().mockResolvedValue([]);

    const mod = await Test.createTestingModule({
      providers: [
        TaskReminderSweepService,
        ReminderDispatchService,
        {
          provide: SCHEDULED_JOBS_REPOSITORY,
          useValue: {
            findIncompleteTasksDueBetween,
            findIncompleteTimedTasksDueBetween,
            claimDispatch,
            releaseDispatch,
            findDueTaskSeries,
            materializeTaskSeriesCopy,
            endTaskSeries,
          },
        },
        {
          provide: NotificationService,
          useValue: { notifyUser, notifyMembers, timeZonesFor },
        },
        { provide: MEMBER_REPOSITORY, useValue: { findByUserAndChapter } },
        {
          provide: TaskNoticeService,
          useValue: { notifyAssigned, followerRecipients },
        },
      ],
    }).compile();

    service = mod.get(TaskReminderSweepService);
  });

  describe('materializeDueTaskSeries (#5119)', () => {
    // Weekly on Monday at 9 PM New York; the Nov 16 copy fell due at
    // 02:00Z on the 17th.
    const SERIES = {
      id: 'series-1',
      chapter_id: 'chap-1',
      created_by: 'admin-1',
      title: 'Kitchen duty',
      description: null,
      assignee_id: 'user-1',
      point_reward: 5,
      proof_kind: 'none' as const,
      subtask_titles: [],
      due_time: '21:00:00',
      recurrence_rule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;TZID=America/New_York',
      first_due_date: '2026-11-16',
      next_due_date: '2026-11-23',
      latest_due_at: '2026-11-17T02:00:00.000Z',
      made_count: 1,
      ended_at: null,
      created_at: '2026-11-10T00:00:00.000Z',
    };
    const AFTER_DUE = new Date('2026-11-17T02:03:00.000Z');

    it('makes the next copy, at 9 PM local, and pushes it to the assignee', async () => {
      findDueTaskSeries.mockResolvedValue([SERIES]);
      const copy = { id: 'task-2', assignee_id: 'user-1' };
      materializeTaskSeriesCopy.mockResolvedValue(copy);

      const result = await service.materializeDueTaskSeries(AFTER_DUE);

      expect(result).toEqual({ made: 1 });
      expect(findDueTaskSeries).toHaveBeenCalledWith(AFTER_DUE, 200);
      expect(materializeTaskSeriesCopy).toHaveBeenCalledWith({
        seriesId: 'series-1',
        expectedNext: '2026-11-23',
        expectedLatestDueAt: '2026-11-17T02:00:00.000Z',
        occurrenceDate: '2026-11-23',
        dueAt: '2026-11-24T02:00:00.000Z',
        latestDueAt: '2026-11-24T02:00:00.000Z',
        nextDueDate: '2026-11-30',
        end: false,
      });
      expect(notifyAssigned).toHaveBeenCalledWith(copy, 'admin-1');
    });

    it('ends the series with its last copy when COUNT runs out', async () => {
      findDueTaskSeries.mockResolvedValue([
        {
          ...SERIES,
          recurrence_rule:
            'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;COUNT=2;TZID=America/New_York',
        },
      ]);
      materializeTaskSeriesCopy.mockResolvedValue({ id: 'task-2' });

      await service.materializeDueTaskSeries(AFTER_DUE);

      expect(materializeTaskSeriesCopy).toHaveBeenCalledWith(
        expect.objectContaining({
          occurrenceDate: '2026-11-23',
          nextDueDate: null,
          end: true,
        }),
      );
    });

    it('skips the days a stopped sweep missed instead of making them overdue', async () => {
      findDueTaskSeries.mockResolvedValue([SERIES]);
      materializeTaskSeriesCopy.mockResolvedValue({ id: 'task-2' });

      // Back up on Dec 2: the Nov 23 and Nov 30 copies are already past due.
      await service.materializeDueTaskSeries(
        new Date('2026-12-02T12:00:00.000Z'),
      );

      expect(materializeTaskSeriesCopy).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedNext: '2026-11-23',
          occurrenceDate: '2026-12-07',
          nextDueDate: '2026-12-14',
        }),
      );
    });

    it('pushes nothing when another instance made the copy first', async () => {
      findDueTaskSeries.mockResolvedValue([SERIES]);
      materializeTaskSeriesCopy.mockResolvedValue(null);

      const result = await service.materializeDueTaskSeries(AFTER_DUE);

      expect(result).toEqual({ made: 0 });
      expect(notifyAssigned).not.toHaveBeenCalled();
    });

    it('makes one copy when two instances race over the same series', async () => {
      // The database's compare-and-set on next_due_date, in memory.
      let next = SERIES.next_due_date;
      findDueTaskSeries.mockResolvedValue([SERIES]);
      materializeTaskSeriesCopy.mockImplementation(
        async (input: { expectedNext: string; nextDueDate: string }) => {
          await Promise.resolve();
          if (next !== input.expectedNext) return null;
          next = input.nextDueDate;
          return { id: `copy-${input.expectedNext}` };
        },
      );

      const [a, b] = await Promise.all([
        service.materializeDueTaskSeries(AFTER_DUE),
        service.materializeDueTaskSeries(AFTER_DUE),
      ]);

      expect(a.made + b.made).toBe(1);
      expect(notifyAssigned).toHaveBeenCalledTimes(1);
    });

    it('ends the series and tells its creator when the assignee left', async () => {
      findDueTaskSeries.mockResolvedValue([SERIES]);
      findByUserAndChapter.mockImplementation(async (userId: string) =>
        userId === 'user-1' ? null : { id: 'mem-admin' },
      );

      await service.materializeDueTaskSeries(AFTER_DUE);

      expect(endTaskSeries).toHaveBeenCalledWith('series-1', '2026-11-23');
      expect(materializeTaskSeriesCopy).not.toHaveBeenCalled();
      expect(notifyUser).toHaveBeenCalledWith(
        'admin-1',
        'chap-1',
        expect.objectContaining({ title: 'Kitchen duty', category: 'tasks' }),
      );
    });

    it('keeps sweeping when one series fails', async () => {
      findDueTaskSeries.mockResolvedValue([
        { ...SERIES, id: 'series-bad' },
        SERIES,
      ]);
      materializeTaskSeriesCopy
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce({ id: 'task-2' });

      const result = await service.materializeDueTaskSeries(AFTER_DUE);

      expect(result).toEqual({ made: 1 });
    });
  });

  describe('sweepTimedTaskReminders (#4003)', () => {
    const at = (minutesFromNow: number) =>
      new Date(NOW.getTime() + minutesFromNow * 60_000).toISOString();

    it('reads the window from the lookback to an hour out (#5279)', async () => {
      await service.sweepTimedTaskReminders(NOW);
      const [from, to] = findIncompleteTimedTasksDueBetween.mock.calls[0]!;
      expect((to as Date).getTime() - NOW.getTime()).toBe(60 * 60_000);
      expect(NOW.getTime() - (from as Date).getTime()).toBe(7 * 86_400_000);
    });

    it('reminds the assignee an hour ahead, in the tasks category (#5279)', async () => {
      findIncompleteTimedTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: TODAY, due_at: at(60) },
      ]);

      const result = await service.sweepTimedTaskReminders(NOW);

      expect(result).toEqual({ sent: 1 });
      // No priority: NORMAL, which keeps the member's Tasks switch and quiet
      // hours in force. Only URGENT skips them in `delivered`.
      expect(delivered).toHaveBeenCalledWith('user-1', 'chap-1', {
        title: 'Book the venue',
        body: 'Task due in 1 hour',
        category: 'tasks',
        data: { target: { screen: 'tasks', taskId: 'task-1' } },
      });
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'TASK',
        'task-1',
        'DUE_SOON',
        TODAY,
      );
    });

    it('says minutes inside the last hour', async () => {
      findIncompleteTimedTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: TODAY, due_at: at(25) },
      ]);
      await service.sweepTimedTaskReminders(NOW);
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.objectContaining({ body: 'Task due in 25 minutes' }),
      );
    });

    it('flags it overdue to both once the minute has passed', async () => {
      findIncompleteTimedTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: TODAY, due_at: at(-3) },
      ]);

      const result = await service.sweepTimedTaskReminders(NOW);

      expect(result).toEqual({ sent: 1 });
      expect(delivered).toHaveBeenCalledTimes(2);
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'TASK',
        'task-1',
        'OVERDUE',
        TODAY,
      );
    });

    // An overdue task stays in the window for days of five-minute ticks; only
    // the one that wins the claim may pay for the assigner lookup (#5307).
    it('reads no membership on a tick that loses the overdue claim', async () => {
      findIncompleteTimedTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: TODAY, due_at: at(-30) },
      ]);
      claimDispatch.mockResolvedValue(false);

      const result = await service.sweepTimedTaskReminders(NOW);

      expect(result).toEqual({ sent: 0 });
      expect(claimDispatch).toHaveBeenCalledWith(
        'chap-1',
        'TASK',
        'task-1',
        'OVERDUE',
        TODAY,
      );
      expect(findByUserAndChapter).not.toHaveBeenCalled();
      expect(delivered).not.toHaveBeenCalled();
    });

    // The read now runs after the claim. A failure releases it for the next
    // tick and loses nothing, so it stays a warning rather than paging.
    it('releases the overdue claim and warns when the assigner read fails', async () => {
      findIncompleteTimedTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: TODAY, due_at: at(-30) },
      ]);
      findByUserAndChapter.mockRejectedValue(new Error('members read failed'));

      const result = await service.sweepTimedTaskReminders(NOW);

      expect(result).toEqual({ sent: 0 });
      expect(delivered).not.toHaveBeenCalled();
      expect(releaseDispatch).toHaveBeenCalledWith(
        'chap-1',
        'TASK',
        'task-1',
        'OVERDUE',
        TODAY,
      );
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'members read failed' }),
        expect.objectContaining({
          level: 'warning',
          fingerprint: expect.arrayContaining([
            'scheduled-reminder-resolve-recipients:task.overdue',
          ]),
        }),
      );
    });
  });

  describe('sweepTaskReminders', () => {
    // The overdue line says a due date's year outside the clock's own.
    beforeEach(() => jest.useFakeTimers({ now: MORNING }));
    afterEach(() => jest.useRealTimers());

    it('notifies the assignee one day before the due date', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([TASK]);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.objectContaining({
          body: 'Task due tomorrow',
          category: 'tasks',
          data: { target: { screen: 'tasks', taskId: 'task-1' } },
        }),
      );
    });

    // A missed 09:00 tick must degrade to a late nudge, not silence.
    it('still nudges on the due date itself when a tick was missed', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: TODAY },
      ]);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.objectContaining({ body: 'Task due today' }),
      );
    });

    it('notifies assignee and assigner when a task is overdue', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: '2026-08-04' },
      ]);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(delivered).toHaveBeenCalledTimes(2);
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.objectContaining({
          title: 'Book the venue',
          body: 'Task overdue · was due Tuesday, August 4',
        }),
      );
      expect(delivered).toHaveBeenCalledWith(
        'admin-1',
        'chap-1',
        expect.objectContaining({ title: 'Book the venue' }),
      );
    });

    it('tells the group following an overdue task too, once each (#5473)', async () => {
      const followed = {
        ...TASK,
        due_date: '2026-08-04',
        followed_by: 'role:0f000000-0000-4000-8000-000000000001',
      };
      findIncompleteTasksDueBetween.mockResolvedValue([followed]);
      followerRecipients.mockResolvedValue(['exec-2', 'exec-3']);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(followerRecipients).toHaveBeenCalledWith(followed, 'chap-1');
      expect(delivered.mock.calls.map(([id]) => id).sort()).toEqual([
        'admin-1',
        'exec-2',
        'exec-3',
        'user-1',
      ]);
      expect(delivered).toHaveBeenCalledWith(
        'exec-2',
        'chap-1',
        expect.objectContaining({
          title: 'Book the venue',
          body: 'Task overdue · was due Tuesday, August 4',
        }),
      );
    });

    it("tells a group task's followers once for the group, not once per copy (#5473)", async () => {
      const copy = (id: string, assignee: string) => ({
        ...TASK,
        id,
        assignee_id: assignee,
        due_date: '2026-08-04',
        group_id: 'group-9',
        followed_by: 'tier:0f000000-0000-4000-8000-000000000001',
      });
      findIncompleteTasksDueBetween.mockResolvedValue([
        copy('copy-1', 'user-1'),
        copy('copy-2', 'user-2'),
      ]);
      followerRecipients.mockResolvedValue(['exec-2']);
      // The dispatch table's unique key, as claimDispatch meets it.
      const claimed = new Set<string>();
      claimDispatch.mockImplementation((_c, _t, id, threshold, due) => {
        const key = `${id}:${threshold}:${due}`;
        if (claimed.has(key)) return Promise.resolve(false);
        claimed.add(key);
        return Promise.resolve(true);
      });

      await service.sweepTaskReminders(MORNING);

      const to = delivered.mock.calls.map(([id]) => id);
      expect(to.filter((id) => id === 'exec-2')).toHaveLength(1);
      expect(claimed.has('group-9:OVERDUE:2026-08-04')).toBe(true);
      expect(to).toEqual(expect.arrayContaining(['user-1', 'user-2']));
    });

    // Removing a member leaves tasks.created_by pointing at them; they must
    // not keep receiving that chapter's task titles.
    it('does not notify an assigner who has left the chapter', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: '2026-08-04' },
      ]);
      findByUserAndChapter.mockResolvedValue(null);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(delivered).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledWith(
        'user-1',
        'chap-1',
        expect.objectContaining({ title: 'Book the venue' }),
      );
    });

    it('sends a single notification for a self-assigned overdue task', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: '2026-08-04', created_by: 'user-1' },
      ]);

      await service.sweepTaskReminders(MORNING);

      expect(delivered).toHaveBeenCalledTimes(1);
      // A self-assigned task needs no membership lookup for the assigner.
      expect(findByUserAndChapter).not.toHaveBeenCalled();
    });

    // One recipient failing must not silence the other — the spec requires
    // both the assignee and the assigner to hear about an overdue task.
    it('still notifies the assigner when the assignee delivery fails', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: '2026-08-04' },
      ]);
      notifyMembers.mockImplementationOnce(
        async (
          chapterId: string,
          userIds: readonly string[],
          payload: Record<string, unknown>,
        ) => {
          for (const userId of userIds) {
            delivered(userId, chapterId, payload);
          }
          return {
            insertedUserIds: userIds.filter((id) => id !== 'user-1'),
            preferenceSkippedUserIds: [],
            failedUserIds: userIds.filter((id) => id === 'user-1'),
          };
        },
      );

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 1 });
      expect(notifyUser).not.toHaveBeenCalled();
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      expect(delivered).toHaveBeenCalledTimes(2);
      expect(delivered).toHaveBeenLastCalledWith(
        'admin-1',
        'chap-1',
        expect.objectContaining({ title: 'Book the venue' }),
      );
      // Partial delivery keeps the claim: retrying would re-spam the
      // recipient who did receive it.
      expect(releaseDispatch).not.toHaveBeenCalled();
    });

    it('does not notify when the dispatch claim is already held', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, due_date: '2026-08-04' },
      ]);
      claimDispatch.mockResolvedValue(false);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 0 });
      expect(delivered).not.toHaveBeenCalled();
      // The assigner's membership is read only by the tick that wins the
      // claim, not by every losing tick while the task sits overdue (#5307).
      expect(findByUserAndChapter).not.toHaveBeenCalled();
    });

    // The query is a day wider on each side than any one member's window,
    // so it holds every zone's today; each task is narrowed in code.
    it('widens the task query by a day for zones either side of UTC', async () => {
      await service.sweepTaskReminders(MORNING);

      expect(findIncompleteTasksDueBetween).toHaveBeenCalledWith(
        '2026-07-28',
        '2026-08-07',
      );
    });

    it('ignores a task past the lookback or beyond tomorrow', async () => {
      findIncompleteTasksDueBetween.mockResolvedValue([
        { ...TASK, id: 'old', due_date: '2026-07-28' },
        { ...TASK, id: 'far', due_date: '2026-08-07' },
      ]);

      const result = await service.sweepTaskReminders(MORNING);

      expect(result).toEqual({ sent: 0 });
      expect(claimDispatch).not.toHaveBeenCalled();
    });

    describe("in the assignee's own morning (#4788)", () => {
      const inZone = (timeZone: string | null) =>
        timeZonesFor.mockImplementation((ids: string[]) =>
          Promise.resolve(new Map(ids.map((id) => [id, timeZone]))),
        );

      it('waits while it is not yet 9 AM, or already noon, for the assignee', async () => {
        findIncompleteTasksDueBetween.mockResolvedValue([TASK]);

        // 12:00 UTC is noon for a UTC assignee: the window has closed.
        await expect(service.sweepTaskReminders(NOW)).resolves.toEqual({
          sent: 0,
        });
        // 08:59 UTC is still before 9 AM.
        await expect(
          service.sweepTaskReminders(new Date('2026-08-05T08:59:00Z')),
        ).resolves.toEqual({ sent: 0 });
        expect(claimDispatch).not.toHaveBeenCalled();
      });

      it('reminds a member west of UTC at 9 AM their time, by their date', async () => {
        inZone('America/Los_Angeles');
        findIncompleteTasksDueBetween.mockResolvedValue([TASK]);

        // 10:00 UTC is 3 AM in Los Angeles: nothing yet.
        await expect(service.sweepTaskReminders(MORNING)).resolves.toEqual({
          sent: 0,
        });
        // 16:00 UTC is 9 AM there, on Aug 5, so Aug 6 is tomorrow.
        await expect(
          service.sweepTaskReminders(new Date('2026-08-05T16:00:00Z')),
        ).resolves.toEqual({ sent: 1 });
        expect(delivered).toHaveBeenCalledTimes(1);
        expect(delivered).toHaveBeenCalledWith(
          'user-1',
          'chap-1',
          expect.objectContaining({ body: 'Task due tomorrow' }),
        );
      });

      // Only a zone east of UTC+9 has a 9 AM-to-noon that falls on the
      // previous UTC date, so Sydney (UTC+10 in August) is what tells "the
      // member's date" apart from "the UTC date".
      it('reminds a member east of UTC by their date, a day ahead of UTC', async () => {
        inZone('Australia/Sydney');
        findIncompleteTasksDueBetween.mockResolvedValue([
          { ...TASK, due_date: TODAY },
        ]);

        // 22:00 UTC on Aug 4 is 8 AM on Aug 5 in Sydney: not yet.
        await expect(
          service.sweepTaskReminders(new Date('2026-08-04T22:00:00Z')),
        ).resolves.toEqual({ sent: 0 });
        // 23:30 UTC on Aug 4 is 9:30 AM on Aug 5 there. UTC still reads
        // Aug 4, but the task is due today for this member, not tomorrow.
        await expect(
          service.sweepTaskReminders(new Date('2026-08-04T23:30:00Z')),
        ).resolves.toEqual({ sent: 1 });
        expect(delivered).toHaveBeenCalledWith(
          'user-1',
          'chap-1',
          expect.objectContaining({ body: 'Task due today' }),
        );
        expect(claimDispatch).toHaveBeenCalledWith(
          'chap-1',
          'TASK',
          'task-1',
          'DUE_SOON',
          TODAY,
        );
      });

      it("calls a task overdue by the member's date while UTC is still on the due date", async () => {
        inZone('Australia/Sydney');
        findIncompleteTasksDueBetween.mockResolvedValue([
          { ...TASK, due_date: '2026-08-04' },
        ]);

        // 23:30 UTC on Aug 4 is 9:30 AM on Aug 5 in Sydney: Aug 4 has passed.
        await service.sweepTaskReminders(new Date('2026-08-04T23:30:00Z'));

        expect(claimDispatch).toHaveBeenCalledWith(
          'chap-1',
          'TASK',
          'task-1',
          'OVERDUE',
          '2026-08-04',
        );
      });

      it("calls a task overdue only once the assignee's own day has passed", async () => {
        inZone('America/Los_Angeles');
        findIncompleteTasksDueBetween.mockResolvedValue([
          { ...TASK, due_date: TODAY },
        ]);

        // 16:00 UTC on Aug 6 is 9 AM Aug 6 in Los Angeles: Aug 5 has passed.
        await service.sweepTaskReminders(new Date('2026-08-06T16:00:00Z'));

        expect(claimDispatch).toHaveBeenCalledWith(
          'chap-1',
          'TASK',
          'task-1',
          'OVERDUE',
          TODAY,
        );
      });

      it('places a member with no zone in New York', async () => {
        inZone(null);
        findIncompleteTasksDueBetween.mockResolvedValue([TASK]);

        // 10:00 UTC is 6 AM in New York; 13:00 UTC is 9 AM.
        await expect(service.sweepTaskReminders(MORNING)).resolves.toEqual({
          sent: 0,
        });
        await expect(
          service.sweepTaskReminders(new Date('2026-08-05T13:00:00Z')),
        ).resolves.toEqual({ sent: 1 });
      });

      it('reads no zones when there are no tasks', async () => {
        await service.sweepTaskReminders(MORNING);
        expect(timeZonesFor).not.toHaveBeenCalled();
      });

      it('sends nothing on a tick whose zone read fails, so the next one retries', async () => {
        findIncompleteTasksDueBetween.mockResolvedValue([TASK]);
        timeZonesFor.mockRejectedValue(new Error('timeout'));

        await expect(service.sweepTaskReminders(MORNING)).rejects.toThrow(
          'timeout',
        );
        expect(claimDispatch).not.toHaveBeenCalled();
      });
    });
  });
});
