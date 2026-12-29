import { SYSTEM_SENDER_ID } from '@repo/validation';
import type {
  ChatMessage,
  ChatMessageAction,
} from '#domain/entities/chat.entity';
import type { ChatReactionPushClaim } from '#domain/repositories/chat-reaction-push.repository.interface';
import {
  ChatReactionNotifyService,
  REACTION_FOLD_WINDOW_MS,
  reactionTitle,
} from './chat-reaction-notify.service';
import {
  SPRING_LINE,
  SPRING_TOKEN,
  buildEventNames,
  spring,
} from '#test/helpers/chat-event-names.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';

const AUTHOR = 'user-author';
const REACTOR = 'user-reactor';

const message: ChatMessage = {
  id: 'msg-1',
  channel_id: 'chan-1',
  sender_id: AUTHOR,
  content: 'Who is driving Friday?',
  type: 'TEXT',
  kind: 'text',
  reply_to_id: null,
  metadata: {},
  is_pinned: false,
  pinned_at: null,
  edited_at: null,
  is_deleted: false,
  created_at: '2026-12-10T12:00:00.000Z',
};

const channel = {
  id: 'chan-1',
  chapter_id: 'chapter-1',
  name: 'general',
  type: 'PUBLIC',
  is_read_only: false,
  default_notification_level: null,
};

function reaction(
  userId: string,
  emoji: string,
  at: string,
): ChatMessageAction {
  return {
    id: `${userId}-${emoji}`,
    message_id: 'msg-1',
    user_id: userId,
    action_type: `reaction:${emoji}`,
    payload: {},
    created_at: at,
  };
}

function setup(
  claim: ChatReactionPushClaim = { outcome: 'push' },
  eventNames = buildEventNames().eventNames,
) {
  const claims = {
    claim: jest.fn().mockResolvedValue(claim),
    recordNotification: jest.fn().mockResolvedValue(undefined),
    release: jest.fn().mockResolvedValue(undefined),
  };
  const actionRepo = {
    findEveryActionOnMessages: jest.fn().mockResolvedValue([]),
  };
  const channelRepo = {
    findPushRouting: jest.fn().mockResolvedValue(channel),
  };
  const prefRepo = { findForUsers: jest.fn().mockResolvedValue(new Map()) };
  const names: Record<string, string> = {
    [REACTOR]: 'Sam',
    'user-alex': 'Alex',
    'user-jo': 'Jo',
  };
  const userRepo = {
    findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
      Promise.resolve(
        ids.map((id) => ({
          id,
          display_name: names[id] ?? null,
          avatar_url: null,
        })),
      ),
    ),
  };
  const memberRepo = {
    findShownNicknames: jest.fn().mockResolvedValue(new Map<string, string>()),
  };
  const channelAccess = { canRead: jest.fn().mockResolvedValue(true) };
  const chatBlocks = {
    blockedIn: jest.fn().mockResolvedValue([]),
    filterOutBlockersIn: jest.fn((_c: unknown, _s: string, ids: string[]) =>
      Promise.resolve(ids),
    ),
  };
  const shared = { findReaders: jest.fn().mockResolvedValue([]) };
  const messageRepo = { findById: jest.fn().mockResolvedValue(null) };
  const chapterRepo = {
    findByIds: jest.fn((ids: string[]) =>
      Promise.resolve(
        [
          { id: 'kappa', name: 'Kappa Tau' },
          { id: 'beta', name: 'Beta Phi' },
        ].filter(({ id }) => ids.includes(id)),
      ),
    ),
  };
  const notifications = {
    notifyUser: jest.fn().mockResolvedValue('notif-1'),
    foldIntoRow: jest.fn().mockResolvedValue(true),
  };
  const service = new ChatReactionNotifyService(
    claims,
    actionRepo as never,
    channelRepo as never,
    prefRepo as never,
    userRepo as never,
    memberRepo as never,
    channelAccess as never,
    chatBlocks as never,
    eventNames,
    notifications as never,
    shared as never,
    messageRepo as never,
    chapterRepo as never,
  );
  return {
    service,
    memberRepo,
    channelRepo,
    shared,
    messageRepo,
    claims,
    actionRepo,
    prefRepo,
    channelAccess,
    chatBlocks,
    notifications,
  };
}

