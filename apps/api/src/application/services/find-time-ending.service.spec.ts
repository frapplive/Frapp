import { Logger } from '@nestjs/common';
import { EVENT_CREATE_PERMISSIONS } from '@repo/validation';
import type { ChatMessage } from '#domain/entities/chat.entity';
import type { Event } from '#domain/entities/event.entity';
import { nameBasedUuid } from '#domain/utils/name-based-uuid';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { FindTimeEndingService } from './find-time-ending.service';

jest.mock('../../infrastructure/observability/report-caught-failure', () => ({
  reportCaughtFailure: jest.fn(),
}));

const CHAPTER = 'ch-1';
const MAKER = 'user-maker';
const NOW = new Date('2026-12-28T21:00:00.000Z');
const minutesAgo = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000).toISOString();

const SUNDAY = { id: 'sun', starts_at: '2027-01-03T23:00:00.000Z' };
const TUESDAY = { id: 'tue', starts_at: '2026-12-30T00:00:00.000Z' };
const WEDNESDAY = { id: 'wed', starts_at: '2026-12-31T00:00:00.000Z' };

const EVENT_MAKER = new Set<string>(EVENT_CREATE_PERMISSIONS);

describe('FindTimeEndingService (#9181)', () => {
  /** The one card, as stored. Writes change it, as the database would. */
  let stored: ChatMessage;
  let actions: Record<string, unknown>[];
  let readers: {
    user_id: string;
    permissions: Set<string>;
    role_ids: string[];
    channel_access: { entries: Set<string> };
  }[];
  let chapter: Record<string, unknown>;
  let channel: Record<string, unknown>;

  const messageRepo = {
    findById: jest.fn(),
    updateIfLiveAndUnended: jest.fn(),
  };
  const actionRepo = { findAllActionsOnMessages: jest.fn() };
  const channelRepo = { findById: jest.fn() };
  const chapterRepo = { findById: jest.fn() };
  const eventRepo = { delete: jest.fn(), findByClientMessageId: jest.fn() };
  const cards = { onFindTimeClosed: jest.fn() };
  const channelAccess = { readersOf: jest.fn(), channelReaders: jest.fn() };
  const events = { create: jest.fn() };
  const announcements = {
    notifyEventCreated: jest.fn(),
    tryPostEventCard: jest.fn(),
  };
  const notifications = { notifyUser: jest.fn() };
  const rbac = { inclusions: jest.fn() };
  const analytics = { trackForChapter: jest.fn() };
  let service: FindTimeEndingService;

  const payload = () => stored.payload as Record<string, unknown>;
  const row = () => ({
    id: stored.id,
    chapter_id: CHAPTER,
    channel: channel as never,
    payload: stored.payload,
  });
  const sweep = () => service.endFinished([row()], NOW);
  /** Where each failure left its trace. */
  const reported = () =>
    jest.mocked(reportCaughtFailure).mock.calls.map(([, { site }]) => site);
  const reader = (
    user_id: string,
    role: string,
    permissions = new Set<string>(),
  ) => ({
    user_id,
    permissions,
    role_ids: [role],
    channel_access: { entries: new Set([`role:${role}`]) },
  });
  /** `userId` answers, first started `minutes` ago. */
  const answers = (
    userId: string,
    given: Record<string, string>,
    minutes = 10,
  ) =>
    actions.push({
      message_id: stored.id,
      user_id: userId,
      action_type: 'availability',
      payload: { answers: given },
      created_at: minutesAgo(minutes),
    });

  // A card closed early ends on the service's own clock, not the sweep's.
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    actions = [];
    stored = {
      id: 'card-1',
      channel_id: 'chan-1',
      sender_id: MAKER,
      kind: 'find_time',
      is_deleted: false,
      thread_root_id: null,
      payload: {
        title: 'Formal planning',
        note: 'At the house',
        duration_minutes: 90,
        options: [TUESDAY, WEDNESDAY, SUNDAY],
        on_end: 'make',
      },
    } as unknown as ChatMessage;
    channel = {
      id: 'chan-1',
      type: 'GROUP_DM',
      member_ids: [MAKER, 'user-a'],
      who_can_see: null,
      who_can_post: null,
      archived_at: null,
      is_audit_log: false,
    };
    chapter = {
      id: CHAPTER,
      enabled_modules: null,
      subscription_status: 'active',
    };
    readers = [
      reader(MAKER, 'r-officer', EVENT_MAKER),
      reader('user-a', 'r-member'),
    ];

    messageRepo.findById.mockImplementation(async () => stored);
    messageRepo.updateIfLiveAndUnended.mockImplementation(
      async (_id: string, data: Partial<ChatMessage>) => {
        if (stored.is_deleted || payload().event_id || payload().ended_at) {
          return null;
        }
        stored = { ...stored, ...data };
        return stored;
      },
    );
    actionRepo.findAllActionsOnMessages.mockImplementation(async () => actions);
    channelRepo.findById.mockImplementation(async () => channel);
    chapterRepo.findById.mockImplementation(async () => chapter);
    channelAccess.channelReaders.mockImplementation(async () => readers);
    channelAccess.readersOf.mockImplementation(
      async () =>
        new Map([['chan-1', new Set(readers.map((each) => each.user_id))]]),
    );
    events.create.mockImplementation(async (input: Partial<Event>) => ({
      ...input,
      id: 'evt-1',
    }));
    // Everyone's roles are in events unless a case says otherwise.
    rbac.inclusions.mockResolvedValue({ includes: () => true });
    eventRepo.findByClientMessageId.mockResolvedValue(null);
    analytics.trackForChapter.mockResolvedValue(undefined);

    service = new FindTimeEndingService(
      messageRepo as never,
      actionRepo as never,
      channelRepo as never,
      chapterRepo as never,
      eventRepo as never,
      cards as never,
      channelAccess as never,
      events as never,
      announcements as never,
      notifications as never,
      rbac as never,
      analytics as never,
    );
  });

  describe('when it ends', () => {
    it('ends once everyone in the conversation has answered', async () => {
      answers(MAKER, { sun: 'yes' });
      answers('user-a', { sun: 'yes' });

      await expect(sweep()).resolves.toEqual({ ended: 1 });
      expect(payload()).toMatchObject({
        ended_at: NOW.toISOString(),
        closed_at: NOW.toISOString(),
        event_id: 'evt-1',
        scheduled_option_id: 'sun',
      });
      // Nobody closed it.
      expect(payload()).not.toHaveProperty('closed_by');
    });

    it('waits while someone hasn’t answered, or took every answer back', async () => {
      answers(MAKER, { sun: 'yes' });
      answers('user-a', {});
      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(payload()).not.toHaveProperty('ended_at');
    });

    it('gives the last person five minutes to finish', async () => {
      answers(MAKER, { sun: 'yes' }, 60);
      answers('user-a', { sun: 'yes' }, 4);
      await expect(sweep()).resolves.toEqual({ ended: 0 });
    });

    it('ends however long ago people answered, once whoever was left has gone', async () => {
      answers(MAKER, { sun: 'yes' }, 3 * 24 * 60);
      answers('user-a', { sun: 'yes' }, 2 * 24 * 60);
      readers.push(reader('user-late', 'r-member'));
      await expect(sweep()).resolves.toEqual({ ended: 0 });
      readers.pop();
      await expect(sweep()).resolves.toEqual({ ended: 1 });
    });

    it('doesn’t read who is here for a card with no answers, or whose times are long gone', async () => {
      await sweep();
      payload().options = [{ id: 'gone', starts_at: minutesAgo(25 * 60) }];
      answers(MAKER, { gone: 'yes' });
      answers('user-a', { gone: 'yes' });
      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(channelAccess.readersOf).not.toHaveBeenCalled();
    });

    it('ends at its closing time with whoever answered', async () => {
      payload().closes_at = minutesAgo(2);
      answers('user-a', { sun: 'yes' });
      await expect(sweep()).resolves.toEqual({ ended: 1 });
      // Its closing time says when it closed.
      expect(payload()).not.toHaveProperty('closed_at');
      expect(events.create).toHaveBeenCalledTimes(1);
    });

    it('leaves one that closed over a day ago', async () => {
      payload().closes_at = minutesAgo(25 * 60);
      answers('user-a', { sun: 'yes' });
      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(messageRepo.updateIfLiveAndUnended).not.toHaveBeenCalled();
    });

    it('ends one closed early as soon as it closes', async () => {
      service.onModuleInit();
      const [listener] = cards.onFindTimeClosed.mock.calls[0];
      answers('user-a', { sun: 'yes' });
      payload().closed_at = NOW.toISOString();
      payload().closed_by = MAKER;

      await listener(CHAPTER, stored);
      expect(payload()).toMatchObject({ event_id: 'evt-1' });
    });

    it('does nothing for a card from before the choice', async () => {
      delete payload().on_end;
      payload().closes_at = minutesAgo(2);
      answers('user-a', { sun: 'yes' });
      await expect(sweep()).resolves.toEqual({ ended: 0 });
    });

    it.each([
      ['Events is off', () => (chapter.enabled_modules = { events: false })],
      [
        'the chapter is chat only',
        () => (chapter.subscription_status = 'canceled'),
      ],
      ['the channel is archived', () => (channel.archived_at = minutesAgo(5))],
      ['the card was deleted', () => (stored.is_deleted = true)],
    ])('leaves the card alone when %s', async (_why, change) => {
      payload().closes_at = minutesAgo(2);
      answers('user-a', { sun: 'yes' });
      change();
      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(events.create).not.toHaveBeenCalled();
      expect(messageRepo.updateIfLiveAndUnended).not.toHaveBeenCalled();
    });

    it('carries on past a card that fails, which the next sweep takes up', async () => {
      payload().closes_at = minutesAgo(2);
      answers('user-a', { sun: 'yes' });
      events.create.mockRejectedValueOnce(new Error('down'));

      await expect(service.endFinished([row(), row()], NOW)).resolves.toEqual({
        ended: 1,
      });
      expect(reported()).toEqual(['find-time-ending']);
    });

    it.each([
      [
        'the answers',
        'find-time-ending-answers',
        () =>
          actionRepo.findAllActionsOnMessages.mockRejectedValueOnce(
            new Error('down'),
          ),
      ],
      [
        'who is here',
        'find-time-ending-readers',
        () => channelAccess.readersOf.mockRejectedValueOnce(new Error('down')),
      ],
    ])(
      'ends closed cards though reading %s of open ones fails',
      async (_what, site, fail) => {
        answers(MAKER, { sun: 'yes' });
        answers('user-a', { sun: 'yes' });
        const open = row();
        const closed = {
          ...open,
          payload: { ...payload(), closes_at: minutesAgo(2) },
        };
        channelAccess.channelReaders.mockImplementationOnce(async () => {
          fail();
          return readers;
        });
        await expect(service.endFinished([open, closed], NOW)).resolves.toEqual(
          {
            ended: 1,
          },
        );
        expect(reported()).toEqual([site]);
      },
    );
  });

  describe('making the event', () => {
    beforeEach(() => {
      payload().closes_at = minutesAgo(2);
    });

    it('makes it at the time that won, for the people in the chat, required of nobody', async () => {
      answers(MAKER, { tue: 'yes', sun: 'yes' });
      answers('user-a', { tue: 'maybe', sun: 'yes' });
      await sweep();

      expect(events.create).toHaveBeenCalledWith({
        chapter_id: CHAPTER,
        created_by: MAKER,
        name: 'Formal planning',
        description: 'At the house',
        start_time: '2027-01-03T23:00:00.000Z',
        end_time: '2027-01-04T00:30:00.000Z',
        point_value: 0,
        is_mandatory: false,
        others_invited: false,
        required_role_ids: [],
        optional_role_ids: [],
        excluded_role_ids: [],
        required_user_ids: [],
        optional_user_ids: [MAKER, 'user-a'],
        excluded_user_ids: [],
        client_message_id: 'card-1',
        silent: true,
      });
    });

    it('tells everyone it is for, its organizer too, and posts its card', async () => {
      answers('user-a', { sun: 'yes' });
      await sweep();

      const event = expect.objectContaining({ id: 'evt-1' });
      expect(announcements.notifyEventCreated).toHaveBeenCalledWith(
        CHAPTER,
        event,
        MAKER,
        { tellActor: true },
      );
      expect(announcements.tryPostEventCard).toHaveBeenCalledWith(
        {
          chapter_id: CHAPTER,
          channel_id: 'chan-1',
          // Never the card's own id, which the apps would drop the card for.
          client_message_id: nameBasedUuid('frapp-find-time-event:card-1'),
          created_by: MAKER,
        },
        event,
      );
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('invites a channel’s roles, and by name whoever answered without one', async () => {
      channel = {
        ...channel,
        type: 'ROLE_GATED',
        member_ids: null,
        who_can_see: ['role:11111111-1111-4111-8111-111111111111'],
      };
      readers[1].role_ids = ['11111111-1111-4111-8111-111111111111'];
      answers('user-a', { sun: 'yes' });
      await sweep();

      expect(events.create).toHaveBeenCalledWith(
        expect.objectContaining({
          others_invited: false,
          optional_role_ids: ['11111111-1111-4111-8111-111111111111'],
          optional_user_ids: [MAKER],
        }),
      );
    });

    it('names nobody a channel’s tier covers already', async () => {
      const tier = 'tier:22222222-2222-4222-8222-222222222222';
      channel = {
        ...channel,
        type: 'ROLE_GATED',
        member_ids: null,
        who_can_see: [tier],
      };
      readers[1].channel_access.entries.add(tier);
      answers('user-a', { sun: 'yes' });
      await sweep();

      expect(events.create).toHaveBeenCalledWith(
        expect.objectContaining({
          optional_role_ids: [tier],
          optional_user_ids: [MAKER],
        }),
      );
    });

    it('invites everyone from a channel the whole chapter sees, and by name whoever answered though left out of events', async () => {
      channel = { ...channel, type: 'PUBLIC', member_ids: null };
      readers.push(reader('user-quiet', 'r-alumni'));
      rbac.inclusions.mockResolvedValue({
        includes: (_module: string, roles: string[]) =>
          roles.includes('r-officer'),
      });
      answers('user-a', { sun: 'yes' });
      await sweep();

      expect(events.create).toHaveBeenCalledWith(
        expect.objectContaining({
          others_invited: true,
          optional_user_ids: ['user-a'],
        }),
      );
    });

    it('takes its event back when the organizer made one in the same moment', async () => {
      answers('user-a', { sun: 'yes' });
      events.create.mockImplementation(async (input: Partial<Event>) => {
        stored = { ...stored, payload: { ...payload(), event_id: 'theirs' } };
        return { ...input, id: 'evt-1' };
      });

      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(eventRepo.delete).toHaveBeenCalledWith('evt-1', CHAPTER);
      expect(announcements.notifyEventCreated).not.toHaveBeenCalled();
      expect(announcements.tryPostEventCard).not.toHaveBeenCalled();
    });

    it('links the event an earlier run made, though the answers have changed since', async () => {
      const made = {
        id: 'evt-0',
        created_by: MAKER,
        start_time: WEDNESDAY.starts_at.replace('.000Z', '+00:00'),
      };
      eventRepo.findByClientMessageId.mockResolvedValue(made);
      answers(MAKER, { sun: 'yes', tue: 'yes' });
      answers('user-a', { sun: 'yes', tue: 'yes' });

      await expect(sweep()).resolves.toEqual({ ended: 1 });
      expect(eventRepo.findByClientMessageId).toHaveBeenCalledWith(
        CHAPTER,
        'card-1',
      );
      expect(events.create).not.toHaveBeenCalled();
      expect(payload()).toMatchObject({
        event_id: 'evt-0',
        scheduled_option_id: 'wed',
      });
      expect(announcements.notifyEventCreated).toHaveBeenCalledWith(
        CHAPTER,
        made,
        MAKER,
        { tellActor: true },
      );
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('asks when someone else’s event took the card’s key', async () => {
      eventRepo.findByClientMessageId.mockResolvedValue({
        id: 'evt-x',
        created_by: 'user-a',
        start_time: SUNDAY.starts_at,
      });
      answers('user-a', { sun: 'yes' });

      await expect(sweep()).resolves.toEqual({ ended: 1 });
      expect(events.create).not.toHaveBeenCalled();
      expect(payload()).not.toHaveProperty('event_id');
      expect(notifications.notifyUser).toHaveBeenCalledTimes(1);
    });

    it('leaves the event alone when another replica made and linked the same one', async () => {
      answers('user-a', { sun: 'yes' });
      events.create.mockImplementation(async (input: Partial<Event>) => {
        stored = { ...stored, payload: { ...payload(), event_id: 'evt-1' } };
        return { ...input, id: 'evt-1' };
      });

      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(eventRepo.delete).not.toHaveBeenCalled();
      expect(announcements.notifyEventCreated).not.toHaveBeenCalled();
    });
  });

  describe('asking the organizer', () => {
    const asked = () => notifications.notifyUser.mock.calls[0];

    it('asks them alone, at the card, in their own zone', async () => {
      payload().on_end = 'ask';
      answers(MAKER, { sun: 'yes' });
      answers('user-a', { sun: 'yes' });
      await sweep();

      expect(events.create).not.toHaveBeenCalled();
      expect(payload()).toMatchObject({ ended_at: NOW.toISOString() });
      expect(payload()).not.toHaveProperty('event_id');
      const [userId, chapterId, push] = asked();
      expect([userId, chapterId]).toEqual([MAKER, CHAPTER]);
      expect(push).toMatchObject({
        title: 'Formal planning',
        body: 'Everyone answered. Sunday, January 3, 2027 at 6 PM EST has the most yeses. Make it an event?',
        category: 'events',
        data: {
          target: { screen: 'chat', channelId: 'chan-1' },
          senderId: MAKER,
          messageId: 'card-1',
        },
      });
      expect(
        push.personalize({ userId: MAKER, timeZone: 'America/Los_Angeles' }),
      ).toEqual({
        title: 'Formal planning',
        body: 'Everyone answered. Sunday, January 3, 2027 at 3 PM has the most yeses. Make it an event?',
      });
    });

    it('opens the thread the card is in', async () => {
      stored = { ...stored, thread_root_id: 'root-1' };
      payload().on_end = 'ask';
      payload().closes_at = minutesAgo(2);
      await sweep();
      expect(asked()[2].data.target).toEqual({
        screen: 'chat',
        channelId: 'chan-1',
        threadRootId: 'root-1',
      });
    });

    it.each([
      [
        'times tied',
        { tue: 'yes', wed: 'yes' },
        'Answers closed, and two times tied. Pick one to make the event.',
      ],
      [
        'nobody said yes',
        { tue: 'maybe', wed: 'no' },
        'Answers closed, and nobody said yes to any time.',
      ],
    ])('asks even when set to make it, when %s', async (_why, given, body) => {
      payload().closes_at = minutesAgo(2);
      answers('user-a', given);
      await sweep();
      expect(events.create).not.toHaveBeenCalled();
      expect(asked()[2].body).toBe(body);
    });

    it('asks when the time that won has passed', async () => {
      payload().options = [
        { id: 'gone', starts_at: minutesAgo(60) },
        WEDNESDAY,
        SUNDAY,
      ];
      payload().closes_at = minutesAgo(2);
      answers('user-a', { gone: 'yes' });
      await sweep();
      expect(events.create).not.toHaveBeenCalled();
      expect(asked()[2].body).toBe(
        'Answers closed, but the time with the most yeses has passed. Pick another to make the event.',
      );
    });

    it('offers no other time once they have all passed', async () => {
      payload().options = [{ id: 'gone', starts_at: minutesAgo(60) }];
      payload().closes_at = minutesAgo(2);
      answers('user-a', { gone: 'yes' });
      await sweep();
      expect(asked()[2].body).toBe(
        'Answers closed, but the time with the most yeses has passed.',
      );
    });

    it('says nothing to someone who closed it themselves: the card asks', async () => {
      payload().on_end = 'ask';
      payload().closed_at = minutesAgo(1);
      payload().closed_by = MAKER;
      answers('user-a', { sun: 'yes' });
      await expect(sweep()).resolves.toEqual({ ended: 1 });
      expect(payload()).toMatchObject({ ended_at: NOW.toISOString() });
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it.each([
      ['have left the conversation', () => readers.shift()],
      [
        'can’t make events any more',
        () => (readers[0].permissions = new Set()),
      ],
    ])('makes nothing and asks nobody when they %s', async (_why, change) => {
      payload().closes_at = minutesAgo(2);
      answers('user-a', { sun: 'yes' });
      change();
      await expect(sweep()).resolves.toEqual({ ended: 1 });
      expect(payload()).toMatchObject({ ended_at: NOW.toISOString() });
      expect(events.create).not.toHaveBeenCalled();
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('stays ended when the push fails', async () => {
      payload().on_end = 'ask';
      payload().closes_at = minutesAgo(2);
      notifications.notifyUser.mockRejectedValue(new Error('down'));
      await expect(sweep()).resolves.toEqual({ ended: 1 });
      await expect(sweep()).resolves.toEqual({ ended: 0 });
      expect(notifications.notifyUser).toHaveBeenCalledTimes(1);
      expect(reported()).toEqual(['find-time-ending-ask']);
    });
  });

  it('counts each ending with how it went', async () => {
    answers(MAKER, { sun: 'yes' });
    answers('user-a', { sun: 'yes' });
    await sweep();
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'find-time-ended',
      CHAPTER,
      {
        feature: 'events',
        outcome: 'made',
        verdict: 'won',
        ended_by: 'everyone',
        on_end: 'make',
        time_count: 3,
        answered_count: 2,
        member_count: 2,
      },
    );
  });
});
