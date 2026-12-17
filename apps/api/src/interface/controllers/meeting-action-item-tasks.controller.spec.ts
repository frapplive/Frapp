import { SystemPermissions } from '#domain/constants/permissions';
import { MeetingActionItemTasksController } from './meeting-action-item-tasks.controller';

const CHAPTER = 'chapter-1';
const USER = 'user-1';
const MEETING = '11111111-1111-4111-8111-111111111111';

/**
 * The minutes' checkboxes (#4313): every minutes reader is told who has each
 * item's task and where it stands (#6245); who may read every task is also
 * told which task (#6051, `tasks.md` § Visibility).
 */
describe('MeetingActionItemTasksController', () => {
  const who = {
    audience: 'people' as const,
    audience_name: null,
    assignee_ids: ['u-1', 'u-2'],
  };
  const mark = {
    index: 0,
    done: false,
    group: { done: 0, total: 2 },
    who,
    status: 'overdue' as const,
    task: { id: 'task-1', who },
    event: null,
  };

  function build(manages: boolean) {
    const actionItemTasks = jest.fn(
      async (
        _chapter: string,
        _meeting: string,
        _viewer: string,
        options: { withTask?: boolean },
      ) => [options.withTask ? mark : { ...mark, task: null }],
    );
    const memberHasAnyPermission = jest.fn(async () => manages);
    const controller = new MeetingActionItemTasksController(
      { actionItemTasks } as never,
      { memberHasAnyPermission } as never,
    );
    return { controller, actionItemTasks, memberHasAnyPermission };
  }

  it('tells an officer who manages tasks which task each item became, and whose', async () => {
    const { controller, actionItemTasks, memberHasAnyPermission } = build(true);
    await expect(controller.list(CHAPTER, USER, MEETING)).resolves.toEqual([
      mark,
    ]);
    expect(memberHasAnyPermission).toHaveBeenCalledWith(CHAPTER, USER, [
      SystemPermissions.TASKS_MANAGE,
    ]);
    expect(actionItemTasks).toHaveBeenCalledWith(CHAPTER, MEETING, USER, {
      withTask: true,
    });
  });

  it('tells a member who cannot manage tasks who has each and where it stands, but not which task (#6245)', async () => {
    const { controller, actionItemTasks } = build(false);
    const [only] = await controller.list(CHAPTER, USER, MEETING);
    expect(only).toEqual({ ...mark, task: null });
    expect(only.who).toEqual(who);
    expect(only.status).toBe('overdue');
    expect(actionItemTasks).toHaveBeenCalledWith(CHAPTER, MEETING, USER, {
      withTask: false,
    });
  });

  it('passes a make-task on with the chapter’s modules and answers its mark (#6062)', async () => {
    const makeTask = jest.fn(async () => mark);
    const controller = new MeetingActionItemTasksController(
      { makeTask } as never,
      { memberHasAnyPermission: jest.fn() } as never,
    );
    const body = { text: 'Book the bus', assignee_ids: ['u-1'] };
    await expect(
      controller.makeTask(CHAPTER, USER, { tasks: true }, MEETING, 2, body),
    ).resolves.toEqual(mark);
    expect(makeTask).toHaveBeenCalledWith(CHAPTER, USER, MEETING, 2, body, {
      tasks: true,
    });
  });
});