describe('reactionTitle', () => {
  it('names one reactor with their emoji', () => {
    expect(reactionTitle(['Sam'], 1, '👍')).toBe(
      'Sam reacted 👍 to your message',
    );
  });
  it('names two reactors', () => {
    expect(reactionTitle(['Sam', 'Alex'], 2, null)).toBe(
      'Sam and Alex reacted to your message',
    );
  });
  it('counts the rest past two', () => {
    expect(reactionTitle(['Sam', 'Alex'], 4, null)).toBe(
      'Sam and 3 others reacted to your message',
    );
  });
});

describe('ChatReactionNotifyService', () => {
  it('names the reactor by their nickname in this chapter (#8231)', async () => {
    const t = setup();
    t.memberRepo.findShownNicknames.mockResolvedValue(
      new Map([[REACTOR, 'Sammy']]),
    );

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.memberRepo.findShownNicknames).toHaveBeenCalledWith('chapter-1', [
      REACTOR,
    ]);
    expect(t.notifications.notifyUser).toHaveBeenCalledWith(
      AUTHOR,
      'chapter-1',
      expect.objectContaining({ title: 'Sammy reacted 👍 to your message' }),
    );
  });

  it('pings the author on the first reaction, quoting their message', async () => {
    const t = setup();

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.claim).toHaveBeenCalledWith(
      'msg-1',
      REACTION_FOLD_WINDOW_MS,
    );
    expect(t.notifications.notifyUser).toHaveBeenCalledWith(
      AUTHOR,
      'chapter-1',
      expect.objectContaining({
        title: 'Sam reacted 👍 to your message',
        body: 'Who is driving Friday?',
        category: 'reactions',
        chatMessageId: 'msg-1',
        data: {
          target: { screen: 'chat', channelId: 'chan-1' },
          senderId: REACTOR,
          reaction: true,
        },
      }),
    );
    expect(t.claims.recordNotification).toHaveBeenCalledWith(
      'msg-1',
      'notif-1',
    );
  });

  it.each([
    ['names the event to an author it invites', BASE_ROLE.actives, SPRING_LINE],
    ['says "an event" to one it leaves out', BASE_ROLE.alumni, 'an event'],
  ])('%s', async (_label, role, body) => {
    const t = setup(
      undefined,
      buildEventNames({ events: [spring()], roles: [role] }).eventNames,
    );

    await t.service.onReaction(
      { ...message, content: SPRING_TOKEN },
      'chapter-1',
      REACTOR,
      'reaction:👍',
    );

    expect(t.notifications.notifyUser).toHaveBeenCalledWith(
      AUTHOR,
      'chapter-1',
      expect.objectContaining({ body }),
    );
  });

  it('still pings, with "an event", when the events can’t be read', async () => {
    const events = buildEventNames({ roles: [BASE_ROLE.actives] });
    events.eventRepo.findByIds.mockRejectedValue(new Error('down'));
    const t = setup(undefined, events.eventNames);

    await t.service.onReaction(
      { ...message, content: `coming to ${SPRING_TOKEN}?` },
      'chapter-1',
      REACTOR,
      'reaction:👍',
    );

    expect(t.notifications.notifyUser).toHaveBeenCalledWith(
      AUTHOR,
      'chapter-1',
      expect.objectContaining({ body: 'coming to an event?' }),
    );
  });

  it('opens a thread reply in its thread', async () => {
    const t = setup();

    await t.service.onReaction(
      { ...message, thread_root_id: 'root-1' },
      'chapter-1',
      REACTOR,
      'reaction:👍',
    );

    expect(t.notifications.notifyUser.mock.calls[0][2].data.target).toEqual({
      screen: 'chat',
      channelId: 'chan-1',
      threadRootId: 'root-1',
    });
  });

  it.each<[string, ChatMessage, string]>([
    ['your own message', { ...message }, AUTHOR],
    ['an imported message', { ...message, sender_id: null }, REACTOR],
    ['a system message', { ...message, sender_id: SYSTEM_SENDER_ID }, REACTOR],
    // A linked member's Discord history carries their id (#2878).
    [
      'an imported message with a linked author',
      { ...message, kind: 'imported' },
      REACTOR,
    ],
    [
      'a Frapp Intelligence answer',
      { ...message, kind: 'ask_answer' },
      REACTOR,
    ],
  ])('sends nothing for %s', async (_label, msg, reactor) => {
    const t = setup();

    await t.service.onReaction(msg, 'chapter-1', reactor, 'reaction:👍');

    expect(t.claims.claim).not.toHaveBeenCalled();
    expect(t.notifications.notifyUser).not.toHaveBeenCalled();
  });

  it('ignores a vote, which is not a reaction', async () => {
    const t = setup();
    await t.service.onReaction(message, 'chapter-1', REACTOR, 'vote');
    expect(t.claims.claim).not.toHaveBeenCalled();
  });

  it('sends nothing when the author blocked the reactor', async () => {
    const t = setup();
    t.chatBlocks.blockedIn.mockImplementation(
      (_c: unknown, _chapter: string, who: string) =>
        Promise.resolve(who === AUTHOR ? [REACTOR] : []),
    );

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.claim).not.toHaveBeenCalled();
  });

  it('sends nothing when the reactor blocked the author', async () => {
    const t = setup();
    t.chatBlocks.blockedIn.mockImplementation(
      (_c: unknown, _chapter: string, who: string) =>
        Promise.resolve(who === REACTOR ? [AUTHOR] : []),
    );

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.claim).not.toHaveBeenCalled();
  });

  it('sends nothing to an author who can no longer read the channel', async () => {
    const t = setup();
    t.channelAccess.canRead.mockResolvedValue(false);

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.claim).not.toHaveBeenCalled();
  });

  it('sends nothing in a channel the author set to Off', async () => {
    const t = setup();
    t.prefRepo.findForUsers.mockResolvedValue(
      new Map([
        [
          AUTHOR,
          [
            {
              user_id: AUTHOR,
              chapter_id: 'chapter-1',
              scope: 'channel',
              scope_id: 'chan-1',
              scope_kind: null,
              level: 'off',
            },
          ],
        ],
      ]),
    );

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.claim).not.toHaveBeenCalled();
  });

  it('still tells an author whose channel is on Mentions', async () => {
    const t = setup();
    t.prefRepo.findForUsers.mockResolvedValue(
      new Map([
        [
          AUTHOR,
          [
            {
              user_id: AUTHOR,
              chapter_id: 'chapter-1',
              scope: 'channel',
              scope_id: 'chan-1',
              scope_kind: null,
              level: 'mentions',
            },
          ],
        ],
      ]),
    );

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.notifications.notifyUser).toHaveBeenCalled();
  });

  it('gives the window back when the first ping fails', async () => {
    const t = setup();
    t.notifications.notifyUser.mockRejectedValue(new Error('insert failed'));

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.release).toHaveBeenCalledWith('msg-1');
  });

  it('withholds a forward of someone the author has blocked', async () => {
    const t = setup();
    t.chatBlocks.blockedIn.mockImplementation(
      (_c: unknown, _chapter: string, who: string) =>
        Promise.resolve(who === AUTHOR ? ['user-blocked'] : []),
    );

    await t.service.onReaction(
      {
        ...message,
        content: '',
        forwarded_from: {
          message_id: 'orig',
          channel_id: 'chan-2',
          sender_id: 'user-blocked',
          author_name: 'Blocked',
          content: 'secret words',
        },
      } as ChatMessage,
      'chapter-1',
      REACTOR,
      'reaction:👍',
    );

    expect(t.notifications.notifyUser.mock.calls[0][2].body).toBe(
      'Forwarded a message',
    );
  });

  it('records no row when the author switched reactions off', async () => {
    const t = setup();
    t.notifications.notifyUser.mockResolvedValue(null);

    await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

    expect(t.claims.recordNotification).not.toHaveBeenCalled();
  });

  describe('within the window', () => {
    const since = '2026-12-10T12:05:00.000Z';

    it('folds into the first row, newest reactor first, without a ping', async () => {
      const t = setup({ outcome: 'fold', since, notificationId: 'notif-1' });
      t.actionRepo.findEveryActionOnMessages.mockResolvedValue([
        // Before the window: not counted.
        reaction('user-jo', '🔥', '2026-12-10T11:00:00.000Z'),
        reaction('user-alex', '👍', '2026-12-10T12:05:00.000Z'),
        reaction(REACTOR, '❤️', '2026-12-10T12:06:00.000Z'),
        // A second emoji from the same member counts them once.
        reaction(REACTOR, '😂', '2026-12-10T12:06:30.000Z'),
        // The author's own reaction is never counted.
        reaction(AUTHOR, '👍', '2026-12-10T12:07:00.000Z'),
      ]);

      await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:😂');

      expect(t.notifications.notifyUser).not.toHaveBeenCalled();
      expect(t.notifications.foldIntoRow).toHaveBeenCalledWith(
        'notif-1',
        AUTHOR,
        'chapter-1',
        {
          title: 'Sam and Alex reacted to your message',
          data: { senderId: REACTOR },
        },
      );
    });

    it('names nobody who has blocked the author', async () => {
      const t = setup({ outcome: 'fold', since, notificationId: 'notif-1' });
      t.actionRepo.findEveryActionOnMessages.mockResolvedValue([
        reaction('user-alex', '👍', '2026-12-10T12:05:30.000Z'),
        reaction(REACTOR, '👍', '2026-12-10T12:06:00.000Z'),
      ]);
      t.chatBlocks.filterOutBlockersIn.mockImplementation(
        (_c: string, _s: string, ids: string[]) =>
          Promise.resolve(ids.filter((id) => id !== 'user-alex')),
      );

      await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

      expect(t.chatBlocks.filterOutBlockersIn).toHaveBeenCalledWith(
        channel,
        AUTHOR,
        [REACTOR, 'user-alex'],
      );
      expect(t.notifications.foldIntoRow.mock.calls[0][3].title).toBe(
        'Sam reacted 👍 to your message',
      );
    });

    it('counts the reaction that opened the window, saved a moment earlier', async () => {
      const t = setup({ outcome: 'fold', since, notificationId: 'notif-1' });
      t.actionRepo.findEveryActionOnMessages.mockResolvedValue([
        reaction('user-alex', '👍', '2026-12-10T12:04:59.900Z'),
        reaction('user-jo', '👍', '2026-12-10T12:05:10.000Z'),
        reaction(REACTOR, '👍', '2026-12-10T12:05:20.000Z'),
      ]);

      await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

      expect(t.notifications.foldIntoRow.mock.calls[0][3].title).toBe(
        'Sam and 2 others reacted to your message',
      );
    });

    it('folds nothing when the first row was never written', async () => {
      const t = setup({ outcome: 'fold', since, notificationId: null });

      await t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍');

      expect(t.notifications.foldIntoRow).not.toHaveBeenCalled();
      expect(t.notifications.notifyUser).not.toHaveBeenCalled();
    });
  });

  it('never throws at the member who reacted', async () => {
    const t = setup();
    t.claims.claim.mockRejectedValue(new Error('db down'));

    await expect(
      t.service.onReaction(message, 'chapter-1', REACTOR, 'reaction:👍'),
    ).resolves.toBeUndefined();
  });

  describe('between chapters', () => {
    const SINCE = '2026-12-05T00:00:00.000Z';
    /** The author reads it for Alpha, the reactor for Kappa Tau. */
    function between(
      over: { author?: { since: string | null } | null } = {},
      claim?: ChatReactionPushClaim,
    ) {
      const t = setup(claim);
      t.channelRepo.findPushRouting.mockResolvedValue({
        ...channel,
        chapter_id: 'council',
        name: 'presidents',
        type: 'COUNCIL_JOB',
      });
      const author = over.author === undefined ? { since: null } : over.author;
      t.shared.findReaders.mockResolvedValue([
        ...(author
          ? [{ user_id: AUTHOR, chapter_id: 'alpha', since: author.since }]
          : []),
        { user_id: REACTOR, chapter_id: 'kappa', since: null },
        { user_id: 'user-alex', chapter_id: 'beta', since: null },
      ]);
      // The author isn't in the chapter the reaction was sent under.
      t.channelAccess.canRead.mockResolvedValue(false);
      return t;
    }
    const react = (t: ReturnType<typeof setup>, msg: ChatMessage = message) =>
      t.service.onReaction(msg, 'kappa', REACTOR, 'reaction:👍');

    it("tells the author under their own chapter, naming the reactor's", async () => {
      const t = between();
      t.memberRepo.findShownNicknames.mockResolvedValue(
        new Map([[REACTOR, 'Sammy']]),
      );

      await react(t);

      expect(t.notifications.notifyUser).toHaveBeenCalledWith(
        AUTHOR,
        'alpha',
        expect.objectContaining({
          title: 'Sam, Kappa Tau, reacted 👍 to your message',
          data: expect.objectContaining({
            between: true,
            senderId: REACTOR,
            senderName: 'Sam',
          }),
        }),
      );
      expect(t.prefRepo.findForUsers).toHaveBeenCalledWith([AUTHOR], 'alpha');
    });

    it('marks one about two people’s conversation, new or folded', async () => {
      const mark = async (claim?: ChatReactionPushClaim) => {
        const t = between({}, claim);
        t.channelRepo.findPushRouting.mockResolvedValue({
          ...channel,
          chapter_id: null,
          type: 'SHARED_DM',
        });
        t.actionRepo.findEveryActionOnMessages.mockResolvedValue([
          reaction(REACTOR, '👍', '2026-12-10T12:02:00.000Z'),
        ]);
        await react(t);
        return t;
      };

      const pushed = await mark();
      expect(pushed.notifications.notifyUser.mock.calls[0][2]).toMatchObject({
        title: 'Sam, Kappa Tau, reacted 👍 to your message',
        data: { between: true, direct: true },
      });

      const folded = await mark({
        outcome: 'fold',
        notificationId: 'notif-1',
        since: '2026-12-10T12:00:00.000Z',
      });
      expect(folded.notifications.foldIntoRow.mock.calls[0][3]).toMatchObject({
        data: { between: true, direct: true },
      });
    });

    it('folds later reactions into the row in that chapter', async () => {
      const t = between(
        {},
        {
          outcome: 'fold',
          notificationId: 'notif-1',
          since: '2026-12-10T12:00:00.000Z',
        },
      );
      t.actionRepo.findEveryActionOnMessages.mockResolvedValue([
        reaction('user-alex', '🎉', '2026-12-10T12:01:00.000Z'),
        reaction(REACTOR, '👍', '2026-12-10T12:02:00.000Z'),
      ]);

      await react(t);

      expect(t.notifications.foldIntoRow).toHaveBeenCalledWith(
        'notif-1',
        AUTHOR,
        'alpha',
        {
          title: 'Sam, Kappa Tau, and Alex, Beta Phi, reacted to your message',
          data: { between: true, senderId: REACTOR, senderName: 'Sam' },
        },
      );
    });

    it('never names an event, which belongs to one chapter', async () => {
      const t = between();
      await react(t, { ...message, content: SPRING_TOKEN });
      expect(t.notifications.notifyUser.mock.calls[0][2].body).toBe('an event');
    });

    it.each<
      [string, { since: string | null } | null, ChatMessage, string | null]
    >([
      ['who has no place in it any more', null, message, null],
      [
        'whose chapter came back after they wrote it',
        { since: '2026-12-11T00:00:00.000Z' },
        message,
        null,
      ],
      [
        'who can no longer read the thread it is in',
        { since: SINCE },
        { ...message, thread_root_id: 'root-1' },
        '2026-12-04T00:00:00.000Z',
      ],
    ])('sends nothing to an author %s', async (_label, author, msg, root) => {
      const t = between({ author });
      if (root) t.messageRepo.findById.mockResolvedValue({ created_at: root });

      await react(t, msg);

      expect(t.claims.claim).not.toHaveBeenCalled();
    });
  });
});
