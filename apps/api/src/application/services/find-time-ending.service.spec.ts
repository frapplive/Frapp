import { Logger } from '@nestjs/common';
import { EVENT_CREATE_PERMISSIONS } from '@repo/validation';
import type { ChatMessage } from '#domain/entities/chat.entity';
import type { Event } from '#domain/entities/event.entity';
import { FindTimeEndingService } from './find-time-ending.service';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(() => 'exception'),
  captureMessage: jest.fn(() => 'message'),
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
  const eventRepo = { delete: jest.fn() };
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
      { user_id: MAKER, permissions: EVENT_MAKER, role_ids: ['r-officer'] },
      { user_id: 'user-a', permissions: new Set(), role_ids: ['r-member'] },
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
    });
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
          client_message_id: 'card-1',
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

    it('invites everyone from a channel the whole chapter sees, and by name whoever answered though left out of events', async () => {
      channel = { ...channel, type: 'PUBLIC', member_ids: null };
      readers.push({
        user_id: 'user-quiet',
        permissions: new Set(),
        role_ids: ['r-alumni'],
      });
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
