import { taskDueInstant } from './task-read';

describe('taskDueInstant', () => {
  it('is the time when the task has one, else the end of its day', () => {
    expect(taskDueInstant({ due_date: '2026-11-16', due_at: null })).toBe(
      Date.parse('2026-11-17T00:00:00.000Z'),
    );
    expect(
      taskDueInstant({
        due_date: '2026-11-16',
        due_at: '2026-11-16T22:00:00.000Z',
      }),
    ).toBe(Date.parse('2026-11-16T22:00:00.000Z'));
  });

  it('is never for a task with no due date (#5761)', () => {
    expect(taskDueInstant({ due_date: null, due_at: null })).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});
