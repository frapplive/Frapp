import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { MeetingController } from './meeting.controller';

/**
 * The permissions each minutes route asks for at the guard, beyond the
 * class's own. Linking asks none: the author of minutes started with no
 * meeting links them, though they may hold no `meetings:edit` (Paul,
 * 2026-11-20), and the service decides who may edit them.
 */
describe('MeetingController permissions', () => {
  const routePermissions = (name: keyof MeetingController) =>
    Reflect.getMetadata(PERMISSIONS_KEY, MeetingController.prototype[name]) as
      string[] | undefined;

  it('asks nothing extra to link minutes to a meeting', () => {
    expect(routePermissions('linkEvent')).toBeUndefined();
  });

  it('asks meetings:record to say a phone is recording', () => {
    expect(routePermissions('markLiveRecording')).toEqual([
      SystemPermissions.MEETINGS_RECORD,
    ]);
  });
});

/**
 * Posting with tasks (#6449). The route asks no permission of its own for
 * them: the service makes a task only for a poster who holds `tasks:manage`
 * (`MeetingTaskSuggestionsService.makePostedTasks`, held by its own spec),
 * so the route's part is to ask for tasks only when the body did.
 */
describe('MeetingController post', () => {
  const view = { meeting: {}, content: {}, sections: [], attendees: [] };
  const build = () => {
    const meetings = { post: jest.fn(async () => view) };
    return {
      meetings,
      controller: new MeetingController(meetings as never),
    };
  };
  const MODULES = { tasks: true };
  const AT = '2026-12-02T00:00:00.000Z';

  it('asks the service for tasks, with the chapter’s modules, only when the body says create_tasks', async () => {
    const { controller, meetings } = build();
    await controller.post('ch', 'user', MODULES, 'mtg', {
      expected_updated_at: AT,
      create_tasks: true,
    });
    expect(meetings.post).toHaveBeenLastCalledWith('ch', 'mtg', 'user', AT, {
      tasks: { enabledModules: MODULES },
    });
  });

  it('asks the service to send the minutes’ messages only when the body says send_messages (#6689)', async () => {
    const { controller, meetings } = build();
    await controller.post('ch', 'user', MODULES, 'mtg', {
      expected_updated_at: AT,
      send_messages: true,
    });
    expect(meetings.post).toHaveBeenLastCalledWith('ch', 'mtg', 'user', AT, {
      messages: true,
    });
    await controller.post('ch', 'user', MODULES, 'mtg', {
      expected_updated_at: AT,
      send_messages: false,
    });
    expect(meetings.post).toHaveBeenLastCalledWith('ch', 'mtg', 'user', AT, {});
  });

  it.each([[undefined], [false]])(
    'posts as it always did when create_tasks is %s',
    async (createTasks) => {
      const { controller, meetings } = build();
      await controller.post('ch', 'user', MODULES, 'mtg', {
        expected_updated_at: AT,
        ...(createTasks === undefined ? {} : { create_tasks: createTasks }),
      });
      expect(meetings.post).toHaveBeenLastCalledWith(
        'ch',
        'mtg',
        'user',
        AT,
        {},
      );
    },
  );
});
