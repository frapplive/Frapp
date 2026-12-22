import { TaskStatus } from '../entities/task.entity';
import { isTaskPastDue, taskDisplayStatus } from './task-read';

const NOON = new Date('2026-11-17T12:00:00.000Z');

describe('isTaskPastDue', () => {
  it('reads a task due on a day by the date it is given, not the UTC one', () => {
    const task = { due_date: '2026-11-16', due_at: null };
    expect(isTaskPastDue(task, NOON, '2026-11-16')).toBe(false);
    expect(isTaskPastDue(task, NOON, '2026-11-17')).toBe(true);
  });

  it('reads a task due at a time by that minute, whatever the date (#4003)', () => {
    const at = (due_at: string) =>
      isTaskPastDue({ due_date: '2026-11-17', due_at }, NOON, '2026-11-18');
    expect(at('2026-11-17T12:00:00.000Z')).toBe(true);
    expect(at('2026-11-17T12:01:00.000Z')).toBe(false);
  });

  it('is never past due with no due date (#5761)', () => {
    expect(
      isTaskPastDue({ due_date: null, due_at: null }, NOON, '2026-11-17'),
    ).toBe(false);
  });
});

describe('taskDisplayStatus', () => {
  it.each([
    [TaskStatus.TODO, TaskStatus.OVERDUE],
    [TaskStatus.IN_PROGRESS, TaskStatus.OVERDUE],
    [TaskStatus.COMPLETED, TaskStatus.COMPLETED],
  ])('shows a %s task past its due as %s', (status, shown) => {
    expect(
      taskDisplayStatus(
        { status, due_date: '2026-11-16', due_at: null },
        NOON,
        '2026-11-17',
      ),
    ).toBe(shown);
  });
});
