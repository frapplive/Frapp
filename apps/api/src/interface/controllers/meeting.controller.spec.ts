import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { MeetingController } from './meeting.controller';
import { NotFoundError } from '#domain/errors/domain-error';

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
      controller: new MeetingController(meetings as never, {} as never),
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

/**
 * Whose transcript (#9375): the whole one names who owes the chapter money, so
 * only a viewer the service says may read it ever gets it.
 */
describe('MeetingController getOne', () => {
  const WHOLE = 'Speaker 1: Sam still owes $90.';
  const COPY = 'Speaker 1: One member still owes $90.';
  const read = async (whole: boolean, copy: string | null) => {
    const view = {
      meeting: { transcript: copy, whole_transcript: WHOLE },
      content: {},
      sections: [],
      attendees: [],
      can_edit: true,
      reads_whole_transcript: whole,
    };
    const controller = new MeetingController(
      { get: jest.fn(async () => view) } as never,
      {} as never,
    );
    return controller.getOne('ch', 'user', 'mtg');
  };

  it('gives an officer the whole transcript', async () => {
    expect((await read(true, COPY)).transcript).toBe(WHOLE);
    expect((await read(true, null)).transcript).toBe(WHOLE);
  });

  it('gives everyone else the readers’ copy, and nothing until there is one', async () => {
    expect((await read(false, COPY)).transcript).toBe(COPY);
    const early = await read(false, null);
    expect(early.transcript).toBeNull();
    expect(JSON.stringify(early)).not.toContain('Sam');
  });
});

/**
 * Send to a channel (#7285): the minutes are read under their own rule
 * first, so a draft or minutes the sender can't read never reach the chat
 * send, and only that read's card is sent.
 */
describe('MeetingController send', () => {
  const CARD = {
    meeting_id: 'mtg',
    event_id: 'evt',
    title: 'Chapter',
    starts_at: '2026-11-29T23:00:00.000Z',
    meeting_type: 'chapter',
    other_label: null,
  };
  const build = (refuse = false) => {
    const meetings = {
      channelCardFor: jest.fn(async () => {
        if (refuse) throw new NotFoundError('Minutes not found');
        return CARD;
      }),
    };
    const chat = {
      sendMinutesCard: jest.fn(async () => ({
        id: 'msg',
        deduplicated: false,
      })),
    };
    return {
      meetings,
      chat,
      controller: new MeetingController(meetings as never, chat as never),
    };
  };

  it('sends the card the minutes read built, with the body’s note and key', async () => {
    const { controller, meetings, chat } = build();
    await controller.send('ch', 'user', 'mtg', {
      channel_id: 'chan',
      content: 'minutes are up',
      client_message_id: 'key',
    });
    expect(meetings.channelCardFor).toHaveBeenCalledWith('ch', 'mtg', 'user');
    expect(chat.sendMinutesCard).toHaveBeenCalledWith({
      card: CARD,
      chapter_id: 'ch',
      sender_id: 'user',
      channel_id: 'chan',
      content: 'minutes are up',
      client_message_id: 'key',
      mention_picks: undefined,
    });
  });

  it('sends nothing when the minutes read refuses', async () => {
    const { controller, chat } = build(true);
    await expect(
      controller.send('ch', 'user', 'mtg', { channel_id: 'chan' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(chat.sendMinutesCard).not.toHaveBeenCalled();
  });
});
