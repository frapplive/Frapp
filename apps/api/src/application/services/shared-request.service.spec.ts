import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SentSharedRequestRow } from '#domain/entities/shared-conversation.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import { SharedRequestService } from './shared-request.service';

const CHAPTER = 'chapter-1';
const ME = 'user-1';
const THEM = { user_id: 'user-2', chapter_id: 'chapter-2' };
const MESSAGE = { words: 'Joint philanthropy?', clientMessageId: 'client-1' };

const requestRow: SentSharedRequestRow = {
  id: 'request-1',
  user_id: THEM.user_id,
  name: 'Jordan Lee',
  avatar_url: 'profiles/user-2/a.jpg',
  title: 'Archon',
  chapter_id: THEM.chapter_id,
  chapter_name: 'Beta',
  chapter_kind: 'chapter',
  branding: { primary: '#112233', secret: 'raw branding' },
  words: MESSAGE.words,
  sent_at: '2026-12-28T00:00:00Z',
};

/** What it promises never to do: read a request any other way. */
const NEVER = [
  'openRequest',
  'acceptRequest',
  'declineRequest',
  'acceptRequestByWriting',
  'reportRequest',
];

function setup() {
  const shared = {
    sendRequest: jest
      .fn()
      .mockResolvedValue({ request_id: 'request-1', created: true }),
    findRequestsSent: jest.fn().mockResolvedValue([requestRow]),
    findRequestsReceived: jest.fn().mockResolvedValue([]),
    findDirects: jest.fn().mockResolvedValue([]),
    ...Object.fromEntries(NEVER.map((method) => [method, jest.fn()])),
  } as Record<string, jest.Mock>;
  const conversations = {
    started: jest.fn(),
    direct: jest.fn().mockResolvedValue(null),
  };
  const notifications = {
    notifyUser: jest.fn().mockResolvedValue('notice-1'),
    markRequestNotificationRead: jest.fn().mockResolvedValue(undefined),
  };
  const blocks = {
    filterOutBlockersIn: jest.fn(
      (_channel: object, _by: string, to: string[]) => Promise.resolve(to),
    ),
  };
  const photos = {
    signRows: jest.fn((rows: object[], ownerOf: (row: object) => string) =>
      Promise.resolve(
        rows.map((row) => ({ ...row, avatar_url: `signed:${ownerOf(row)}` })),
      ),
    ),
  };
  const analytics = { trackForChapter: jest.fn().mockResolvedValue(undefined) };
  const service = new SharedRequestService(
    shared as never,
    conversations as never,
    notifications as never,
    blocks as never,
    photos as never,
    analytics as never,
  );
  const send = () => service.send(CHAPTER, ME, THEM, MESSAGE);
  return {
    service,
    send,
    shared,
    conversations,
    notifications,
    blocks,
    analytics,
  };
}

