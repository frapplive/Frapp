import { Logger } from '@nestjs/common';
import { TaskStatus } from '#domain/entities/task.entity';
import { readTaskClock } from './task-clock';

const ZONES: Record<string, string | null> = {
  'new-york': 'America/New_York',
  'los-angeles': 'America/Los_Angeles',
  auckland: 'Pacific/Auckland',
  utc: 'UTC',
  'no-zone': null,
};

const due = (
  assignee_id: string,
  due_date: string | null,
  extra: { due_at?: string | null; status?: TaskStatus } = {},
) => ({
  assignee_id,
  due_date,
  due_at: extra.due_at ?? null,
  status: extra.status ?? TaskStatus.TODO,
});

describe('readTaskClock (#8008)', () => {
  const timeZonesFor = jest.fn();
  const logger = new Logger('task-clock.spec');

  beforeEach(() => {
    timeZonesFor.mockReset();
    timeZonesFor.mockImplementation((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, ZONES[id] ?? null]))),
    );
    jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
  });

  const statusAt = async (now: string, task: ReturnType<typeof due>) =>
    (
      await readTaskClock({ timeZonesFor }, logger, [task], new Date(now))
    ).statusOf(task);

  it.each([
    // 7:30 PM Monday in New York is already Tuesday in UTC.
    ['new-york', '2026-11-17T00:30:00.000Z', TaskStatus.TODO],
    ['new-york', '2026-11-17T04:59:00.000Z', TaskStatus.TODO],
    ['new-york', '2026-11-17T05:00:00.000Z', TaskStatus.OVERDUE],
    ['los-angeles', '2026-11-17T07:59:00.000Z', TaskStatus.TODO],
    ['los-angeles', '2026-11-17T08:00:00.000Z', TaskStatus.OVERDUE],
    ['utc', '2026-11-17T00:00:00.000Z', TaskStatus.OVERDUE],
    // East of Greenwich the day is over before UTC's is.
    ['auckland', '2026-11-16T10:59:00.000Z', TaskStatus.TODO],
    ['auckland', '2026-11-16T11:00:00.000Z', TaskStatus.OVERDUE],
  ])(
    'a task due November 16 for a member in %s, at %s, is %s',
    async (member, now, status) => {
      expect(await statusAt(now, due(member, '2026-11-16'))).toBe(status);
    },
  );

  it.each([
    // November 1, 2026: clocks go back, so the day ends an hour later in UTC.
    ['2026-11-01', '2026-11-02T04:30:00.000Z', TaskStatus.TODO],
    ['2026-11-01', '2026-11-02T05:00:00.000Z', TaskStatus.OVERDUE],
    // March 14, 2027: clocks go forward, so it ends an hour sooner.
    ['2027-03-14', '2027-03-15T03:59:00.000Z', TaskStatus.TODO],
    ['2027-03-14', '2027-03-15T04:00:00.000Z', TaskStatus.OVERDUE],
  ])(
    'on a daylight-saving day in New York, due %s at %s is %s',
    async (day, now, status) => {
      expect(await statusAt(now, due('new-york', day))).toBe(status);
    },
  );

  it('judges each copy of one task by its own member, in one read', async () => {
    const copies = [
      due('utc', '2026-11-16'),
      due('new-york', '2026-11-16'),
      due('los-angeles', '2026-11-16'),
    ];
    // 1 AM Tuesday in New York, 10 PM Monday in Los Angeles.
    const clock = await readTaskClock(
      { timeZonesFor },
      logger,
      copies,
      new Date('2026-11-17T06:00:00.000Z'),
    );
    expect(copies.map((copy) => clock.isPastDue(copy))).toEqual([
      true,
      true,
      false,
    ]);
    expect(timeZonesFor).toHaveBeenCalledTimes(1);
  });

  it('stands New York in for a member with no zone, as the overdue sweep does', async () => {
    const task = due('no-zone', '2026-11-16');
    expect(await statusAt('2026-11-17T00:30:00.000Z', task)).toBe(
      TaskStatus.TODO,
    );
    expect(await statusAt('2026-11-17T05:00:00.000Z', task)).toBe(
      TaskStatus.OVERDUE,
    );
  });

  it('reads no zone for tasks every zone agrees on', async () => {
    const now = new Date('2026-11-17T00:30:00.000Z');
    const tasks = [
      due('new-york', '2026-11-15'),
      due('new-york', '2026-11-18'),
      due('new-york', null),
      due('new-york', '2026-11-16', { due_at: '2026-11-16T22:00:00.000Z' }),
      due('new-york', '2026-11-16', { status: TaskStatus.COMPLETED }),
    ];
    const clock = await readTaskClock({ timeZonesFor }, logger, tasks, now);
    expect(tasks.map((task) => clock.statusOf(task))).toEqual([
      TaskStatus.OVERDUE,
      TaskStatus.TODO,
      TaskStatus.TODO,
      TaskStatus.OVERDUE,
      TaskStatus.COMPLETED,
    ]);
    expect(timeZonesFor).not.toHaveBeenCalled();
  });

  /** The shortcut above, held against every zone at its widest. */
  it.each(['Pacific/Kiritimati', 'Etc/GMT+12'])(
    'reads the zone whenever %s could differ from UTC',
    async (zone) => {
      timeZonesFor.mockImplementation((ids: string[]) =>
        Promise.resolve(new Map(ids.map((id) => [id, zone]))),
      );
      for (let hour = 0; hour < 24; hour += 1) {
        const now = new Date(Date.UTC(2026, 10, 17, hour, 30));
        const today = new Intl.DateTimeFormat('en-CA', {
          timeZone: zone,
        }).format(now);
        for (let day = 14; day <= 20; day += 1) {
          const task = due('anyone', `2026-11-${day}`);
          expect(await statusAt(now.toISOString(), task)).toBe(
            task.due_date! < today ? TaskStatus.OVERDUE : TaskStatus.TODO,
          );
        }
      }
    },
  );

  it('keeps the tasks when the zones cannot be read, on the stand-in', async () => {
    timeZonesFor.mockRejectedValue(new Error('timeout'));
    expect(
      await statusAt('2026-11-17T00:30:00.000Z', due('utc', '2026-11-16')),
    ).toBe(TaskStatus.TODO);
    expect(logger.warn).toHaveBeenCalled();
  });
});