/** Lets the notice nobody waits for finish. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('SharedRequestService', () => {
  describe('send', () => {
    it('holds each limit and answers the request as the sender reads it', async () => {
      const { send, shared, analytics } = setup();

      await expect(send()).resolves.toEqual({
        request: {
          id: 'request-1',
          person: {
            user_id: 'user-2',
            name: 'Jordan Lee',
            avatar_url: 'signed:user-2',
            title: 'Archon',
          },
          chapter: {
            id: 'chapter-2',
            name: 'Beta',
            mark_text: null,
            color: expect.any(String) as string,
          },
          content: 'Joint philanthropy?',
          sent_at: '2026-12-28T00:00:00Z',
        },
        conversation: null,
      });
      expect(shared.sendRequest).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        THEM,
        MESSAGE,
        {
          startsPerDay: 20,
          afterHours: 24,
          perDay: 10,
          perWeek: 30,
          perChapter: 3,
        },
      );
      expect(analytics.trackForChapter.mock.calls).toEqual([
        ['shared-request-sent', CHAPTER, { chapter_kind: 'chapter' }],
      ]);
    });

    /**
     * The one read a sender's answer may come from has no column that could
     * say what became of the request. A read of the table would, so the
     * service may not even name it, nor the person asked's own list outside
     * the notice.
     */
    it("reads a sender's request nowhere but the list that can't tell", async () => {
      const { send, shared } = setup();
      await send();
      await settled();

      expect(shared.findRequestsSent).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        'request-1',
      );
      for (const method of NEVER) {
        expect(shared[method]).not.toHaveBeenCalled();
      }
      for (const file of [
        'application/services/shared-request.service.ts',
        'application/services/shared-request-views.ts',
        'application/services/shared-conversation.service.ts',
        'application/services/other-chapters.service.ts',
        'infrastructure/supabase/repositories/supabase-shared-conversation.repository.ts',
      ]) {
        const source = readFileSync(join(__dirname, '../..', file), 'utf8');
        expect(source).not.toContain('chat_message_requests');
      }
    });

    it('answers the same whether the person asked is shown it or not', async () => {
      const answers: string[] = [];
      for (const shown of [[{ ...requestRow, opened: false }], []]) {
        const { send, shared, notifications, analytics } = setup();
        shared.findRequestsReceived.mockResolvedValue(shown);
        answers.push(
          JSON.stringify([await send(), analytics.trackForChapter.mock.calls]),
        );
        await settled();
        expect(notifications.notifyUser).toHaveBeenCalledTimes(shown.length);
      }
      expect(answers[0]).toBe(answers[1]);
    });

    it('never waits for the notice, and never fails with it', async () => {
      const { send, shared } = setup();
      shared.findRequestsReceived.mockReturnValue(new Promise(() => undefined));
      await expect(send()).resolves.toMatchObject({ conversation: null });

      shared.findRequestsReceived.mockRejectedValue(new Error('down'));
      await expect(send()).resolves.toMatchObject({ conversation: null });
      await settled();
    });

    it('tells and counts once for a send that is repeated', async () => {
      const { send, shared, notifications, analytics } = setup();
      shared.sendRequest.mockResolvedValue({
        request_id: 'request-1',
        created: false,
      });
      shared.findRequestsReceived.mockResolvedValue([requestRow]);

      await expect(send()).resolves.toMatchObject({
        request: { id: 'request-1' },
      });
      await settled();
      expect(notifications.notifyUser).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it('names who asked and their chapter, and leaves the words out', async () => {
      const { send, shared, notifications } = setup();
      shared.findRequestsReceived.mockResolvedValue([
        {
          ...requestRow,
          user_id: ME,
          name: 'Kai Reyes',
          chapter_id: CHAPTER,
          chapter_name: 'Alpha',
          opened: false,
        },
      ]);
      await send();
      await settled();

      expect(shared.findRequestsReceived).toHaveBeenCalledWith(
        THEM.chapter_id,
        THEM.user_id,
        'request-1',
      );
      const [[to, chapter, notice]] = notifications.notifyUser.mock
        .calls as unknown as [[string, string, Record<string, unknown>]];
      expect([to, chapter]).toEqual([THEM.user_id, THEM.chapter_id]);
      expect(notice).toEqual({
        title: 'Kai Reyes, Alpha',
        body: 'Sent you a request',
        category: 'chat',
        priority: 'NORMAL',
        threadId: 'chat-requests',
        data: {
          target: { screen: 'chat', requestId: 'request-1' },
          senderId: ME,
          senderName: 'Kai Reyes',
          chatKind: 'dm',
          between: true,
          direct: true,
        },
      });
      expect(JSON.stringify(notice)).not.toContain(MESSAGE.words);
    });

    it.each([
      ['stopped', 'not_allowed', 'chat.shared_stopped'],
      ['unchecked', 'not_allowed', 'chat.shared_unchecked'],
      ['too_new', 'not_allowed', 'chat.shared_too_new'],
      ['already_asked', 'conflict', 'chat.shared_already_asked'],
      ['daily_limit', 'rate_limited', 'chat.shared_daily_limit'],
      [
        'request_daily_limit',
        'rate_limited',
        'chat.shared_request_daily_limit',
      ],
      [
        'request_weekly_limit',
        'rate_limited',
        'chat.shared_request_weekly_limit',
      ],
      [
        'request_chapter_limit',
        'rate_limited',
        'chat.shared_request_chapter_limit',
      ],
    ])('refuses %s with its own code', async (refused, kind, code) => {
      const { send, shared, notifications, analytics } = setup();
      shared.sendRequest.mockResolvedValue({ refused });

      await expect(send()).rejects.toMatchObject({ kind, body: { code } });
      expect(notifications.notifyUser).not.toHaveBeenCalled();
      expect(analytics.trackForChapter.mock.calls).toEqual([
        ['shared-request-refused', CHAPTER, { reason: refused }],
      ]);
    });

    it('says nothing about someone who can’t be asked', async () => {
      const { send, shared } = setup();
      shared.sendRequest.mockResolvedValue({ refused: 'not_found' });
      const refusal: unknown = await send().catch((error: unknown) => error);
      expect(refusal).toBeInstanceOf(NotFoundError);
      expect(JSON.stringify((refusal as NotFoundError).body)).not.toContain(
        'code',
      );
    });

    it('answers the conversation to write in when they needn’t be asked', async () => {
      const { send, shared, conversations, notifications } = setup();
      const started = { channel_id: 'direct-1', created: true, accepted: true };
      shared.sendRequest.mockResolvedValue(started);
      conversations.started.mockResolvedValue({ id: 'direct-1' });

      await expect(send()).resolves.toEqual({
        request: null,
        conversation: { id: 'direct-1' },
      });
      expect(conversations.started).toHaveBeenCalledWith(CHAPTER, ME, started);
      expect(shared.findRequestsSent).not.toHaveBeenCalled();
      await settled();
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('answers the conversation when they accepted between the write and the read', async () => {
      const { send, shared, conversations } = setup();
      shared.findRequestsSent.mockResolvedValue([]);
      conversations.direct.mockResolvedValue({ id: 'direct-1' });

      await expect(send()).resolves.toEqual({
        request: null,
        conversation: { id: 'direct-1', accepted: false },
      });
      const [, , is] = conversations.direct.mock.calls[0] as [
        string,
        string,
        (row: { request_id: string | null }) => boolean,
      ];
      expect(is({ request_id: 'request-1' })).toBe(true);
      expect(is({ request_id: null })).toBe(false);
    });

    it('is not found when the other chapter was deleted meanwhile', async () => {
      const { send, shared } = setup();
      shared.findRequestsSent.mockResolvedValue([]);
      await expect(send()).rejects.toThrow(NotFoundError);
    });
  });

  describe('open', () => {
    it('clears what told them of it', async () => {
      const { service, shared, notifications } = setup();
      shared.openRequest.mockResolvedValue(true);
      await service.open(CHAPTER, ME, 'request-1');
      expect(shared.openRequest).toHaveBeenCalledWith(CHAPTER, ME, 'request-1');
      expect(notifications.markRequestNotificationRead).toHaveBeenCalledWith(
        ME,
        CHAPTER,
        'request-1',
      );
    });

    it('is not found, and clears nothing, when it isn’t theirs', async () => {
      const { service, shared, notifications } = setup();
      shared.openRequest.mockResolvedValue(false);
      await expect(service.open(CHAPTER, ME, 'request-1')).rejects.toThrow(
        NotFoundError,
      );
      expect(notifications.markRequestNotificationRead).not.toHaveBeenCalled();
    });
  });

  describe('accept', () => {
    const ACCEPTED = {
      channel_id: 'direct-1',
      accepted: true,
      from_user_id: THEM.user_id,
      from_chapter_id: THEM.chapter_id,
    };
    const accepting = (answer: object | null) => {
      const made = setup();
      made.shared.acceptRequest.mockResolvedValue(answer);
      made.shared.findDirects.mockResolvedValue([
        { channel_id: 'another', name: 'Sam Poe', chapter_name: 'Gamma' },
        { channel_id: 'direct-1', name: 'Kai Reyes', chapter_name: 'Alpha' },
      ]);
      made.conversations.direct.mockResolvedValue({ id: 'direct-1' });
      return {
        ...made,
        accept: () => made.service.accept(CHAPTER, ME, 'request-1'),
      };
    };

    it('answers the conversation, and tells who asked as they know the other person', async () => {
      const { accept, shared, notifications, blocks, analytics } =
        accepting(ACCEPTED);
      await expect(accept()).resolves.toEqual({ id: 'direct-1' });
      await settled();

      expect(shared.findDirects).toHaveBeenCalledWith(
        THEM.chapter_id,
        THEM.user_id,
      );
      expect(blocks.filterOutBlockersIn).toHaveBeenCalledWith(
        { type: 'SHARED_DM', chapter_id: null },
        ME,
        [THEM.user_id],
      );
      expect(notifications.notifyUser.mock.calls).toEqual([
        [
          THEM.user_id,
          THEM.chapter_id,
          {
            title: 'Kai Reyes, Alpha',
            body: 'Accepted your request',
            category: 'chat',
            priority: 'NORMAL',
            threadId: 'chat:direct-1',
            data: {
              target: { screen: 'chat', channelId: 'direct-1' },
              senderId: ME,
              senderName: 'Kai Reyes',
              chatKind: 'dm',
              between: true,
              direct: true,
            },
          },
        ],
      ]);
      expect(analytics.trackForChapter.mock.calls).toEqual([
        ['shared-request-accepted', CHAPTER, { how: 'accept' }],
      ]);
    });

    it('says it once, however often Accept is pressed', async () => {
      const { accept, notifications, analytics } = accepting({
        channel_id: 'direct-1',
        accepted: false,
      });
      await expect(accept()).resolves.toEqual({ id: 'direct-1' });
      await settled();
      expect(notifications.notifyUser).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it('tells nobody who blocked whoever accepted', async () => {
      const { accept, blocks, notifications } = accepting(ACCEPTED);
      blocks.filterOutBlockersIn.mockResolvedValue([]);
      await accept();
      await settled();
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });

    it('is not found when it isn’t theirs, and refused while they are stopped', async () => {
      await expect(accepting(null).accept()).rejects.toThrow(NotFoundError);
      await expect(
        accepting({ refused: 'stopped' }).accept(),
      ).rejects.toMatchObject({ body: { code: 'chat.shared_stopped' } });
    });
  });

  describe('decline', () => {
    it('tells nobody at all', async () => {
      const { service, shared, notifications, analytics } = setup();
      shared.declineRequest.mockResolvedValue(true);
      await service.decline(CHAPTER, ME, 'request-1', true);
      await settled();
      expect(shared.declineRequest).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        'request-1',
        true,
      );
      expect(notifications.notifyUser).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it('is not found when it isn’t theirs', async () => {
      const { service, shared } = setup();
      shared.declineRequest.mockResolvedValue(false);
      await expect(
        service.decline(CHAPTER, ME, 'request-1', false),
      ).rejects.toThrow(NotFoundError);
    });
  });
});
